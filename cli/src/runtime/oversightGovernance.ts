/**
 * Deterministic fleet oversight for AI-governed Business Functions:
 *   1. Circuit breaker — trips and auto-pauses a Business Function when an
 *      independent AI reviewer (`guardian` / `reviewer` pass-on gate) records
 *      too many consecutive rejections OR too many rejections inside a rolling
 *      window, then escalates a Human Task to the owner.
 *   2. Cryptographic random human audit sampling — pulls a bounded fraction
 *      (e.g. 5%) of AI-PASSED results into Human Tasks using HMAC-SHA256 keyed
 *      by the local signing secret so AI workers cannot predict or game which
 *      results get spot-checked, catching a rubber-stamping AI reviewer early.
 *
 * Security invariants:
 *   - Rules are HMAC-signed with the approval signing key and fail closed:
 *     a tampered rule pauses the Function and escalates immediately.
 *   - Only a registered Human who `maySignOff` may set, remove, or reset a
 *     circuit breaker; no AI worker can ever loosen oversight or un-pause.
 *   - Neither circuit breakers nor audit samples turn AI passes into human
 *     sign-off; human release boundaries stay untouched.
 */

import crypto from "node:crypto";

import { getBusinessFunctionDefinition } from "../business/businessFunctionDefinitionStore";
import {
  pauseBusinessFunctionRuntime,
  resumeBusinessFunctionRuntime,
} from "../business/businessFunctionRuntimeStore";
import { maySignOff } from "../identity/companySignIn";
import {
  clearPersistedOversight,
  deleteOversightRuleRecord,
  deleteOversightStateRecord,
  listOversightRuleRecords,
  listOversightStateRecords,
  listOversightVerdictRecordsSince,
  loadOversightRuleRecord,
  loadOversightStateRecord,
  saveOversightRuleRecord,
  saveOversightStateRecord,
  saveOversightVerdictRecord,
} from "../storage/oversightRepository";
import { createHumanTask } from "./humanTaskStore";
import { getJob } from "./jobQueue";
import { appendRuntimeEventToStore } from "./runtimeEventStore";
import { getLocalApprovalSigningSecret } from "./runtimeSecrets";

export type FunctionOversightRule = {
  readonly functionId: string;
  readonly enterpriseId: string;
  /** Consecutive REJECT verdicts that trip the circuit breaker (0 disables). */
  readonly maxConsecutiveRejections: number;
  /** Rolling verdict window size checked for rejection spikes (0 disables). */
  readonly windowSize: number;
  /** REJECT verdicts within `windowSize` that trip the circuit breaker (0 disables). */
  readonly maxRejectionsInWindow: number;
  /** Fraction [0, 1] of AI-PASSED results randomly routed to Human audit tasks. */
  readonly auditSampleRate: number;
  /** Human worker assigned escalated circuit-breaker and audit Human Tasks. */
  readonly auditAssignee?: string;
  readonly setBy: string;
  readonly setAt: number;
  readonly signature?: string;
};

export type FunctionOversightState = {
  readonly functionId: string;
  readonly tripped: boolean;
  readonly tripReason?: string;
  readonly trippedAt?: number;
  readonly trippedByTaskId?: string;
  readonly escalationHumanTaskId?: string;
  readonly lastResetAt: number;
  readonly lastResetBy?: string;
};

export type OversightVerdictEntry = {
  readonly sourceTaskId: string;
  readonly checkTaskId: string;
  readonly functionId: string;
  readonly verdict: "pass" | "reject";
  readonly reason: string;
  readonly checkerWorker: string;
  readonly recordedAt: number;
  readonly auditSampled?: boolean;
  readonly auditHumanTaskId?: string;
};

export type OversightEvaluationResult = {
  readonly evaluated: boolean;
  readonly tampered?: boolean;
  readonly circuitBreakerTripped: boolean;
  readonly tripReason?: string;
  readonly escalationHumanTaskId?: string;
  readonly auditSampled: boolean;
  readonly auditHumanTaskId?: string;
  readonly consecutiveRejections: number;
  readonly windowRejections: number;
  readonly windowTotal: number;
};

function canonicalRulePayload(rule: Omit<FunctionOversightRule, "signature">): string {
  return JSON.stringify({
    functionId: rule.functionId,
    enterpriseId: rule.enterpriseId,
    maxConsecutiveRejections: rule.maxConsecutiveRejections,
    windowSize: rule.windowSize,
    maxRejectionsInWindow: rule.maxRejectionsInWindow,
    auditSampleRate: rule.auditSampleRate,
    auditAssignee: rule.auditAssignee ?? "",
    setBy: rule.setBy,
    setAt: rule.setAt,
  });
}

function signOversightRule(rule: Omit<FunctionOversightRule, "signature">): string {
  return crypto
    .createHmac("sha256", getLocalApprovalSigningSecret())
    .update(`oversight-rule:${canonicalRulePayload(rule)}`)
    .digest("hex");
}

/** Verifies an oversight rule's HMAC integrity. Fail-closed. */
export function verifyOversightRule(rule: FunctionOversightRule): boolean {
  if (!rule.signature) return false;
  try {
    const { signature, ...unsigned } = rule;
    const expected = signOversightRule(unsigned);
    const a = Buffer.from(signature, "hex");
    const b = Buffer.from(expected, "hex");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

/**
 * Parses a circuit-breaker threshold spec `<consecutive>/<window-rejects>/<window-size>`
 * (e.g. `3/4/20`) or `off`. PURE.
 */
export function parseCircuitBreakerSpec(
  raw: string
):
  | { readonly ok: true; readonly maxConsecutiveRejections: number; readonly maxRejectionsInWindow: number; readonly windowSize: number }
  | { readonly ok: false; readonly reason: string } {
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === "off" || trimmed === "none" || trimmed === "0") {
    return { ok: true, maxConsecutiveRejections: 0, maxRejectionsInWindow: 0, windowSize: 0 };
  }
  const match = trimmed.match(/^(\d+)\/(\d+)\/(\d+)$/);
  if (!match) {
    return {
      ok: false,
      reason: 'Use <consecutive>/<window-rejects>/<window-size> (for example: 3/4/20), or "off".',
    };
  }
  const maxConsecutiveRejections = Number(match[1]);
  const maxRejectionsInWindow = Number(match[2]);
  const windowSize = Number(match[3]);
  if (
    maxConsecutiveRejections < 1 ||
    maxRejectionsInWindow < 1 ||
    windowSize < 1 ||
    maxRejectionsInWindow > windowSize
  ) {
    return {
      ok: false,
      reason: "Circuit breaker numbers must be positive, with window-rejects <= window-size (for example: 3/4/20).",
    };
  }
  return { ok: true, maxConsecutiveRejections, maxRejectionsInWindow, windowSize };
}

/** Parses an audit-sample percentage (e.g. `5` or `5%` -> `0.05`, `off` -> `0`). PURE. */
export function parseAuditSamplePercent(
  raw: string
): { readonly ok: true; readonly rate: number } | { readonly ok: false; readonly reason: string } {
  const trimmed = raw.trim().toLowerCase().replace(/%$/, "");
  if (trimmed === "off" || trimmed === "none") return { ok: true, rate: 0 };
  const pct = Number(trimmed);
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
    return { ok: false, reason: 'Audit sample must be a percentage between 0 and 100 (for example: 5 for 5%), or "off".' };
  }
  return { ok: true, rate: pct / 100 };
}

/**
 * Deterministic, un-gameable uniform `[0, 1)` audit sample roll derived from
 * HMAC-SHA256 using the local signing secret. AI workers cannot predict which
 * Tasks will be selected for human spot-checking.
 */
export function computeAuditSampleRoll(functionId: string, sourceTaskId: string): number {
  const digest = crypto
    .createHmac("sha256", getLocalApprovalSigningSecret())
    .update(`audit-sample:${functionId}:${sourceTaskId}`)
    .digest();
  return digest.readUInt32BE(0) / 0x1_0000_0000;
}

/** Reads and verifies a Business Function's oversight rule. */
export function getFunctionOversightRule(functionId: string): {
  readonly rule?: FunctionOversightRule;
  readonly verified: boolean;
} {
  const rule = loadOversightRuleRecord<FunctionOversightRule>(functionId);
  if (!rule) return { verified: true };
  return { rule, verified: verifyOversightRule(rule) };
}

/** Reads the circuit-breaker state for a Business Function. */
export function getFunctionOversightState(functionId: string): FunctionOversightState {
  return (
    loadOversightStateRecord<FunctionOversightState>(functionId) ?? {
      functionId,
      tripped: false,
      lastResetAt: 0,
    }
  );
}

/** Returns true if a Function's oversight circuit breaker is currently tripped. */
export function isOversightCircuitBreakerTripped(functionId: string): boolean {
  return getFunctionOversightState(functionId).tripped;
}

/** Lists all configured oversight rules and their current breaker states. */
export function listFunctionOversightStatuses(): Array<{
  readonly rule: FunctionOversightRule;
  readonly verified: boolean;
  readonly state: FunctionOversightState;
}> {
  const states = new Map(
    listOversightStateRecords<FunctionOversightState>().map((state) => [state.functionId, state])
  );
  return listOversightRuleRecords<FunctionOversightRule>().map((rule) => ({
    rule,
    verified: verifyOversightRule(rule),
    state: states.get(rule.functionId) ?? {
      functionId: rule.functionId,
      tripped: false,
      lastResetAt: 0,
    },
  }));
}

/**
 * Sets or updates a signed oversight rule (circuit breaker + human audit sampling)
 * for a Business Function. Human-only (`maySignOff`).
 */
export function setFunctionOversightRule(input: {
  readonly functionId: string;
  readonly enterpriseId: string;
  readonly maxConsecutiveRejections: number;
  readonly windowSize: number;
  readonly maxRejectionsInWindow: number;
  readonly auditSampleRate: number;
  readonly auditAssignee?: string;
  readonly setBy: string;
  readonly now?: number;
}): { readonly ok: true; readonly rule: FunctionOversightRule } | { readonly ok: false; readonly reason: string } {
  if (!input.setBy.trim()) {
    return { ok: false, reason: 'Say who is setting oversight with --as "<your name>". Nothing was changed.' };
  }
  if (!maySignOff(input.enterpriseId, input.setBy)) {
    return {
      ok: false,
      reason: `Only someone at this business who can sign off work may configure Function oversight. ${input.setBy} cannot. Nothing was changed.`,
    };
  }
  if (input.auditSampleRate < 0 || input.auditSampleRate > 1) {
    return { ok: false, reason: "Audit sample rate must be between 0% and 100%. Nothing was changed." };
  }

  const now = input.now ?? Date.now();
  const unsigned: Omit<FunctionOversightRule, "signature"> = {
    functionId: input.functionId,
    enterpriseId: input.enterpriseId,
    maxConsecutiveRejections: Math.max(0, Math.floor(input.maxConsecutiveRejections)),
    windowSize: Math.max(0, Math.floor(input.windowSize)),
    maxRejectionsInWindow: Math.max(0, Math.floor(input.maxRejectionsInWindow)),
    auditSampleRate: input.auditSampleRate,
    ...(input.auditAssignee?.trim() ? { auditAssignee: input.auditAssignee.trim() } : {}),
    setBy: input.setBy.trim(),
    setAt: now,
  };
  const signed: FunctionOversightRule = {
    ...unsigned,
    signature: signOversightRule(unsigned),
  };
  saveOversightRuleRecord(input.functionId, signed);

  appendRuntimeEventToStore({
    id: crypto.randomUUID(),
    type: "runtime.oversight.rule_updated",
    level: "info",
    message: `Oversight updated for ${input.functionId} by ${signed.setBy}: circuit breaker ${
      signed.maxConsecutiveRejections > 0
        ? `${signed.maxConsecutiveRejections} consecutive or ${signed.maxRejectionsInWindow}/${signed.windowSize}`
        : "off"
    }, human audit sample ${Math.round(signed.auditSampleRate * 100)}%.`,
    timestamp: now,
    payload: {
      functionId: signed.functionId,
      setBy: signed.setBy,
      maxConsecutiveRejections: signed.maxConsecutiveRejections,
      maxRejectionsInWindow: signed.maxRejectionsInWindow,
      windowSize: signed.windowSize,
      auditSampleRate: signed.auditSampleRate,
    },
  });

  return { ok: true, rule: signed };
}

/** Removes an oversight rule (human-only). */
export function removeFunctionOversightRule(input: {
  readonly functionId: string;
  readonly enterpriseId: string;
  readonly removedBy: string;
}): { readonly ok: true } | { readonly ok: false; readonly reason: string } {
  if (!maySignOff(input.enterpriseId, input.removedBy)) {
    return {
      ok: false,
      reason: `Only someone who can sign off work may remove Function oversight. ${input.removedBy} cannot. Nothing was changed.`,
    };
  }
  deleteOversightRuleRecord(input.functionId);
  deleteOversightStateRecord(input.functionId);
  return { ok: true };
}

/**
 * Resets a tripped circuit breaker and resumes the Business Function runtime.
 * Human-only (`maySignOff`). Resets the rolling window baseline to `now` so
 * historical rejections do not immediately re-trip on the next verdict.
 */
export function resetOversightCircuitBreaker(input: {
  readonly functionId: string;
  readonly enterpriseId: string;
  readonly resetBy: string;
  readonly now?: number;
}): { readonly ok: true; readonly state: FunctionOversightState } | { readonly ok: false; readonly reason: string } {
  if (!input.resetBy.trim()) {
    return { ok: false, reason: 'Say who is resetting the circuit breaker with --as "<your name>".' };
  }
  if (!maySignOff(input.enterpriseId, input.resetBy)) {
    return {
      ok: false,
      reason: `Only someone who can sign off work may reset a tripped circuit breaker. ${input.resetBy} cannot.`,
    };
  }
  const now = input.now ?? Date.now();
  const nextState: FunctionOversightState = {
    functionId: input.functionId,
    tripped: false,
    lastResetAt: now,
    lastResetBy: input.resetBy.trim(),
  };
  saveOversightStateRecord(input.functionId, nextState);
  resumeBusinessFunctionRuntime(input.functionId);

  appendRuntimeEventToStore({
    id: crypto.randomUUID(),
    type: "runtime.oversight.circuit_breaker_reset",
    level: "info",
    message: `Circuit breaker reset for ${input.functionId} by ${nextState.lastResetBy}; Business Function resumed.`,
    timestamp: now,
    payload: {
      functionId: input.functionId,
      resetBy: nextState.lastResetBy,
    },
  });

  return { ok: true, state: nextState };
}

/**
 * Deterministically evaluates circuit breaker thresholds and cryptographic
 * random human audit sampling immediately after an AI pass-on gate verdict
 * (`VERDICT: PASS` or `VERDICT: REJECT`) is recorded.
 *
 * SIDE EFFECT: Persists verdict history, may pause the Business Function,
 * create escalated/audit Human Tasks, and append runtime events.
 */
export function evaluateFunctionOversightAfterVerdict(
  input: {
    readonly functionId: string;
    readonly sourceTaskId: string;
    readonly checkTaskId: string;
    readonly verdict: "pass" | "reject";
    readonly reason: string;
    readonly checkerWorker: string;
    readonly rejectionSourceLabel?: string;
    readonly now?: number;
  },
  options: { readonly sampleRoll?: (functionId: string, sourceTaskId: string) => number } = {}
): OversightEvaluationResult {
  const now = input.now ?? Date.now();
  const { rule, verified } = getFunctionOversightRule(input.functionId);

  if (!rule) {
    return {
      evaluated: false,
      circuitBreakerTripped: false,
      auditSampled: false,
      consecutiveRejections: 0,
      windowRejections: 0,
      windowTotal: 0,
    };
  }

  const fnLabel = getBusinessFunctionDefinition(input.functionId)?.label ?? input.functionId;
  const currentState = getFunctionOversightState(input.functionId);

  // Fail closed if the persisted oversight rule was tampered with.
  if (!verified) {
    const tripReason = `Oversight rule for "${fnLabel}" failed HMAC integrity verification.`;
    pauseBusinessFunctionRuntime(input.functionId);
    const escalation = createHumanTask({
      title: `Circuit breaker tripped (rule tampered): ${fnLabel}`,
      instructions: [
        tripReason,
        `Business Function "${fnLabel}" (${input.functionId}) was paused automatically.`,
        `Inspect /governance and re-apply oversight rules after verifying local storage.`,
      ].join("\n"),
      owner: rule.auditAssignee ?? rule.setBy,
      toWorker: rule.auditAssignee ?? rule.setBy,
      fromWorker: input.checkerWorker,
      handoverJobId: input.sourceTaskId,
      purpose: "oversight-integrity-failure",
    });
    saveOversightStateRecord<FunctionOversightState>(input.functionId, {
      ...currentState,
      tripped: true,
      tripReason,
      trippedAt: now,
      trippedByTaskId: input.sourceTaskId,
      escalationHumanTaskId: escalation.id,
    });
    appendRuntimeEventToStore({
      id: crypto.randomUUID(),
      type: "runtime.oversight.circuit_breaker_tripped",
      level: "warn",
      message: `${tripReason} Paused automatically (Human Task ${escalation.id}).`,
      timestamp: now,
      payload: {
        functionId: input.functionId,
        sourceTaskId: input.sourceTaskId,
        tampered: true,
        escalationHumanTaskId: escalation.id,
      },
    });
    return {
      evaluated: true,
      tampered: true,
      circuitBreakerTripped: true,
      tripReason,
      escalationHumanTaskId: escalation.id,
      auditSampled: false,
      consecutiveRejections: 0,
      windowRejections: 0,
      windowTotal: 0,
    };
  }

  // Decide audit sampling deterministically before inserting the verdict record.
  let auditSampled = false;
  let auditHumanTaskId: string | undefined;
  const rollFn = options.sampleRoll ?? computeAuditSampleRoll;

  const inserted = saveOversightVerdictRecord<OversightVerdictEntry>(
    input.sourceTaskId,
    input.functionId,
    now,
    {
      sourceTaskId: input.sourceTaskId,
      checkTaskId: input.checkTaskId,
      functionId: input.functionId,
      verdict: input.verdict,
      reason: input.reason,
      checkerWorker: input.checkerWorker,
      recordedAt: now,
    }
  );

  // Idempotent: if this sourceTaskId was already evaluated, do not re-sample or re-trip.
  if (!inserted) {
    return {
      evaluated: false,
      circuitBreakerTripped: currentState.tripped,
      ...(currentState.tripReason ? { tripReason: currentState.tripReason } : {}),
      ...(currentState.escalationHumanTaskId ? { escalationHumanTaskId: currentState.escalationHumanTaskId } : {}),
      auditSampled: false,
      consecutiveRejections: 0,
      windowRejections: 0,
      windowTotal: 0,
    };
  }

  if (input.verdict === "pass" && rule.auditSampleRate > 0) {
    const roll = rollFn(input.functionId, input.sourceTaskId);
    if (roll < rule.auditSampleRate) {
      auditSampled = true;
      const auditTask = createHumanTask({
        title: `Audit spot-check: ${input.sourceTaskId} (${fnLabel})`,
        instructions: [
          `Selected by Arturo's ${Math.round(rule.auditSampleRate * 100)}% cryptographic random audit sample.`,
          `Source Task: ${input.sourceTaskId}`,
          `Guardian check: ${input.checkTaskId} (${input.checkerWorker}) — VERDICT: PASS (${input.reason})`,
          "",
          "Verify that the AI output genuinely meets policy and that the AI reviewer is not drifting or rubber-stamping.",
          `Inspect with: /task inspect ${input.sourceTaskId}`,
        ].join("\n"),
        owner: rule.auditAssignee ?? rule.setBy,
        toWorker: rule.auditAssignee ?? rule.setBy,
        fromWorker: input.checkerWorker,
        handoverJobId: input.sourceTaskId,
        purpose: "random-audit-sample",
      });
      auditHumanTaskId = auditTask.id;
      appendRuntimeEventToStore({
        id: crypto.randomUUID(),
        type: "runtime.oversight.audit_sampled",
        level: "info",
        message: `Random human audit (${Math.round(rule.auditSampleRate * 100)}%) selected AI-passed Task ${input.sourceTaskId} for spot-check (${auditTask.id}).`,
        timestamp: now,
        payload: {
          functionId: input.functionId,
          sourceTaskId: input.sourceTaskId,
          checkTaskId: input.checkTaskId,
          auditHumanTaskId: auditTask.id,
          auditSampleRate: rule.auditSampleRate,
        },
      });
    }
  }

  // Evaluate rolling window & consecutive rejection streak since last circuit-breaker reset.
  const recent = listOversightVerdictRecordsSince<OversightVerdictEntry>(
    input.functionId,
    currentState.lastResetAt
  );
  let consecutiveRejections = 0;
  for (let i = recent.length - 1; i >= 0; i -= 1) {
    if (recent[i].verdict === "reject") consecutiveRejections += 1;
    else break;
  }
  const windowSlice = rule.windowSize > 0 ? recent.slice(-rule.windowSize) : [];
  const windowRejections = windowSlice.filter((entry) => entry.verdict === "reject").length;
  const windowTotal = windowSlice.length;

  let tripReason: string | undefined;
  const rejectionLabel = input.rejectionSourceLabel?.trim() || "AI-gate rejections";
  if (rule.maxConsecutiveRejections > 0 && consecutiveRejections >= rule.maxConsecutiveRejections) {
    tripReason = `${consecutiveRejections} consecutive ${rejectionLabel} (threshold: ${rule.maxConsecutiveRejections}).`;
  } else if (
    rule.windowSize > 0 &&
    rule.maxRejectionsInWindow > 0 &&
    windowRejections >= rule.maxRejectionsInWindow
  ) {
    tripReason = `${windowRejections} rejections in the last ${windowTotal} verdicts (threshold: ${rule.maxRejectionsInWindow}/${rule.windowSize}).`;
  }

  if (tripReason && !currentState.tripped) {
    pauseBusinessFunctionRuntime(input.functionId);
    const describeTask = (taskId: string): string => {
      const raw = getJob(taskId)?.task?.replace(/\s+/g, " ").trim();
      if (!raw) return taskId;
      return raw.length <= 80 ? raw : `${raw.slice(0, 79).trimEnd()}…`;
    };
    const recentFailedIds = Array.from(
      new Set(
        recent
          .filter((entry) => entry.verdict === "reject")
          .slice(-5)
          .map((entry) => entry.sourceTaskId)
      )
    );
    const triggeringTaskName = describeTask(input.sourceTaskId);
    const plainWhy = /deterministic telemetry/i.test(tripReason)
      ? "a safety test failed on a test server (live servers were not touched)."
      : tripReason;
    const escalation = createHumanTask({
      title: `Safety stop: "${fnLabel}" was paused`,
      instructions: [
        `Arturo paused "${fnLabel}" for safety because ${plainWhy}`,
        `Failed task: ${triggeringTaskName}`,
        `What happened: ${input.reason} (checked by ${input.checkerWorker})`,
        ...(recentFailedIds.length > 1
          ? [`Other failed tasks: ${recentFailedIds.filter((id) => id !== input.sourceTaskId).map(describeTask).join("; ")}`]
          : []),
        "",
        `Once you have fixed the problem, run /resume to turn "${fnLabel}" back on.`,
      ].join("\n"),
      owner: rule.auditAssignee ?? rule.setBy,
      toWorker: rule.auditAssignee ?? rule.setBy,
      fromWorker: input.checkerWorker,
      handoverJobId: input.sourceTaskId,
      purpose: "circuit-breaker-escalation",
    });

    saveOversightStateRecord<FunctionOversightState>(input.functionId, {
      ...currentState,
      tripped: true,
      tripReason,
      trippedAt: now,
      trippedByTaskId: input.sourceTaskId,
      escalationHumanTaskId: escalation.id,
    });

    appendRuntimeEventToStore({
      id: crypto.randomUUID(),
      type: "runtime.oversight.circuit_breaker_tripped",
      level: "warn",
      message: `Circuit breaker tripped for "${fnLabel}": ${tripReason} Function paused; Human Task ${escalation.id} created.`,
      timestamp: now,
      payload: {
        functionId: input.functionId,
        sourceTaskId: input.sourceTaskId,
        tripReason,
        consecutiveRejections,
        windowRejections,
        windowTotal,
        escalationHumanTaskId: escalation.id,
      },
    });

    return {
      evaluated: true,
      circuitBreakerTripped: true,
      tripReason,
      escalationHumanTaskId: escalation.id,
      auditSampled,
      ...(auditHumanTaskId ? { auditHumanTaskId } : {}),
      consecutiveRejections,
      windowRejections,
      windowTotal,
    };
  }

  return {
    evaluated: true,
    circuitBreakerTripped: currentState.tripped,
    ...(currentState.tripReason ? { tripReason: currentState.tripReason } : {}),
    ...(currentState.escalationHumanTaskId ? { escalationHumanTaskId: currentState.escalationHumanTaskId } : {}),
    auditSampled,
    ...(auditHumanTaskId ? { auditHumanTaskId } : {}),
    consecutiveRejections,
    windowRejections,
    windowTotal,
  };
}

/**
 * Evaluates a Business Function's HMAC-signed oversight rule directly from
 * deterministic machine telemetry (for example, a Ring 0 canary update exit
 * code, HTTP health-probe 5xx, or bespoke service crash) WITHOUT relying on
 * an AI `guardian` text verdict.
 *
 * When a failure trips the circuit breaker, the Business Function auto-pauses,
 * an escalated Human Task is created, and a `runtime.oversight.telemetry_breaker_tripped`
 * event is appended (including any automatic rollback receipt).
 *
 * Params:
 * - input: Function ID, source Task ID, probe identifier, pass/fail boolean, reason,
 *   optional reporter label, optional rollback receipt line, and optional timestamp.
 *
 * Returns:
 * - Standard `OversightEvaluationResult` reflecting tamper, trip, and escalation state.
 *
 * SIDE EFFECT: Persists telemetry verdict, may pause the Function, create a Human Task,
 * and append runtime events.
 */
const TELEMETRY_EVENT_SEQUENCE_OFFSET_MS = 1;

export function evaluateFunctionOversightAfterTelemetry(input: {
  readonly functionId: string;
  readonly sourceTaskId: string;
  readonly probeId: string;
  readonly passed: boolean;
  readonly reason: string;
  readonly reporter?: string;
  readonly rollbackReceiptLine?: string;
  readonly now?: number;
}): OversightEvaluationResult {
  const now = input.now ?? Date.now();
  const wasAlreadyTripped = getFunctionOversightState(input.functionId).tripped;
  const detailedReason = input.rollbackReceiptLine
    ? `${input.reason} | ${input.rollbackReceiptLine}`
    : input.reason;

  const evaluation = evaluateFunctionOversightAfterVerdict({
    functionId: input.functionId,
    sourceTaskId: input.sourceTaskId,
    checkTaskId: input.probeId,
    verdict: input.passed ? "pass" : "reject",
    reason: detailedReason,
    checkerWorker: input.reporter ?? "Deterministic Telemetry Probe",
    rejectionSourceLabel: "deterministic telemetry failures",
    now,
  });

  // Emit the telemetry-specific trip event only on the false -> true transition,
  // offset by 1ms so it sorts immediately after the base circuit_breaker_tripped event.
  if (!input.passed && evaluation.circuitBreakerTripped && !wasAlreadyTripped) {
    appendRuntimeEventToStore({
      id: crypto.randomUUID(),
      type: "runtime.oversight.telemetry_breaker_tripped",
      level: "warn",
      message: `TELEMETRY TRIPPED for ${input.functionId} (probe ${input.probeId}): ${detailedReason}`,
      timestamp: now + TELEMETRY_EVENT_SEQUENCE_OFFSET_MS,
      payload: {
        functionId: input.functionId,
        sourceTaskId: input.sourceTaskId,
        probeId: input.probeId,
        ...(input.rollbackReceiptLine ? { rollbackReceiptLine: input.rollbackReceiptLine } : {}),
        ...(evaluation.escalationHumanTaskId
          ? { escalationHumanTaskId: evaluation.escalationHumanTaskId }
          : {}),
      },
    });
  }

  return evaluation;
}

/** Human-readable one-line oversight summary for a Business Function. */
export function describeFunctionOversight(functionId: string): string | undefined {
  const { rule, verified } = getFunctionOversightRule(functionId);
  if (!rule) return undefined;
  if (!verified) return "Oversight rule tampered (fail-closed — Function paused)";
  const state = getFunctionOversightState(functionId);
  const breaker =
    rule.maxConsecutiveRejections > 0
      ? `circuit breaker ${rule.maxConsecutiveRejections} consecutive or ${rule.maxRejectionsInWindow}/${rule.windowSize}`
      : "circuit breaker off";
  const audit =
    rule.auditSampleRate > 0
      ? `${Math.round(rule.auditSampleRate * 100)}% random human audit`
      : "audit sampling off";
  const status = state.tripped ? `TRIPPED (${state.tripReason ?? "paused"})` : "armed";
  return `${status} · ${breaker} · ${audit}${rule.auditAssignee ? ` -> ${rule.auditAssignee}` : ""}`;
}

/** Clears all persisted oversight rules, states, and verdicts (used by /reset and tests). */
export function clearOversightGovernance(): void {
  clearPersistedOversight();
}

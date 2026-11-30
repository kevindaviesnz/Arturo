/**
 * Who may sign off each business function's work, and the owner's grants
 * that let one AI worker accept its results (worker sign-off final, points 4,
 * 8 and 9; stories 6 and 7).
 *
 * The rule, per Function:
 * - Not answered ("Decide later"): only a person can sign off.
 * - "person" (Only a person): only a person can sign off.
 * - "person-or-ai" (A person or an AI worker): an AI worker may accept, but
 *   only with a grant (below) and only where every other check allows.
 *
 * Setup records the first answer, signed. After that:
 * - Making a person sign off is a tightening: at once, by anyone who can
 *   sign off at the business, a signed record and an Event. A waiting
 *   loosening is dropped.
 * - Allowing an AI worker is a loosening, by the agreed pattern: owner only
 *   (signed in), a typed reason, a signed record and an Event, an email
 *   notice that must be accepted first, a 12-hour wait, and Cancel by anyone
 *   who can sign off. Refused for a locked or people-only Function: a person
 *   must always sign those off.
 *
 * A grant, per Function and AI worker (keyed by stable Worker ID), is a
 * loosening by the same full steps. Removing one is at once. A grant counts
 * only when its signature verifies, its wait has passed, the Function still
 * allows AI workers, and the Worker ID is still a registered AI worker.
 *
 * Anything that does not verify counts as "only a person" (fail closed).
 *
 * The same local signing key signs these as signs sign-offs: anyone who can
 * read the data folder can forge either (THREAT_MODEL item 1).
 *
 * SIDE EFFECT: Reads and writes the runtime database; may send a notice.
 */

import crypto from "node:crypto";

import { isFunctionTerminalOnly } from "./terminalOnlyMark";

import { formatNzTime, formatNzTimeThenDay } from "../core/nzTime";
import { getWorker, getWorkerById } from "../control/workers";
import { maySignOff, refuseUnlessOwner, type Account } from "../identity/companySignIn";
import { sendClaimOnceMail } from "../offterminal/claimOnceEmail";
import { SIGN_OFF_LOOSENING_HOURS, WEB_SEARCH_REASON_MAX_CHARS } from "../runtime/chainLimits";
import { listJobs } from "../runtime/jobQueue";
import { readResultSetAsideStanding } from "../runtime/resultSetAside";
import { readResultSignOffStanding } from "../runtime/resultSignOff";
import { broadcastEvent } from "../runtime/runtimeEventPublisher";
import { getLocalApprovalSigningSecret } from "../runtime/runtimeSecrets";
import {
  clearPersistedSignOffRules,
  deleteAiSignOffGrantRow,
  loadAiSignOffGrantRow,
  loadAiSignOffGrantRows,
  loadSignOffRuleRow,
  saveAiSignOffGrantRow,
  saveSignOffRuleRow,
} from "../storage/signOffRuleRepository";
import { getBusinessFunctionDefinition } from "./businessFunctionDefinitionStore";
import { effectiveFunctionMark, isBlockingFunctionMark } from "./functionMark";

export type SignOffRuleValue = "person" | "person-or-ai";

type PendingLoosening = {
  readonly reason: string;
  readonly notifyTo: string;
  readonly requestedBy: string;
  readonly requestedByUserId?: string;
  readonly requestedAt: number;
  readonly effectiveAt: number;
};

export type SignOffRule = {
  readonly functionId: string;
  readonly enterpriseId: string;
  readonly rule: SignOffRuleValue;
  readonly how: "setup" | "change";
  readonly version: number;
  readonly changedBy: string;
  readonly changedByUserId?: string;
  readonly at: number;
  readonly pending?: PendingLoosening;
  readonly signature: string;
};

export type SignOffRuleStanding = {
  /** Who may sign off now. */
  readonly effective: SignOffRuleValue;
  readonly state: "undecided" | "verified" | "unverified";
  readonly rule?: SignOffRule;
  /** Always a person: a locked or people-only Function. */
  readonly always: boolean;
};

export type AiSignOffGrantRecord = {
  readonly grantId: string;
  readonly functionId: string;
  readonly enterpriseId: string;
  readonly workerId: string;
  readonly workerName: string;
  readonly grantedBy: string;
  readonly grantedByUserId?: string;
  readonly reason: string;
  readonly notifyTo: string;
  readonly requestedAt: number;
  readonly effectiveAt: number;
  readonly signature: string;
};

type Refusal = { readonly refused: string };
type Outcome = { readonly message: string };

const YES_ONLY = new Set(["y", "yes", "ok", "okay"]);

/** PURE. */
function sign(purpose: string, fields: object): string {
  return crypto.createHmac("sha256", getLocalApprovalSigningSecret()).update(JSON.stringify({ purpose, ...fields })).digest("hex");
}

function verifies(purpose: string, record: { readonly signature?: string }): boolean {
  const { signature, ...rest } = record as Record<string, unknown>;
  const expected = Buffer.from(sign(purpose, rest));
  const actual = Buffer.from(String(signature ?? ""));
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

/** The loosening wait in milliseconds. PURE. */
export function signOffLooseningWaitMs(): number {
  return SIGN_OFF_LOOSENING_HOURS * 60 * 60 * 1000;
}

function labelOf(functionId: string): string {
  return getBusinessFunctionDefinition(functionId)?.label ?? "this Function";
}

function isAlwaysPerson(functionId: string): boolean {
  return isBlockingFunctionMark(effectiveFunctionMark(functionId)) || isFunctionTerminalOnly(functionId);
}

function reasonRefusal(reason: string | undefined): string | undefined {
  const trimmed = (reason ?? "").trim();
  if (!trimmed || YES_ONLY.has(trimmed.toLowerCase())) return "Say why, in your own words, not only yes.";
  if (trimmed.length > WEB_SEARCH_REASON_MAX_CHARS) return `Keep the reason under ${WEB_SEARCH_REASON_MAX_CHARS} characters.`;
  return undefined;
}

const validEmail = (value: string): boolean => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value.trim());

// ---------------------------------------------------------------- the rule

/**
 * Who may sign off a Function's work at `now`. A waiting loosening counts
 * once its wait has passed. Unverified, or no Function, is "only a person".
 *
 * SIDE EFFECT: Reads the rule, the Function mark and the signing secret.
 */
export function getSignOffRuleStanding(functionId: string | undefined, now = Date.now()): SignOffRuleStanding {
  if (!functionId) return { effective: "person", state: "undecided", always: true };
  const always = isAlwaysPerson(functionId);
  const text = loadSignOffRuleRow(functionId);
  if (text === undefined) return { effective: "person", state: "undecided", always };
  try {
    const rule = JSON.parse(text) as SignOffRule;
    if (rule.functionId === functionId && verifies("sign-off-rule", rule)) {
      const due = rule.pending && rule.pending.effectiveAt <= now;
      const effective: SignOffRuleValue = always ? "person" : rule.rule === "person-or-ai" || due ? "person-or-ai" : "person";
      return { effective, state: "verified", rule, always };
    }
  } catch {
    // Unreadable: fail closed below.
  }
  return { effective: "person", state: "unverified", always };
}

function saveRule(fields: Omit<SignOffRule, "signature">, eventText: string): SignOffRule {
  const signed = { ...fields, signature: sign("sign-off-rule", fields) };
  saveSignOffRuleRow(fields.functionId, JSON.stringify(signed));
  broadcastEvent("governance.sign-off-rule", "info", eventText);
  return signed;
}

/** Results of this Function waiting for a sign-off now. SIDE EFFECT: Reads Tasks and records. */
export function resultsWaitingFor(functionId: string): number {
  return listJobs().filter((job) =>
    job.businessFunctionId === functionId && job.status === "completed" && job.output
    && readResultSignOffStanding(job).state !== "signed"
    && readResultSetAsideStanding(job).state !== "set_aside").length;
}

/**
 * Records the answer given at setup, signed. Only the first answer: a later
 * change goes through tightening or loosening. "Decide later" records
 * nothing (only a person until then).
 *
 * SIDE EFFECT: Writes the signed rule and an Event.
 */
export function recordSetupSignOffAnswer(input: { readonly functionId: string; readonly answer: SignOffRuleValue; readonly as: string; readonly now?: number }): Outcome | Refusal {
  const definition = getBusinessFunctionDefinition(input.functionId);
  if (!definition) return { refused: "That Function was not found. Nothing was recorded." };
  const standing = getSignOffRuleStanding(input.functionId, input.now);
  if (standing.state !== "undecided") return { refused: `Who may sign off ${definition.label} work is already recorded. Change it with /sign-off-rule. Nothing was recorded.` };
  if (input.answer === "person-or-ai" && standing.always) return { refused: `A person must always sign off ${definition.label} work. Nothing was recorded.` };
  const now = input.now ?? Date.now();
  const words = input.answer === "person" ? "only a person" : "a person or an AI worker";
  saveRule({ functionId: input.functionId, enterpriseId: definition.enterpriseId, rule: input.answer, how: "setup", version: 1, changedBy: input.as, at: now },
    `${input.as} answered at setup: ${words} may sign off ${definition.label} work.`);
  return { message: `${definition.label}: ${input.answer === "person" ? "only a person can sign off." : "a person or an AI worker can sign off. No AI worker can accept anything until the owner gives it a grant."}` };
}

/**
 * Makes a person sign off this Function's work, at once. Drops any waiting
 * loosening.
 *
 * SIDE EFFECT: Writes the signed rule and an Event.
 */
export function tightenSignOffRule(input: { readonly functionId: string; readonly actor?: Account; readonly as: string; readonly now?: number }): Outcome | Refusal {
  const definition = getBusinessFunctionDefinition(input.functionId);
  if (!definition) return { refused: "That Function was not found. Nothing was changed." };
  const who = input.actor?.displayName ?? input.as;
  if (!maySignOff(definition.enterpriseId, who)) return { refused: "Only someone who can sign off may make a person sign off. Nothing was changed." };
  const now = input.now ?? Date.now();
  const standing = getSignOffRuleStanding(input.functionId, now);
  if (standing.state === "verified" && standing.rule!.rule === "person" && !standing.rule!.pending) {
    return { refused: `A person must already sign off ${definition.label} work. Nothing was changed.` };
  }
  saveRule({
    functionId: input.functionId, enterpriseId: definition.enterpriseId, rule: "person", how: "change",
    version: (standing.rule?.version ?? 0) + 1, changedBy: who, ...(input.actor?.userId ? { changedByUserId: input.actor.userId } : {}), at: now,
  }, `${who}: from now on a person must sign off ${definition.label} work.`);
  const waiting = resultsWaitingFor(input.functionId);
  return {
    message: `From now on a person must sign off ${definition.label} work.${waiting ? ` ${waiting} result${waiting === 1 ? "" : "s"} already waiting now need${waiting === 1 ? "s" : ""} a person.` : ""}`,
  };
}

/**
 * Starts the loosening that lets AI workers accept this Function's work.
 * The notice must be accepted first; then the 12-hour wait.
 *
 * SIDE EFFECT: Sends a notice; writes the signed rule and an Event.
 */
export async function requestSignOffRuleLoosening(input: {
  readonly functionId: string;
  readonly actor: Account | undefined;
  readonly reason: string;
  readonly notifyTo: string;
  readonly now?: number;
}): Promise<Outcome | Refusal> {
  const definition = getBusinessFunctionDefinition(input.functionId);
  if (!definition) return { refused: "That Function was not found. Nothing was changed." };
  if (refuseUnlessOwner(input.actor, definition.enterpriseId, "let AI workers accept work", "refused")) return { refused: "Only the owner can let AI workers accept work. Nothing was changed." };
  const problem = reasonRefusal(input.reason);
  if (problem) return { refused: `${problem} Nothing was changed.` };
  if (!validEmail(input.notifyTo)) return { refused: "Say who should get the notice, as an email address. Nothing was changed." };
  const now = input.now ?? Date.now();
  const standing = getSignOffRuleStanding(input.functionId, now);
  if (standing.always) return { refused: `A person must always sign off ${definition.label} work. Nothing was changed.` };
  if (standing.state === "unverified") return { refused: "The rule could not be checked, so it counts as only a person. Nothing was changed." };
  if (standing.effective === "person-or-ai") return { refused: `AI workers may already accept ${definition.label} work, with a grant. Nothing was changed.` };
  if (standing.rule?.pending && standing.rule.pending.effectiveAt > now) return { refused: `A change is already waiting, until ${formatNzTime(standing.rule.pending.effectiveAt)}. Cancel it first.` };
  const effectiveAt = now + signOffLooseningWaitMs();
  const text = `This changes at ${formatNzTimeThenDay(effectiveAt)} unless you cancel. Until then a person must still sign off.`;
  const sent = await sendClaimOnceMail({
    to: input.notifyTo.trim(),
    subject: `AI workers may accept ${definition.label} work from ${formatNzTime(effectiveAt)}`,
    text: `${input.actor!.displayName} asked to let AI workers accept ${definition.label} work. ${text} Anyone who can sign off may cancel it at the Arturo computer.`,
  });
  if (sent !== "accepted") return { refused: "The notice could not be sent, so nothing was changed." };
  saveRule({
    functionId: input.functionId, enterpriseId: definition.enterpriseId, rule: "person", how: "change",
    version: (standing.rule?.version ?? 0) + 1, changedBy: input.actor!.displayName, changedByUserId: input.actor!.userId, at: now,
    pending: { reason: input.reason.trim(), notifyTo: input.notifyTo.trim(), requestedBy: input.actor!.displayName, requestedByUserId: input.actor!.userId, requestedAt: now, effectiveAt },
  }, `${input.actor!.displayName} asked to let AI workers accept ${definition.label} work. ${text} Reason: ${input.reason.trim()}`);
  return { message: text };
}

/** Cancels a waiting loosening. Anyone who can sign off. SIDE EFFECT: Writes the signed rule and an Event. */
export function cancelSignOffRuleLoosening(input: { readonly functionId: string; readonly as: string; readonly now?: number }): Outcome | Refusal {
  const definition = getBusinessFunctionDefinition(input.functionId);
  if (!definition) return { refused: "That Function was not found." };
  if (!maySignOff(definition.enterpriseId, input.as)) return { refused: "Only someone who can sign off may cancel this." };
  const now = input.now ?? Date.now();
  const standing = getSignOffRuleStanding(input.functionId, now);
  const pending = standing.rule?.pending;
  if (standing.state !== "verified" || !pending || pending.effectiveAt <= now) return { refused: "No change is waiting." };
  const { pending: _dropped, signature: _signature, ...rest } = standing.rule!;
  saveRule({ ...rest, version: rest.version + 1 }, `${input.as} cancelled the waiting change to who may sign off ${definition.label} work.`);
  return { message: "The change was cancelled. A person must still sign off." };
}

/** The Function line. SIDE EFFECT: Reads the rule. */
export function describeSignOffRule(functionId: string, now = Date.now()): string {
  const standing = getSignOffRuleStanding(functionId, now);
  if (standing.always) return "A person must always sign off.";
  if (standing.state === "unverified") return "The rule could not be checked, so only a person can sign off.";
  if (standing.state === "undecided") return "Not decided yet: only a person can sign off.";
  const pending = standing.rule?.pending;
  if (pending && pending.effectiveAt > now) return `Only a person can sign off. This changes at ${formatNzTimeThenDay(pending.effectiveAt)} unless you cancel. Until then a person must still sign off.`;
  return standing.effective === "person-or-ai" ? "A person, or an AI worker the owner has given a grant, can sign off." : "Only a person can sign off.";
}

/**
 * The rule line on a Function's detail screen (worker sign-off final, story
 * 6: "Not decided yet: only a person can sign off."), with the terminal-only
 * mark where it is on.
 *
 * SIDE EFFECT: Reads the rule and the mark.
 */
export function formatFunctionSignOffLine(functionId: string, now = Date.now()): string {
  const words = isFunctionTerminalOnly(functionId)
    ? "A person must always sign off, at the terminal only."
    : describeSignOffRule(functionId, now);
  return `  Who signs off: ${words}`;
}

/** The setup summary's words for the rule. SIDE EFFECT: Reads the rule. */
export function summariseSignOffRule(functionId: string, now = Date.now()): string {
  const standing = getSignOffRuleStanding(functionId, now);
  if (standing.always) return "a person must sign off (always)";
  if (standing.state === "undecided") return "Only a person (not answered)";
  if (standing.state === "unverified") return "Only a person (the rule could not be checked)";
  return standing.effective === "person-or-ai" ? "A person or an AI worker" : "Only a person";
}

// ---------------------------------------------------------------- grants

/**
 * The grant letting this AI worker accept this Function's results now, if
 * one stands. SIDE EFFECT: Reads the grant, rule, Worker registry and secret.
 */
export function getAiSignOffGrant(input: { readonly functionId?: string; readonly workerId: string; readonly now?: number }): AiSignOffGrantRecord | undefined {
  if (!input.functionId) return undefined;
  const now = input.now ?? Date.now();
  if (getSignOffRuleStanding(input.functionId, now).effective !== "person-or-ai") return undefined;
  const text = loadAiSignOffGrantRow(input.functionId, input.workerId);
  if (!text) return undefined;
  try {
    const grant = JSON.parse(text) as AiSignOffGrantRecord;
    if (grant.functionId !== input.functionId || grant.workerId !== input.workerId || !verifies("ai-sign-off-grant", grant)) return undefined;
    if (grant.effectiveAt > now) return undefined;
    if (getWorkerById(grant.workerId)?.kind !== "ai") return undefined;
    return grant;
  } catch {
    return undefined;
  }
}

/** Every grant on a Function, verified or not, for status. SIDE EFFECT: Reads grants. */
export function listAiSignOffGrants(functionId: string): Array<{ readonly grant?: AiSignOffGrantRecord; readonly verified: boolean }> {
  return loadAiSignOffGrantRows(functionId).map((text) => {
    try {
      const grant = JSON.parse(text) as AiSignOffGrantRecord;
      return { grant, verified: verifies("ai-sign-off-grant", grant) };
    } catch {
      return { verified: false };
    }
  });
}

/**
 * Asks to let one AI worker accept this Function's results: a loosening by
 * the full steps. SIDE EFFECT: Sends a notice; writes the signed grant and an Event.
 */
export async function requestAiSignOffGrant(input: {
  readonly functionId: string;
  readonly workerName: string;
  readonly actor: Account | undefined;
  readonly reason: string;
  readonly notifyTo: string;
  readonly now?: number;
}): Promise<Outcome | Refusal> {
  const definition = getBusinessFunctionDefinition(input.functionId);
  if (!definition) return { refused: "That Function was not found. Nothing was changed." };
  if (refuseUnlessOwner(input.actor, definition.enterpriseId, "let an AI worker accept work", "refused")) return { refused: "Only the owner can let an AI worker accept work. Nothing was changed." };
  const problem = reasonRefusal(input.reason);
  if (problem) return { refused: `${problem} Nothing was changed.` };
  if (!validEmail(input.notifyTo)) return { refused: "Say who should get the notice, as an email address. Nothing was changed." };
  const worker = getWorker(input.workerName.trim());
  if (!worker?.id || worker.kind !== "ai") return { refused: `${input.workerName} is not a registered AI worker. Nothing was changed.` };
  const now = input.now ?? Date.now();
  const standing = getSignOffRuleStanding(input.functionId, now);
  if (standing.always) return { refused: `A person must always sign off ${definition.label} work. Nothing was changed.` };
  if (standing.effective !== "person-or-ai") return { refused: `Only a person can sign off ${definition.label} work. Let AI workers accept it first with /sign-off-rule allow-ai. Nothing was changed.` };
  if (loadAiSignOffGrantRow(input.functionId, worker.id)) return { refused: `${worker.name} already has a grant, or one is waiting, for ${definition.label}. Remove it first. Nothing was changed.` };
  const effectiveAt = now + signOffLooseningWaitMs();
  const text = `${worker.name} (AI worker) may accept ${definition.label} results from ${formatNzTime(effectiveAt)} unless you cancel. Until then a person must still sign off.`;
  const sent = await sendClaimOnceMail({ to: input.notifyTo.trim(), subject: `An AI worker may accept ${definition.label} results`, text: `${input.actor!.displayName} asked: ${text} Anyone who can sign off may cancel it at the Arturo computer.` });
  if (sent !== "accepted") return { refused: "The notice could not be sent, so nothing was changed." };
  const fields = {
    grantId: `aigrant-${crypto.randomUUID()}`, functionId: input.functionId, enterpriseId: definition.enterpriseId, workerId: worker.id, workerName: worker.name,
    grantedBy: input.actor!.displayName, grantedByUserId: input.actor!.userId, reason: input.reason.trim(), notifyTo: input.notifyTo.trim(), requestedAt: now, effectiveAt,
  };
  saveAiSignOffGrantRow(input.functionId, worker.id, JSON.stringify({ ...fields, signature: sign("ai-sign-off-grant", fields) }));
  broadcastEvent("governance.ai-sign-off-grant", "info", `${input.actor!.displayName}: ${text} Reason: ${input.reason.trim()}`);
  return { message: text };
}

/**
 * Removes a grant, or cancels one still waiting. At once (a tightening), by
 * anyone who can sign off. SIDE EFFECT: Deletes the grant and writes an Event.
 */
export function removeAiSignOffGrant(input: { readonly functionId: string; readonly workerName: string; readonly as: string }): Outcome | Refusal {
  const definition = getBusinessFunctionDefinition(input.functionId);
  if (!definition) return { refused: "That Function was not found." };
  if (!maySignOff(definition.enterpriseId, input.as)) return { refused: "Only someone who can sign off may remove a grant." };
  const worker = getWorker(input.workerName.trim());
  const row = listAiSignOffGrants(input.functionId).find((one) => one.grant && (one.grant.workerId === worker?.id || one.grant.workerName.toLowerCase() === input.workerName.trim().toLowerCase()));
  if (!row?.grant) return { refused: `${input.workerName} has no grant for ${definition.label}.` };
  deleteAiSignOffGrantRow(input.functionId, row.grant.workerId);
  broadcastEvent("governance.ai-sign-off-grant", "info", `${input.as} removed ${row.grant.workerName}'s grant to accept ${definition.label} results.`);
  return { message: `${row.grant.workerName} (AI worker) can no longer accept ${definition.label} results. A person must sign them off.` };
}

/** SIDE EFFECT: Deletes every rule and grant (tests and /reset). */
export function clearSignOffRules(): void {
  clearPersistedSignOffRules();
}

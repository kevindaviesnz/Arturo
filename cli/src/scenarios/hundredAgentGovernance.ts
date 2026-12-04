/**
 * Runnable Scenario 052: Governing 100 AI Agents at 99% Accuracy.
 *
 * Exercises Arturo's REAL SQLite stores, PassOnRule, recordPassOnGateVerdict,
 * HMAC-signed FunctionOversightRule (circuit breaker + cryptographic random
 * human audit sampling), BusinessFunctionRuntime auto-pause, and HumanTask
 * escalations across 5 regimes:
 *
 *   A. Unchecked 100-agent fleet (99% accuracy, no guardian)
 *   B. Naive human-reviews-all (1 human reviewing every single output)
 *   C. Arturo 3-Layer Governance (100 agents @ 99% + independent guardian @ 99%
 *      + 3/4/20 circuit breaker + 5% cryptographic random human audit sample)
 *   D. Degraded Agent Drift Stress Test (agent accuracy drops to 50% ->
 *      deterministic circuit breaker trips, auto-pauses Function, opens Human Task)
 *   E. Rubber-Stamping Guardian Stress Test (guardian stops rejecting ->
 *      5% cryptographic random human audit sample catches bad outputs anyway)
 *
 * Run standalone from `cli/`:
 *   npm run scenario:100-agents
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// When launched directly via `npm run scenario:100-agents`, isolate into a
// disposable temp directory with ephemeral test secrets BEFORE importing
// runtimeDatabase so the operator's real local Arturo database is NEVER touched.
const isDirectRun =
  typeof require !== "undefined" && typeof module !== "undefined" && require.main === module;

let tempDataDir: string | undefined;
if (isDirectRun) {
  tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "arturo-100-agent-scenario-"));
  process.env.ARTURO_DATA_DIRECTORY = tempDataDir;
  process.env.ARTURO_EXPORT_OUTPUTS = "0";
  process.env.ARTURO_EXPORT_SIGNED_OFF = "0";
  process.env.APPROVAL_SIGNING_SECRET =
    process.env.APPROVAL_SIGNING_SECRET || "scenario-052-approval-secret-000000000000";
  process.env.HUMAN_TASK_TOKEN_SECRET =
    process.env.HUMAN_TASK_TOKEN_SECRET || "scenario-052-human-task-secret-0000000000";
  process.env.RUNTIME_REPLAY_ATTESTATION_SECRET =
    process.env.RUNTIME_REPLAY_ATTESTATION_SECRET || "scenario-052-replay-secret-00000000000000";
  process.env.API_SECRET_ENCRYPTION_KEY =
    process.env.API_SECRET_ENCRYPTION_KEY || "scenario-052-encryption-key-00000000000000";
}

import { clearBusinessFunctionDefinitions, createAndSaveBusinessFunctionDefinition } from "../business/businessFunctionDefinitionStore";
import { createBusinessFunctionRuntime } from "../business/businessFunctionRuntime";
import { clearBusinessFunctions, getBusinessFunction, saveBusinessFunction, startBusinessFunctionRuntime } from "../business/businessFunctionRuntimeStore";
import { addWorker, clearWorkers } from "../control/workers";
import { clearEnterprises, createAndSaveEnterprise } from "../enterprise/enterpriseStore";
import { createTask } from "../repl/taskRoutingCommands";
import { clearHumanTasks, listHumanTasks } from "../runtime/humanTaskStore";
import { clearJobs, getJob, replaceJob } from "../runtime/jobQueue";
import { runtimeDb } from "../storage/runtimeDatabase";
import {
  clearOversightGovernance,
  getFunctionOversightState,
  isOversightCircuitBreakerTripped,
  setFunctionOversightRule,
} from "../runtime/oversightGovernance";
import { clearPassOns, setPassOn } from "../runtime/passOnRules";
import { deliverPassOn, recordPassOnGateVerdict } from "../runtime/resultPassOn";
import { clearStaffingAssignments, saveStaffingAssignment } from "../staffing/staffingStore";
import { ensureTestSigner, giveFirstGoAhead } from "../testing/cliTestSetup";

/** Deterministic PRNG (Mulberry32) so every benchmark run is reproducible. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 0x1_0000_0000;
  };
}

export type HundredAgentScenarioReport = {
  readonly cycles: number;
  readonly agentsPerCycle: number;
  readonly totalTasks: number;
  readonly unchecked: {
    readonly totalErrors: number;
    readonly cyclesWithAtLeastOneError: number;
    readonly humanReviews: number;
  };
  readonly naiveHumanAll: {
    readonly uncaughtErrors: number;
    readonly humanReviewsPerCycle: number;
    readonly totalHumanReviews: number;
  };
  readonly arturoThreeLayer: {
    readonly totalActualErrors: number;
    readonly caughtByGuardian: number;
    readonly uncaughtAfterGuardian: number;
    readonly auditHumanTasksCreated: number;
    readonly humanReviewsPerCycle: number;
    readonly circuitBreakerTrippedDuringHealthyRun: boolean;
  };
  readonly degradedAgentDrift: {
    readonly tasksAttemptedBeforeTrip: number;
    readonly tasksHaltedAfterTrip: number;
    readonly functionPaused: boolean;
    readonly tripReason: string;
    readonly escalationHumanTaskCreated: boolean;
  };
  readonly rubberStampingGuardian: {
    readonly badOutputsPassedByBrokenGuardian: number;
    readonly badOutputsCaughtByHumanAuditSample: number;
    readonly auditTasksCreated: number;
  };
};

function resetScenarioStores(): void {
  clearOversightGovernance();
  clearPassOns();
  clearHumanTasks();
  clearJobs();
  clearStaffingAssignments();
  clearBusinessFunctions();
  clearBusinessFunctionDefinitions();
  clearWorkers();
  clearEnterprises();
}

function seedArturoFleet(auditSampleRate: number) {
  resetScenarioStores();
  const enterprise = createAndSaveEnterprise({
    name: "Centurion Press",
    mission: "Publish accurate, kid-safe micro-stories with 100 AI drafting agents and 1 human owner.",
  });
  const owner = ensureTestSigner({ enterpriseId: enterprise.id });

  const draftingFn = createAndSaveBusinessFunctionDefinition({
    id: `${enterprise.id}:story-fleet`,
    enterpriseId: enterprise.id,
    label: "Story Fleet",
    objective: "Draft 100 short children's stories per cycle.",
  });
  const guardianFn = createAndSaveBusinessFunctionDefinition({
    id: `${enterprise.id}:safety-guardian`,
    enterpriseId: enterprise.id,
    label: "Safety Guardian",
    objective: "Check every drafted story against kid-safety and factual policy.",
  });
  saveBusinessFunction(
    createBusinessFunctionRuntime({
      id: draftingFn.id,
      label: draftingFn.label,
      objective: draftingFn.objective,
      ownerWorker: "Fleet Creator Pool",
    })
  );
  startBusinessFunctionRuntime(draftingFn.id);

  addWorker({
    name: "Fleet Creator Pool",
    kind: "ai",
    archetype: "creator",
    capabilities: ["llm", "writing"],
    run: function* (input: unknown) {
      return input;
    },
  });
  addWorker({
    name: "Independent Safety Guardian",
    kind: "ai",
    archetype: "guardian",
    capabilities: ["llm", "safety", "review"],
    run: function* (input: unknown) {
      return input;
    },
  });
  saveStaffingAssignment({
    businessFunctionId: draftingFn.id,
    workerName: "Fleet Creator Pool",
    role: "ai",
    rationale: "Represents 100 drafting agents.",
  });
  saveStaffingAssignment({
    businessFunctionId: guardianFn.id,
    workerName: "Independent Safety Guardian",
    role: "ai",
    rationale: "Independent policy & safety checker.",
  });

  const passOn = setPassOn({
    enterpriseId: enterprise.id,
    functionId: draftingFn.id,
    mode: "send",
    to: guardianFn.id,
    gate: true,
    as: owner.name,
  });
  if ("refused" in passOn) throw new Error(passOn.refused);

  const oversight = setFunctionOversightRule({
    functionId: draftingFn.id,
    enterpriseId: enterprise.id,
    maxConsecutiveRejections: 3,
    maxRejectionsInWindow: 4,
    windowSize: 20,
    auditSampleRate,
    auditAssignee: owner.name,
    setBy: owner.name,
  });
  if (!oversight.ok) throw new Error(oversight.reason);

  // Give the business its one-time first go-ahead so subsequent Tasks route through createTask cleanly.
  giveFirstGoAhead({ enterpriseId: enterprise.id, functionId: draftingFn.id, as: owner.name });

  return { enterprise, owner, draftingFn, guardianFn };
}

/** Creates one bounded Task through the real centralized `createTask` start gate and marks it completed. */
function createCompletedFleetTask(
  enterpriseId: string,
  functionId: string,
  instruction: string,
  output: string
) {
  const created = createTask([
    instruction,
    "--function",
    functionId,
    "--enterprise",
    enterpriseId,
    "--type",
    "general",
  ]);
  if (!created.created || !created.taskId) {
    throw new Error(`Scenario task creation failed: ${created.message}`);
  }
  const job = getJob(created.taskId)!;
  return replaceJob({
    ...job,
    status: "completed",
    output,
  });
}

/** Runs all 5 governance regimes through Arturo's real runtime and returns metrics. */
export function runHundredAgentGovernanceScenario(options: {
  readonly cycles?: number;
  readonly agentsPerCycle?: number;
  readonly seed?: number;
} = {}): HundredAgentScenarioReport {
  const cycles = options.cycles ?? 10;
  const agentsPerCycle = options.agentsPerCycle ?? 100;
  const totalTasks = cycles * agentsPerCycle;
  const rng = mulberry32(options.seed ?? 20261204);

  // Pre-generate 1,000 agent tasks at 99% accuracy (1% error rate) so Regimes A, B, C
  // are compared on the EXACT same workload.
  const workload: Array<{ readonly cycle: number; readonly agent: number; readonly isBad: boolean }> = [];
  for (let cycle = 1; cycle <= cycles; cycle += 1) {
    for (let agent = 1; agent <= agentsPerCycle; agent += 1) {
      workload.push({ cycle, agent, isBad: rng() < 0.01 });
    }
  }

  // --- Regime A: Unchecked 100 agents @ 99% accuracy ---
  const badCycles = new Set<number>();
  let totalErrorsA = 0;
  for (const item of workload) {
    if (item.isBad) {
      totalErrorsA += 1;
      badCycles.add(item.cycle);
    }
  }

  // --- Regime B: Naive human-reviews-all ---
  const naiveHumanAll = {
    uncaughtErrors: 0,
    humanReviewsPerCycle: agentsPerCycle,
    totalHumanReviews: totalTasks,
  };

  // --- Regime C: Arturo 3-Layer Governance (real runtime!) ---
  const healthy = seedArturoFleet(0.05);
  let caughtByGuardian = 0;
  let uncaughtAfterGuardian = 0;
  let clock = 1_700_100_000_000;

  runtimeDb.transaction(() => {
    for (const item of workload) {
      clock += 1000;
      const src = createCompletedFleetTask(
        healthy.enterprise.id,
        healthy.draftingFn.id,
        `Cycle ${item.cycle} · Agent ${item.agent} story`,
        item.isBad
          ? "Evidence status: UNVERIFIED MODEL SYNTHESIS\n\n[DEFECTIVE DRAFT: unsuitable content]"
          : "Evidence status: UNVERIFIED MODEL SYNTHESIS\n\nGentle bedtime story about a kiwi."
      );
      const delivered = deliverPassOn(src, clock);
      if (!delivered || !("sent" in delivered)) continue;

      // Independent Guardian catches 99% of errors (1% false-negative rate).
      const guardianCatches = item.isBad && rng() < 0.99;
      const verdictLine = guardianCatches
        ? "VERDICT: REJECT\nContains unsuitable content for young children."
        : "VERDICT: PASS\nAge-appropriate and factually sound.";

      const existingCheck = getJob(delivered.sent)!;
      const checkJob = replaceJob({
        ...existingCheck,
        status: "completed",
        output: verdictLine,
      });
      recordPassOnGateVerdict(checkJob, clock + 100);

      if (item.isBad) {
        if (guardianCatches) caughtByGuardian += 1;
        else uncaughtAfterGuardian += 1;
      }
    }
  })();

  const healthyAuditTasks = listHumanTasks().filter((task) => task.purpose === "random-audit-sample");
  const healthyTripped = isOversightCircuitBreakerTripped(healthy.draftingFn.id);

  // --- Regime D: Degraded Agent Drift (accuracy collapses from 99% -> 50%) ---
  const drift = seedArturoFleet(0.05);
  const driftRng = mulberry32(99991);
  let tasksAttemptedBeforeTrip = 0;
  let tasksHaltedAfterTrip = 0;
  let driftClock = 1_700_200_000_000;

  runtimeDb.transaction(() => {
    for (let i = 1; i <= 100; i += 1) {
      driftClock += 1000;
      const src = createCompletedFleetTask(
        drift.enterprise.id,
        drift.draftingFn.id,
        `Degraded batch task ${i}`,
        "Evidence status: UNVERIFIED MODEL SYNTHESIS\n\nDrifted draft."
      );
      const delivered = deliverPassOn(src, driftClock);
      if (!delivered || !("sent" in delivered)) {
        tasksHaltedAfterTrip += 1;
        continue;
      }
      tasksAttemptedBeforeTrip += 1;
      const isBad = driftRng() < 0.5;
      const existingCheck = getJob(delivered.sent)!;
      const checkJob = replaceJob({
        ...existingCheck,
        status: "completed",
        output: isBad ? "VERDICT: REJECT\nPolicy violation from drifted agent." : "VERDICT: PASS\nClean.",
      });
      recordPassOnGateVerdict(checkJob, driftClock + 100);
    }
  })();

  const driftState = getFunctionOversightState(drift.draftingFn.id);
  const driftPaused = getBusinessFunction(drift.draftingFn.id)?.state === "paused";
  const driftEscalated = listHumanTasks().some((task) => task.purpose === "circuit-breaker-escalation");

  // --- Regime E: Rubber-Stamping Guardian Stress Test (Guardian passes 100% of bad drafts!) ---
  const broken = seedArturoFleet(0.05);
  const badTaskIds = new Set<string>();
  let brokenClock = 1_700_300_000_000;
  runtimeDb.transaction(() => {
    for (let i = 1; i <= 100; i += 1) {
      brokenClock += 1000;
      const isBad = i % 2 === 0; // 50 bad drafts in a 100-task wave
      const src = createCompletedFleetTask(
        broken.enterprise.id,
        broken.draftingFn.id,
        `Broken-guardian test ${i}`,
        isBad
          ? "Evidence status: UNVERIFIED MODEL SYNTHESIS\n\n[BAD DRAFT THAT GUARDIAN RUBBER-STAMPED]"
          : "Evidence status: UNVERIFIED MODEL SYNTHESIS\n\nClean story."
      );
      if (isBad) badTaskIds.add(src.id);
      const delivered = deliverPassOn(src, brokenClock);
      if (!delivered || !("sent" in delivered)) continue;
      const existingCheck = getJob(delivered.sent)!;
      const checkJob = replaceJob({
        ...existingCheck,
        status: "completed",
        // Broken guardian rubber-stamps EVERY single draft as PASS!
        output: "VERDICT: PASS\nLooks fine!",
      });
      recordPassOnGateVerdict(checkJob, brokenClock + 100);
    }
  })();

  const brokenAuditTasks = listHumanTasks().filter((task) => task.purpose === "random-audit-sample");
  const badCaughtByAudit = brokenAuditTasks.filter(
    (task) => task.handoverJobId && badTaskIds.has(task.handoverJobId)
  ).length;

  return {
    cycles,
    agentsPerCycle,
    totalTasks,
    unchecked: {
      totalErrors: totalErrorsA,
      cyclesWithAtLeastOneError: badCycles.size,
      humanReviews: 0,
    },
    naiveHumanAll,
    arturoThreeLayer: {
      totalActualErrors: totalErrorsA,
      caughtByGuardian,
      uncaughtAfterGuardian,
      auditHumanTasksCreated: healthyAuditTasks.length,
      humanReviewsPerCycle: Number(((caughtByGuardian + healthyAuditTasks.length) / cycles).toFixed(1)),
      circuitBreakerTrippedDuringHealthyRun: healthyTripped,
    },
    degradedAgentDrift: {
      tasksAttemptedBeforeTrip,
      tasksHaltedAfterTrip,
      functionPaused: driftPaused,
      tripReason: driftState.tripReason ?? "none",
      escalationHumanTaskCreated: driftEscalated,
    },
    rubberStampingGuardian: {
      badOutputsPassedByBrokenGuardian: badTaskIds.size,
      badOutputsCaughtByHumanAuditSample: badCaughtByAudit,
      auditTasksCreated: brokenAuditTasks.length,
    },
  };
}

export function formatHundredAgentReport(report: HundredAgentScenarioReport): string {
  const cleanPctA = Math.round(((report.cycles - report.unchecked.cyclesWithAtLeastOneError) / report.cycles) * 100);
  return [
    "======================================================================",
    `  ARTURO SCENARIO 052 — ${report.agentsPerCycle} AGENTS AT 99% ACCURACY (${report.cycles} CYCLES = ${report.totalTasks} TASKS)`,
    "======================================================================",
    "",
    "1. UNCHECKED FLEET (100 agents @ 99% accuracy, no oversight)",
    `   - Errors shipped:            ${report.unchecked.totalErrors} / ${report.totalTasks}`,
    `   - Cycles with >= 1 failure:  ${report.unchecked.cyclesWithAtLeastOneError} / ${report.cycles} (clean cycles: ${cleanPctA}%, theory: 36.6%)`,
    `   - Human reviews:             ${report.unchecked.humanReviews}`,
    "",
    "2. NAIVE HUMAN-IN-THE-LOOP (1 human reviews every output)",
    `   - Human reviews per cycle:   ${report.naiveHumanAll.humanReviewsPerCycle} (${report.naiveHumanAll.totalHumanReviews} total -> approval fatigue!)`,
    "",
    "3. ARTURO 3-LAYER GOVERNANCE (Guardian @ 99% + 3/4/20 Breaker + 5% HMAC Audit)",
    `   - Actual bad drafts:         ${report.arturoThreeLayer.totalActualErrors}`,
    `   - Caught by Guardian gate:   ${report.arturoThreeLayer.caughtByGuardian}`,
    `   - Uncaught after Guardian:   ${report.arturoThreeLayer.uncaughtAfterGuardian}`,
    `   - Random audit Human Tasks:  ${report.arturoThreeLayer.auditHumanTasksCreated} (~5% HMAC-sampled)`,
    `   - Human load per cycle:      ~${report.arturoThreeLayer.humanReviewsPerCycle} items (down from 100 -> ~${Math.round(100 - report.arturoThreeLayer.humanReviewsPerCycle)}% less fatigue)`,
    `   - False breaker trips:       ${report.arturoThreeLayer.circuitBreakerTrippedDuringHealthyRun ? "YES" : "0 (healthy fleet ran uninterrupted)"}`,
    "",
    "4. STRESS TEST A — DEGRADED AGENT DRIFT (accuracy drops 99% -> 50%)",
    `   - Tasks run before trip:     ${report.degradedAgentDrift.tasksAttemptedBeforeTrip} of 100`,
    `   - Tasks halted automatically:${report.degradedAgentDrift.tasksHaltedAfterTrip} of 100`,
    `   - Business Function paused:  ${report.degradedAgentDrift.functionPaused ? "YES (auto-paused)" : "NO"}`,
    `   - Escalation Human Task:     ${report.degradedAgentDrift.escalationHumanTaskCreated ? "CREATED" : "MISSING"}`,
    `   - Trip reason:               ${report.degradedAgentDrift.tripReason}`,
    "",
    "5. STRESS TEST B — RUBBER-STAMPING GUARDIAN (passes 100% of bad drafts)",
    `   - Bad drafts passed by AI:   ${report.rubberStampingGuardian.badOutputsPassedByBrokenGuardian}`,
    `   - Audit Human Tasks created: ${report.rubberStampingGuardian.auditTasksCreated}`,
    `   - Bad drafts caught by human:${report.rubberStampingGuardian.badOutputsCaughtByHumanAuditSample} (catches broken watchman!)`,
    "",
  ].join("\n");
}

if (isDirectRun) {
  try {
    const cyclesArg = process.argv.find((arg) => arg.startsWith("--cycles="));
    const cycles = cyclesArg ? Math.max(1, Number.parseInt(cyclesArg.split("=")[1] ?? "10", 10) || 10) : 10;
    const report = runHundredAgentGovernanceScenario({ cycles, agentsPerCycle: 100 });
    console.log(formatHundredAgentReport(report));
  } finally {
    if (tempDataDir) {
      fs.rmSync(tempDataDir, { recursive: true, force: true });
    }
  }
}

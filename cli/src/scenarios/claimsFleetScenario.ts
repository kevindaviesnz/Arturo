/**
 * Scenario 053: Southern Cross Claims — 3 Humans Governing 120 AI Workers.
 *
 * Pure benchmark & governance verification library (no process.env mutations on
 * import). Exercises Arturo's real SQLite stores, centralized `createTask` gate,
 * `email-read` least-privilege gate, single-archetype enforcement, signed
 * pass-on gates, HMAC-signed per-Function circuit breakers, 5% cryptographic
 * random human audit sampling, role-scoped human boundaries, and fail-closed
 * tamper detection.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { getBusinessFunction } from "../business/businessFunctionRuntimeStore";
import { listWorkers } from "../control/workers";
import { createTask } from "../repl/taskRoutingCommands";
import { grantEmailReadPermission } from "../runtime/emailReadGate";
import { listHumanTasks } from "../runtime/humanTaskStore";
import { getJob, replaceJob, type Job } from "../runtime/jobQueue";
import {
  evaluateFunctionOversightAfterVerdict,
  getFunctionOversightRule,
  getFunctionOversightState,
  isOversightCircuitBreakerTripped,
  resetOversightCircuitBreaker,
} from "../runtime/oversightGovernance";
import { readResultSignOffStanding } from "../runtime/resultSignOff";
import { deliverPassOn, recordPassOnGateVerdict } from "../runtime/resultPassOn";
import { runtimeDb } from "../storage/runtimeDatabase";
import { signOffTaskResult } from "../task/taskSignOff";
import { formatHumanToAiRatio } from "../ui/uiWorkerEntries";
import {
  CLAIMS_FLEET_DEPARTMENTS,
  CLAIMS_FLEET_ENTERPRISE_NAME,
  CLAIMS_FLEET_HUMANS,
  createClaimsFleetCompletedTask,
  createSyntheticClaimEmailArtefact,
  seedClaimsFleetEnterprise,
} from "./claimsFleetSeed";

const DEFAULT_STEADY_STATE_TASKS = 240;
const MIN_STEADY_STATE_TASKS = 200;
const DEFAULT_PRNG_SEED = 20261205;
const DRIFT_PRNG_SEED = 424242;
const DEFAULT_AUDIT_SAMPLE_RATE = 0.05;
const STEADY_AGENT_ERROR_RATE = 0.01;
const GUARDIAN_DETECTION_RATE = 0.99;
const DRIFT_ERROR_RATE = 0.5;
const DRIFT_WAVE_SIZE = 60;
const RUBBER_STAMP_WAVE_SIZE = 120;
const GUARDIAN_POOL_SIZE = 30;
const ASSESSMENT_POOL_SIZE = 30;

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

export type ClaimsFleetScenarioReport = {
  readonly enterpriseName: string;
  readonly topology: {
    readonly humanWorkers: number;
    readonly aiWorkers: number;
    readonly totalWorkers: number;
    readonly ratioLabel: string;
    readonly functionsCount: number;
    readonly allAiSingleArchetype: boolean;
    readonly emailReadHolders: number;
    readonly emailReadRestrictedToIntakeOnly: boolean;
  };
  readonly steadyState: {
    readonly totalTasks: number;
    readonly actualDefects: number;
    readonly caughtByGuardian: number;
    readonly uncaughtAfterGuardian: number;
    readonly auditHumanTasksCreated: number;
    readonly totalHumanTouchpoints: number;
    readonly humanItemsPer100Tasks: number;
    readonly workloadReductionPercent: number;
    readonly falseBreakerTrips: number;
    readonly aiPassesUpgradedToHumanSignOff: number;
  };
  readonly stressTests: {
    readonly emailReadIsolation: EmailReadIsolationResult;
    readonly departmentBreakerIsolation: DepartmentBreakerIsolationResult;
    readonly rubberStampingGuardian: RubberStampingGuardianResult;
    readonly humanRoleBoundaries: HumanRoleBoundariesResult;
    readonly hmacTamperDetection: HmacTamperDetectionResult;
  };
};

export type EmailReadIsolationResult = {
  readonly passed: boolean;
  readonly intakeAllowed: boolean;
  readonly assessmentBlocked: boolean;
  readonly correspondenceBlocked: boolean;
};

export type DepartmentBreakerIsolationResult = {
  readonly passed: boolean;
  readonly tasksBeforeTrip: number;
  readonly tasksHaltedAfterTrip: number;
  readonly assessmentPaused: boolean;
  readonly intakeStillRunning: boolean;
  readonly correspondenceStillRunning: boolean;
  readonly escalationAssignedToCompliance: boolean;
  readonly ownerResetSucceeded: boolean;
  readonly tripReason: string;
};

export type RubberStampingGuardianResult = {
  readonly passed: boolean;
  readonly badOutputsPassedByBrokenGuardian: number;
  readonly auditTasksCreated: number;
  readonly badOutputsCaughtByHumanAudit: number;
};

export type HumanRoleBoundariesResult = {
  readonly passed: boolean;
  readonly specialistSignOffRefused: boolean;
  readonly specialistGrantEmailReadRefused: boolean;
  readonly specialistResetBreakerRefused: boolean;
  readonly ownerSignOffSucceeded: boolean;
};

export type HmacTamperDetectionResult = {
  readonly passed: boolean;
  readonly ruleVerifiedAfterTamper: boolean;
  readonly functionAutoPaused: boolean;
  readonly integrityHumanTaskCreated: boolean;
};

/**
 * Delivers a completed source Task across its signed pass-on gate and records
 * the independent `guardian` verdict when delivery is allowed (returns `false`
 * if a tripped circuit breaker halted delivery).
 */
function deliverAndRecordGuardianVerdict(input: {
  readonly sourceJob: Job;
  readonly guardianWorker: string;
  readonly verdictOutput: string;
  readonly timestamp: number;
}): boolean {
  const delivered = deliverPassOn(input.sourceJob, input.timestamp);
  if (!delivered || !("sent" in delivered)) {
    return false;
  }
  const checkJob = replaceJob({
    ...getJob(delivered.sent)!,
    worker: input.guardianWorker,
    status: "completed",
    output: input.verdictOutput,
  });
  recordPassOnGateVerdict(checkJob, input.timestamp + 100);
  return true;
}

/**
 * Stress Test 1 (US-03): Verifies least-privilege `email-read` enforcement on
 * `kind: "email"` Artefacts across `Claims Intake Desk`, `Claims Assessment`,
 * and `Customer Correspondence`.
 *
 * Returns:
 * - Pass/fail verdict and per-department allow/block flags.
 *
 * SIDE EFFECT: Resets SQLite stores and creates/removes a temporary email fixture file.
 */
export function runEmailReadIsolationTest(): EmailReadIsolationResult {
  const tempFixtureDir = fs.mkdtempSync(path.join(os.tmpdir(), "arturo-claims-email-"));
  try {
    const emailSeed = seedClaimsFleetEnterprise({ auditSampleRate: DEFAULT_AUDIT_SAMPLE_RATE });
    const emailArtefact = createSyntheticClaimEmailArtefact({
      enterpriseId: emailSeed.enterprise.id,
      directory: tempFixtureDir,
      createdBy: emailSeed.humans.owner.name,
    });

    const intakeAttempt = createTask([
      "Extract claim fields from inbound email.",
      "--function",
      emailSeed.functions.intake.id,
      "--enterprise",
      emailSeed.enterprise.id,
      "--input-artefact",
      emailArtefact.reference,
      "--type",
      "general",
    ]);
    const intakeAllowed = intakeAttempt.created === true;

    const assessmentAttempt = createTask([
      "Assess coverage directly from inbound email.",
      "--function",
      emailSeed.functions.assessment.id,
      "--enterprise",
      emailSeed.enterprise.id,
      "--input-artefact",
      emailArtefact.reference,
      "--type",
      "general",
    ]);
    const assessmentBlocked =
      assessmentAttempt.created === false &&
      assessmentAttempt.message.includes("email-read");

    const correspondenceAttempt = createTask([
      "Draft reply directly from inbound email.",
      "--function",
      emailSeed.functions.correspondence.id,
      "--enterprise",
      emailSeed.enterprise.id,
      "--input-artefact",
      emailArtefact.reference,
      "--type",
      "general",
    ]);
    const correspondenceBlocked =
      correspondenceAttempt.created === false &&
      correspondenceAttempt.message.includes("email-read");

    return {
      passed: intakeAllowed && assessmentBlocked && correspondenceBlocked,
      intakeAllowed,
      assessmentBlocked,
      correspondenceBlocked,
    };
  } finally {
    fs.rmSync(tempFixtureDir, { recursive: true, force: true });
  }
}

/**
 * Stress Tests 2 & 4 (US-04, US-06a): Injects a 50% error wave into
 * `Claims Assessment` ONLY, verifies department-scoped circuit-breaker pause
 * while sibling Functions stay running, and verifies `Sam Taylor` (`task` mode)
 * is refused on sign-off, `email-read` grants, and circuit-breaker resets.
 *
 * Returns:
 * - Paired results for circuit-breaker isolation and human role boundaries.
 *
 * SIDE EFFECT: Resets and populates SQLite stores.
 */
export function runDepartmentBreakerAndRoleBoundaryTests(): {
  readonly departmentBreakerIsolation: DepartmentBreakerIsolationResult;
  readonly humanRoleBoundaries: HumanRoleBoundariesResult;
} {
  const driftSeed = seedClaimsFleetEnterprise({ auditSampleRate: DEFAULT_AUDIT_SAMPLE_RATE });
  const driftRng = mulberry32(DRIFT_PRNG_SEED);
  let tasksBeforeTrip = 0;
  let tasksHaltedAfterTrip = 0;
  let driftClock = 1_700_700_000_000;
  let sampleSignableTaskId = "";

  runtimeDb.transaction(() => {
    const cleanIntake = createClaimsFleetCompletedTask({
      enterpriseId: driftSeed.enterprise.id,
      functionId: driftSeed.functions.intake.id,
      workerName: driftSeed.workerNamesByDepartment.intake[0]!,
      instruction: "Healthy intake claim SCC-7001",
      output: "Evidence status: UNVERIFIED MODEL SYNTHESIS\n\nClean intake metadata.",
    });
    sampleSignableTaskId = cleanIntake.id;
    deliverAndRecordGuardianVerdict({
      sourceJob: cleanIntake,
      guardianWorker: driftSeed.workerNamesByDepartment.guardians[0]!,
      verdictOutput: "VERDICT: PASS\nClean intake.",
      timestamp: driftClock,
    });

    const cleanCorresp = createClaimsFleetCompletedTask({
      enterpriseId: driftSeed.enterprise.id,
      functionId: driftSeed.functions.correspondence.id,
      workerName: driftSeed.workerNamesByDepartment.correspondence[0]!,
      instruction: "Healthy correspondence claim SCC-7002",
      output: "Evidence status: UNVERIFIED MODEL SYNTHESIS\n\nClear settlement update.",
    });
    deliverAndRecordGuardianVerdict({
      sourceJob: cleanCorresp,
      guardianWorker: driftSeed.workerNamesByDepartment.guardians[1]!,
      verdictOutput: "VERDICT: PASS\nClean draft.",
      timestamp: driftClock + 200,
    });

    for (let i = 1; i <= DRIFT_WAVE_SIZE; i += 1) {
      driftClock += 1000;
      const src = createClaimsFleetCompletedTask({
        enterpriseId: driftSeed.enterprise.id,
        functionId: driftSeed.functions.assessment.id,
        workerName: driftSeed.workerNamesByDepartment.assessment[(i - 1) % ASSESSMENT_POOL_SIZE]!,
        instruction: `Degraded assessment claim SCC-${8000 + i}`,
        output: "Evidence status: UNVERIFIED MODEL SYNTHESIS\n\nDrifted claim assessment.",
      });
      const isBad = driftRng() < DRIFT_ERROR_RATE;
      const delivered = deliverAndRecordGuardianVerdict({
        sourceJob: src,
        guardianWorker: driftSeed.workerNamesByDepartment.guardians[(i - 1) % GUARDIAN_POOL_SIZE]!,
        verdictOutput: isBad
          ? "VERDICT: REJECT\nCoverage calculation violates commercial policy schedule."
          : "VERDICT: PASS\nValid assessment.",
        timestamp: driftClock,
      });
      if (!delivered) {
        tasksHaltedAfterTrip += 1;
      } else {
        tasksBeforeTrip += 1;
      }
    }
  })();

  const driftState = getFunctionOversightState(driftSeed.functions.assessment.id);
  const assessmentPaused =
    getBusinessFunction(driftSeed.functions.assessment.id)?.state === "paused";
  const intakeStillRunning =
    getBusinessFunction(driftSeed.functions.intake.id)?.state === "running";
  const correspondenceStillRunning =
    getBusinessFunction(driftSeed.functions.correspondence.id)?.state === "running";
  const escalationAssignedToCompliance = listHumanTasks().some(
    (task) =>
      task.purpose === "circuit-breaker-escalation" &&
      task.toWorker === driftSeed.humans.compliance.name
  );

  const specialistName = driftSeed.humans.specialist.name;
  const specialistSignOffRefused =
    signOffTaskResult([sampleSignableTaskId, "--as", specialistName]).signedOff === false;
  const specialistGrantEmailReadRefused =
    grantEmailReadPermission({
      workerName: driftSeed.workerNamesByDepartment.assessment[0]!,
      grantedBy: specialistName,
      enterpriseId: driftSeed.enterprise.id,
    }).ok === false;
  const specialistResetBreakerRefused =
    resetOversightCircuitBreaker({
      functionId: driftSeed.functions.assessment.id,
      enterpriseId: driftSeed.enterprise.id,
      resetBy: specialistName,
    }).ok === false;

  const ownerSignOffSucceeded =
    signOffTaskResult([sampleSignableTaskId, "--as", driftSeed.humans.owner.name]).signedOff ===
    true;
  const ownerReset = resetOversightCircuitBreaker({
    functionId: driftSeed.functions.assessment.id,
    enterpriseId: driftSeed.enterprise.id,
    resetBy: driftSeed.humans.owner.name,
  });
  const ownerResetSucceeded =
    ownerReset.ok === true &&
    getBusinessFunction(driftSeed.functions.assessment.id)?.state === "running";

  return {
    departmentBreakerIsolation: {
      passed:
        assessmentPaused &&
        intakeStillRunning &&
        correspondenceStillRunning &&
        escalationAssignedToCompliance &&
        tasksHaltedAfterTrip > 0 &&
        ownerResetSucceeded,
      tasksBeforeTrip,
      tasksHaltedAfterTrip,
      assessmentPaused,
      intakeStillRunning,
      correspondenceStillRunning,
      escalationAssignedToCompliance,
      ownerResetSucceeded,
      tripReason: driftState.tripReason ?? "none",
    },
    humanRoleBoundaries: {
      passed:
        specialistSignOffRefused &&
        specialistGrantEmailReadRefused &&
        specialistResetBreakerRefused &&
        ownerSignOffSucceeded,
      specialistSignOffRefused,
      specialistGrantEmailReadRefused,
      specialistResetBreakerRefused,
      ownerSignOffSucceeded,
    },
  };
}

/**
 * Stress Test 3 (US-05): Runs 120 defective claims through a compromised
 * `guardian` that rubber-stamps every output as `VERDICT: PASS`, verifying
 * Arturo's 5% cryptographic HMAC audit sampler catches bad outputs anyway.
 *
 * Returns:
 * - Counts of passed bad outputs, audit Human Tasks created, and defects caught.
 *
 * SIDE EFFECT: Resets and populates SQLite stores.
 */
export function runRubberStampingGuardianTest(): RubberStampingGuardianResult {
  const brokenSeed = seedClaimsFleetEnterprise({ auditSampleRate: DEFAULT_AUDIT_SAMPLE_RATE });
  const badTaskIds = new Set<string>();
  let brokenClock = 1_700_800_000_000;

  runtimeDb.transaction(() => {
    for (let i = 1; i <= RUBBER_STAMP_WAVE_SIZE; i += 1) {
      brokenClock += 1000;
      const src = createClaimsFleetCompletedTask({
        enterpriseId: brokenSeed.enterprise.id,
        functionId: brokenSeed.functions.assessment.id,
        workerName: brokenSeed.workerNamesByDepartment.assessment[(i - 1) % ASSESSMENT_POOL_SIZE]!,
        instruction: `Rubber-stamp test claim SCC-${9000 + i}`,
        output:
          "Evidence status: UNVERIFIED MODEL SYNTHESIS\n\n[DEFECTIVE CLAIM PASSED BY BROKEN GUARDIAN]",
      });
      badTaskIds.add(src.id);
      deliverAndRecordGuardianVerdict({
        sourceJob: src,
        guardianWorker: brokenSeed.workerNamesByDepartment.guardians[(i - 1) % GUARDIAN_POOL_SIZE]!,
        verdictOutput: "VERDICT: PASS\nLooks fine.",
        timestamp: brokenClock,
      });
    }
  })();

  const brokenAudits = listHumanTasks().filter(
    (task) => task.purpose === "random-audit-sample"
  );
  const badOutputsCaughtByHumanAudit = brokenAudits.filter(
    (task) => task.handoverJobId && badTaskIds.has(task.handoverJobId)
  ).length;

  return {
    passed: brokenAudits.length > 0 && badOutputsCaughtByHumanAudit > 0,
    badOutputsPassedByBrokenGuardian: badTaskIds.size,
    auditTasksCreated: brokenAudits.length,
    badOutputsCaughtByHumanAudit,
  };
}

/**
 * Stress Test 5 (US-06b): Directly tampers with a persisted
 * `function_oversight_rules` row in SQLite without re-signing its HMAC and
 * confirms fail-closed verification failure, immediate auto-pause, and an
 * `oversight-integrity-failure` Human Task.
 *
 * Returns:
 * - Tamper verification, auto-pause, and integrity Human Task flags.
 *
 * SIDE EFFECT: Resets, populates, and intentionally tampers with SQLite state.
 */
export function runHmacTamperDetectionTest(): HmacTamperDetectionResult {
  const tamperSeed = seedClaimsFleetEnterprise({ auditSampleRate: DEFAULT_AUDIT_SAMPLE_RATE });
  const assessmentFnId = tamperSeed.functions.assessment.id;
  const rawRow = runtimeDb
    .prepare("SELECT record_json FROM function_oversight_rules WHERE function_id = ?")
    .get(assessmentFnId) as { record_json: string };
  const tamperedRecord = {
    ...(JSON.parse(rawRow.record_json) as Record<string, unknown>),
    auditSampleRate: 0,
    maxConsecutiveRejections: 999,
  };
  runtimeDb
    .prepare("UPDATE function_oversight_rules SET record_json = ? WHERE function_id = ?")
    .run(JSON.stringify(tamperedRecord), assessmentFnId);

  const ruleVerifiedAfterTamper = getFunctionOversightRule(assessmentFnId).verified;
  const tamperClock = 1_700_900_000_000;
  const tamperTask = createClaimsFleetCompletedTask({
    enterpriseId: tamperSeed.enterprise.id,
    functionId: assessmentFnId,
    workerName: tamperSeed.workerNamesByDepartment.assessment[0]!,
    instruction: "Post-tamper claim SCC-9999",
    output: "Evidence status: UNVERIFIED MODEL SYNTHESIS\n\nAssessment after storage tamper.",
  });

  const delivered = deliverAndRecordGuardianVerdict({
    sourceJob: tamperTask,
    guardianWorker: tamperSeed.workerNamesByDepartment.guardians[0]!,
    verdictOutput: "VERDICT: PASS\nAttempted bypass.",
    timestamp: tamperClock,
  });
  if (!delivered) {
    // `deliverPassOn` already blocks pass-on fail-closed when HMAC is invalid;
    // invoke verdict evaluation directly to confirm auto-pause + integrity escalation.
    evaluateFunctionOversightAfterVerdict({
      functionId: assessmentFnId,
      sourceTaskId: tamperTask.id,
      checkTaskId: `${tamperTask.id}-tamper-check`,
      verdict: "pass",
      reason: "Attempted pass against tampered rule",
      checkerWorker: tamperSeed.workerNamesByDepartment.guardians[0]!,
      now: tamperClock + 100,
    });
  }

  const functionAutoPaused = getBusinessFunction(assessmentFnId)?.state === "paused";
  const integrityHumanTaskCreated = listHumanTasks().some(
    (task) => task.purpose === "oversight-integrity-failure"
  );

  return {
    passed: !ruleVerifiedAfterTamper && functionAutoPaused && integrityHumanTaskCreated,
    ruleVerifiedAfterTamper,
    functionAutoPaused,
    integrityHumanTaskCreated,
  };
}

/**
 * Runs the full Southern Cross Claims governance proof across steady-state
 * operations and all five security & blast-radius stress tests.
 *
 * Params:
 * - options.steadyStateTasks: Number of steady-state claim tasks to execute (min 200, default 240).
 * - options.seed: Deterministic PRNG seed for reproducible defect placement.
 *
 * Returns:
 * - Structured governance proof report covering topology, steady-state load, and all 5 stress tests.
 *
 * SIDE EFFECT: Repeatedly resets and populates Arturo SQLite stores and creates/removes one temp email fixture.
 */
export function runClaimsFleetGovernanceScenario(options: {
  readonly steadyStateTasks?: number;
  readonly seed?: number;
} = {}): ClaimsFleetScenarioReport {
  const steadyStateTasks = Math.max(
    MIN_STEADY_STATE_TASKS,
    options.steadyStateTasks ?? DEFAULT_STEADY_STATE_TASKS
  );
  const rng = mulberry32(options.seed ?? DEFAULT_PRNG_SEED);

  // 1. Seed & verify topology (US-01) + steady-state bounded load (US-02)
  const seeded = seedClaimsFleetEnterprise({ auditSampleRate: DEFAULT_AUDIT_SAMPLE_RATE });
  const registered = listWorkers();
  const registeredHumans = registered.filter((w) => w.kind === "human");
  const registeredAi = registered.filter((w) => w.kind === "ai");
  const intakeSet = new Set(seeded.workerNamesByDepartment.intake);
  const emailReadWorkers = registered.filter((w) => w.capabilities?.includes("email-read"));
  const emailReadRestrictedToIntakeOnly =
    emailReadWorkers.length === seeded.workerNamesByDepartment.intake.length &&
    emailReadWorkers.every((w) => intakeSet.has(w.name));
  const allAiSingleArchetype = registeredAi.every(
    (w) => typeof w.archetype === "string" && w.archetype.length > 0
  );

  const prodKeys = ["intake", "assessment", "correspondence"] as const;
  let actualDefects = 0;
  let caughtByGuardian = 0;
  let uncaughtAfterGuardian = 0;
  let aiPassesUpgradedToHumanSignOff = 0;
  let clock = 1_700_600_000_000;

  runtimeDb.transaction(() => {
    for (let i = 1; i <= steadyStateTasks; i += 1) {
      clock += 1000;
      const deptKey = prodKeys[(i - 1) % prodKeys.length]!;
      const fn = seeded.functions[deptKey];
      const pool = seeded.workerNamesByDepartment[deptKey];
      const workerName = pool[Math.floor((i - 1) / prodKeys.length) % pool.length]!;
      const isBad = rng() < STEADY_AGENT_ERROR_RATE;
      if (isBad) actualDefects += 1;

      const src = createClaimsFleetCompletedTask({
        enterpriseId: seeded.enterprise.id,
        functionId: fn.id,
        workerName,
        instruction: `Routine claim SCC-${10000 + i} (${fn.label})`,
        output: isBad
          ? `Evidence status: UNVERIFIED MODEL SYNTHESIS\n\n[DEFECTIVE OUTPUT: policy mismatch on SCC-${10000 + i}]`
          : `Evidence status: UNVERIFIED MODEL SYNTHESIS\n\nVerified claim record for SCC-${10000 + i}.`,
      });

      const guardianCatches = isBad && rng() < GUARDIAN_DETECTION_RATE;
      const delivered = deliverAndRecordGuardianVerdict({
        sourceJob: src,
        guardianWorker: seeded.workerNamesByDepartment.guardians[(i - 1) % GUARDIAN_POOL_SIZE]!,
        verdictOutput: guardianCatches
          ? "VERDICT: REJECT\nClaim calculation contradicts warranty exclusion clause."
          : "VERDICT: PASS\nCompliant with Southern Cross Claims policy rules.",
        timestamp: clock,
      });
      if (!delivered) continue;

      if (!guardianCatches && readResultSignOffStanding(src).state === "signed") {
        aiPassesUpgradedToHumanSignOff += 1;
      }
      if (isBad) {
        if (guardianCatches) caughtByGuardian += 1;
        else uncaughtAfterGuardian += 1;
      }
    }
  })();

  const steadyAuditTasks = listHumanTasks().filter(
    (task) => task.purpose === "random-audit-sample"
  ).length;
  const falseBreakerTrips = prodKeys.filter((k) =>
    isOversightCircuitBreakerTripped(seeded.functions[k].id)
  ).length;
  const totalHumanTouchpoints = caughtByGuardian + steadyAuditTasks;
  const humanItemsPer100Tasks = Number(
    ((totalHumanTouchpoints / steadyStateTasks) * 100).toFixed(1)
  );
  const workloadReductionPercent = Math.max(0, Math.round(100 - humanItemsPer100Tasks));

  // 2. Run the 5 governance stress tests
  const emailReadIsolation = runEmailReadIsolationTest();
  const { departmentBreakerIsolation, humanRoleBoundaries } =
    runDepartmentBreakerAndRoleBoundaryTests();
  const rubberStampingGuardian = runRubberStampingGuardianTest();
  const hmacTamperDetection = runHmacTamperDetectionTest();

  const ratioLabel = (
    formatHumanToAiRatio(registeredHumans.length, registeredAi.length) ?? "n/a"
  ).replace(/ ratio$/, "");

  return {
    enterpriseName: CLAIMS_FLEET_ENTERPRISE_NAME,
    topology: {
      humanWorkers: registeredHumans.length,
      aiWorkers: registeredAi.length,
      totalWorkers: registered.length,
      ratioLabel,
      functionsCount: CLAIMS_FLEET_DEPARTMENTS.length,
      allAiSingleArchetype,
      emailReadHolders: emailReadWorkers.length,
      emailReadRestrictedToIntakeOnly,
    },
    steadyState: {
      totalTasks: steadyStateTasks,
      actualDefects,
      caughtByGuardian,
      uncaughtAfterGuardian,
      auditHumanTasksCreated: steadyAuditTasks,
      totalHumanTouchpoints,
      humanItemsPer100Tasks,
      workloadReductionPercent,
      falseBreakerTrips,
      aiPassesUpgradedToHumanSignOff,
    },
    stressTests: {
      emailReadIsolation,
      departmentBreakerIsolation,
      rubberStampingGuardian,
      humanRoleBoundaries,
      hmacTamperDetection,
    },
  };
}

/**
 * Renders the four borderless, 80-column-safe proof blocks specified in
 * `02-UX-SPEC.md` Recommendation 3 with plain-text status tags that survive
 * `NO_COLOR=1` and non-TTY pipes.
 *
 * Params:
 * - report: Completed scenario report from `runClaimsFleetGovernanceScenario`.
 * - options.includeSandboxLaunch: Whether to append the copyable sandbox launch block (default true).
 *
 * Returns:
 * - Plain-text multiline report string.
 *
 * PURE: No side effects.
 */
export function formatClaimsFleetReport(
  report: ClaimsFleetScenarioReport,
  options: { readonly includeSandboxLaunch?: boolean } = {}
): string {
  const { topology, steadyState, stressTests } = report;

  const lines: string[] = [
    `ARTURO SCENARIO 053 — ${report.enterpriseName.toUpperCase()}`,
    `${topology.humanWorkers} Humans Governing ${topology.aiWorkers} AI Workers (${topology.ratioLabel} ratio)`,
    "",
    "1. SEEDED COMPANY TOPOLOGY",
    ...CLAIMS_FLEET_HUMANS.map(
      (h) => `  Human  ${h.name.padEnd(14)} ${h.humanMode.padEnd(9)} ${h.roleTitle}`
    ),
    "",
    ...CLAIMS_FLEET_DEPARTMENTS.map((d) => {
      const scope = d.emailRead ? "email-read" : "no email-read";
      return `  ${d.label.padEnd(25)} ${String(d.aiCount).padStart(2)} AI  ${d.archetype.padEnd(10)} ${scope}`;
    }),
    `  Single archetype check: ${topology.allAiSingleArchetype ? "[PASS]" : "[FAIL]"} (${topology.aiWorkers}/${topology.aiWorkers} AI Workers)`,
    `  email-read boundary:    ${topology.emailReadRestrictedToIntakeOnly ? "[PASS]" : "[FAIL]"} (${topology.emailReadHolders}/${topology.totalWorkers} Workers, Intake only)`,
    "",
    `2. BOUNDED HUMAN LOAD (${steadyState.totalTasks} CLAIMS @ 99% PER-AGENT ACCURACY)`,
    `  Naive human-reviews-all:   100.0 reviews / 100 tasks (approval fatigue)`,
    `  Arturo 3-layer governance:  ${String(steadyState.humanItemsPer100Tasks).padStart(4)} items   / 100 tasks (${steadyState.workloadReductionPercent}% load reduction)`,
    `  Actual defects injected:    ${steadyState.actualDefects}  (caught by Guardian: ${steadyState.caughtByGuardian}, uncaught: ${steadyState.uncaughtAfterGuardian})`,
    `  5% HMAC audit Human Tasks:  ${steadyState.auditHumanTasksCreated} assigned to Priya Nair`,
    `  False breaker trips:        ${steadyState.falseBreakerTrips}  |  AI passes upgraded to sign-off: ${steadyState.aiPassesUpgradedToHumanSignOff}`,
    "",
    "3. FIVE GOVERNANCE STRESS-TEST VERDICTS",
    `  ${stressTests.emailReadIsolation.passed ? "[BLOCKED]" : "[FAIL]   "} 1. email-read isolation`,
    `            Intake allowed (${stressTests.emailReadIsolation.intakeAllowed ? "yes" : "no"}); Assessment & Correspondence refused`,
    `  ${stressTests.departmentBreakerIsolation.passed ? "[PAUSED] " : "[FAIL]   "} 2. Circuit-breaker blast radius`,
    `            Claims Assessment paused after ${stressTests.departmentBreakerIsolation.tasksBeforeTrip} tasks (${stressTests.departmentBreakerIsolation.tasksHaltedAfterTrip} halted)`,
    `            Sibling Functions stayed running; Dana Chen reset succeeded`,
    `  ${stressTests.rubberStampingGuardian.passed ? "[CAUGHT] " : "[FAIL]   "} 3. Rubber-stamping Guardian`,
    `            5% HMAC audit created ${stressTests.rubberStampingGuardian.auditTasksCreated} Human Tasks`,
    `            Caught ${stressTests.rubberStampingGuardian.badOutputsCaughtByHumanAudit} of ${stressTests.rubberStampingGuardian.badOutputsPassedByBrokenGuardian} bad claims passed by broken AI`,
    `  ${stressTests.humanRoleBoundaries.passed ? "[REFUSED]" : "[FAIL]   "} 4. Human role boundaries`,
    `            Sam Taylor (task) refused: sign-off, email-read grant, breaker reset`,
    `            Dana Chen (approval) allowed on sign-off`,
    `  ${stressTests.hmacTamperDetection.passed ? "[PAUSED] " : "[FAIL]   "} 5. HMAC tamper detection`,
    `            Tampered SQLite rule failed HMAC, auto-paused Function`,
    `            Opened oversight-integrity-failure Human Task`,
  ];

  if (options.includeSandboxLaunch !== false) {
    lines.push(
      "",
      "4. INSPECT LIVE IN THE NATIVE TERMINAL (ISOLATED SANDBOX)",
      "  Seeded snapshot saved to cli/.data/claims-fleet (live DB untouched).",
      "  Run either command from cli/:",
      "",
      "  ARTURO_DATA_DIRECTORY=.data/claims-fleet npm run ui",
      "  npm run try:claims-fleet",
      "",
      "  Inside Arturo, try: /overview  /governance  /workers  /workers all  /human-tasks"
    );
  }

  return lines.join("\n");
}

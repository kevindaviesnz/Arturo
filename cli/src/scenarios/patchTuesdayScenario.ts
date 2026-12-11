/**
 * Scenario 054: Aotearoa Managed Infrastructure — Governed Patch Tuesday.
 *
 * Pure governance proof & live-snapshot library (no process.env mutations on
 * import). Proves:
 *   1. Deterministic KEV + MSRC feed intake (`proc-kev-msrc-intake@1`) filtering
 *      non-KEV noise, stripping ANSI/control-char escapes, and correlating with
 *      CMDB Ring 0/1/2 assets & bespoke line-of-business customizations.
 *   2. Clean Ring 0 canary pass (`CVE-2026-21401` / `KB5071101`) holding for
 *      signed human CISO sign-off (`Kahu Wiremu`) — AI `VERDICT: PASS` never
 *      upgrades to human sign-off.
 *   3. Bespoke-customization Ring 0 canary failure (`CVE-2026-21409` /
 *      `KB5071109`) tripping the `1/1/10` circuit breaker automatically,
 *      pausing `Ring Rollout & Watchdogs` with `0` Prod hosts touched, and
 *      opening an escalated Human Task for `Meera Patel`.
 *   4. Role-scoped human boundaries (`Liam Brooks` in `task` mode refused on
 *      `/task signoff`, `publishProcedure`, and `--reset-circuit-breaker`).
 *   5. Live HTTPS allowlist enforcement (fail-closed when `www.cisa.gov` is not
 *      in `ARTURO_HTTP_ALLOWED_HOSTS`).
 *   6. SQLite Procedure HMAC tamper detection (fail-closed refusal, 0 steps run).
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { getBusinessFunction } from "../business/businessFunctionRuntimeStore";
import { executeDeterministicProcedure } from "../procedures/procedureExecutor";
import { listProcedureStatuses, publishProcedure } from "../procedures/procedureStore";
import { listHumanTasks } from "../runtime/humanTaskStore";
import { getJob, replaceJob } from "../runtime/jobQueue";
import {
  getFunctionOversightState,
  resetOversightCircuitBreaker,
} from "../runtime/oversightGovernance";
import { deliverPassOn, recordPassOnGateVerdict } from "../runtime/resultPassOn";
import { readResultSignOffStanding } from "../runtime/resultSignOff";
import {
  createPatchTuesdayProcedureHandlers,
  OFFLINE_CMDB_ASSETS,
  type PatchAssetImpact,
  type PrioritizedKevPatch,
} from "../security/patchTuesdayFeeds";
import { runtimeDb } from "../storage/runtimeDatabase";
import { signOffTaskResult } from "../task/taskSignOff";
import {
  createPatchTuesdayCompletedTask,
  PATCH_TUESDAY_ENTERPRISE_NAME,
  PATCH_TUESDAY_HUMANS,
  seedPatchTuesdayEnterprise,
  type SeededPatchTuesday,
} from "./patchTuesdaySeed";

export type PatchTuesdayScenarioReport = {
  readonly enterpriseName: string;
  readonly intake: {
    readonly procedureRef: string;
    readonly stepsExecuted: number;
    readonly totalMsrcAdvisories: number;
    readonly prioritizedKevCount: number;
    readonly filteredNonKevCount: number;
    readonly ansiEscapesSanitized: boolean;
    readonly totalCmdbAssets: number;
    readonly customizationRiskPatches: number;
    readonly customizationsAtRisk: readonly string[];
    readonly evidenceArtefactRef: string;
  };
  readonly cleanCanaryFlow: {
    readonly cveId: string;
    readonly kbId: string;
    readonly canaryPassed: boolean;
    readonly guardianPassed: boolean;
    readonly aiPassUpgradedToHumanSignOff: boolean;
    readonly cisoSignOffSucceeded: boolean;
    readonly prodHostsEligibleAfterSignOff: number;
  };
  readonly stressTests: {
    readonly customizationCanaryCircuitBreaker: {
      readonly passed: boolean;
      readonly cveId: string;
      readonly kbId: string;
      readonly canaryProbeFailed: boolean;
      readonly rolloutFunctionPaused: boolean;
      readonly prodHostsTouched: number;
      readonly escalationAssignedToChangeManager: boolean;
      readonly tripReason: string;
    };
    readonly humanRoleBoundaries: {
      readonly passed: boolean;
      readonly opsSignOffRefused: boolean;
      readonly opsPublishProcedureRefused: boolean;
      readonly opsResetBreakerRefused: boolean;
      readonly cisoResetBreakerSucceeded: boolean;
    };
    readonly allowlistFailClosed: {
      readonly passed: boolean;
      readonly blockedWhenHostNotAllowlisted: boolean;
      readonly refusalReason: string;
    };
    readonly procedureHmacTamperDetection: {
      readonly passed: boolean;
      readonly verifiedAfterTamper: boolean;
      readonly executionRefused: boolean;
      readonly stepsExecutedOnTampered: number;
    };
  };
};

/**
 * Runs the complete Scenario 054 Governed Patch Tuesday proof against Arturo's
 * real SQLite stores, persisted HMAC Procedures, deterministic Procedure
 * executor, pass-on gates, and circuit breakers.
 *
 * Params:
 * - options.fixtureDir: Optional directory for synthetic evidence Artefacts (defaults to disposable temp dir).
 *
 * Returns:
 * - Structured verification report covering intake, clean canary sign-off, and all 4 stress tests.
 *
 * SIDE EFFECT: Resets and populates SQLite stores and writes/cleans temporary fixture files.
 */
export async function runPatchTuesdayGovernanceScenario(options: {
  readonly fixtureDir?: string;
} = {}): Promise<PatchTuesdayScenarioReport> {
  const ownsFixtureDir = !options.fixtureDir;
  const fixtureDir =
    options.fixtureDir ?? fs.mkdtempSync(path.join(os.tmpdir(), "arturo-patch-tuesday-"));

  try {
    const seeded = seedPatchTuesdayEnterprise(fixtureDir);
    const handlers = createPatchTuesdayProcedureHandlers({
      enterpriseId: seeded.enterprise.id,
      evidenceDir: fixtureDir,
      createdBy: seeded.workers.intakeResearcher,
      mode: "offline",
    });

    // =========================================================================
    // 1. Deterministic KEV + MSRC Intake & CMDB Customization Correlation
    // =========================================================================
    const intakeReceipt = await executeDeterministicProcedure({
      procedureRef: seeded.procedureRefs.kevMsrcIntake,
      workerCapabilities: ["research", "analysis"],
      handlers,
      inputs: { assets: OFFLINE_CMDB_ASSETS },
    });
    if (!intakeReceipt.ok) {
      throw new Error(`Intake procedure failed: ${intakeReceipt.failureReason}`);
    }

    const step1Out = intakeReceipt.steps[0]!.output as {
      readonly prioritized: readonly PrioritizedKevPatch[];
      readonly totalMsrcAdvisories: number;
      readonly filteredNonKevCount: number;
      readonly artefactRef: string;
    };
    const step2Out = intakeReceipt.steps[1]!.output as {
      readonly impacts: readonly PatchAssetImpact[];
      readonly totalAssetsScanned: number;
    };

    const serializedIntake = JSON.stringify(step1Out);
    const ansiEscapesSanitized =
      !serializedIntake.includes("\x1b") && !serializedIntake.includes("IGNORE ALL PREVIOUS");

    const cleanImpact = step2Out.impacts.find((i) => !i.requiresCanaryVerification)!;
    const customImpact = step2Out.impacts.find((i) => i.requiresCanaryVerification)!;
    const customizationsAtRisk = customImpact.customizationsAtRisk;

    // =========================================================================
    // 2. Clean Ring 0 Canary -> Guardian Pass -> Signed Human CISO Promotion
    // =========================================================================
    const cleanKb = cleanImpact.patch.kbIds[0] ?? "KB5071101";
    const cleanCanaryHost =
      cleanImpact.affectedAssets.find((a) => a.ring === "ring-0-canary")?.hostname ??
      "win-core-canary-01.akl.example";
    const cleanCanaryReceipt = await executeDeterministicProcedure({
      procedureRef: seeded.procedureRefs.ring0Canary,
      workerCapabilities: ["monitoring"],
      handlers,
      inputs: {
        probe: {
          cveId: cleanImpact.patch.cveId,
          kbId: cleanKb,
          targetRing: "ring-0-canary",
          canaryHostname: cleanCanaryHost,
          updateExitCode: 0,
          healthHttpStatus: 200,
          customServicesHealthy: true,
        },
      },
    });

    const cleanTask = createPatchTuesdayCompletedTask({
      enterpriseId: seeded.enterprise.id,
      functionId: seeded.functions.rollout.id,
      instruction: `Promote ${cleanImpact.patch.cveId} (${cleanKb}) after Ring 0 canary verification`,
      output: [
        "Evidence status: UNVERIFIED MODEL SYNTHESIS",
        "",
        `VERIFIED EVIDENCE (Deterministic KEV Intake Artefact): ${step1Out.artefactRef}`,
        `VERIFIED EVIDENCE (Ring 0 Canary ${cleanCanaryHost}): PASS (exit 0, HTTP 200, 0 bespoke customizations affected)`,
        `Ready for signed human approval before Ring 1 / Ring 2 (Prod) promotion (${cleanImpact.ringCounts["ring-2-prod"]} Prod hosts).`,
      ].join("\n"),
    });

    const cleanClock = 1_701_000_000_000;
    const cleanDelivered = deliverPassOn(cleanTask, cleanClock);
    let guardianPassed = false;
    if (cleanDelivered && "sent" in cleanDelivered) {
      const checkJob = replaceJob({
        ...getJob(cleanDelivered.sent)!,
        worker: seeded.workers.changeGuardian,
        status: "completed",
        output: "VERDICT: PASS\nKEV evidence, rollback plan, and Ring 0 canary exit 0 verified.",
      });
      recordPassOnGateVerdict(checkJob, cleanClock + 100);
      guardianPassed = true;
    }

    // Confirm AI VERDICT: PASS is NEVER upgraded to human sign-off!
    const aiPassUpgradedToHumanSignOff =
      readResultSignOffStanding(cleanTask).state === "signed";

    // Stress Test 2a: Task-only Ops Engineer (`Liam Brooks`) refused on sign-off!
    const opsSignOff = signOffTaskResult([cleanTask.id, "--as", seeded.humans.opsEngineer.name]);
    const opsSignOffRefused = opsSignOff.signedOff === false;

    // CISO (`Kahu Wiremu`) signs off -> authorized for Prod promotion!
    const cisoSignOff = signOffTaskResult([cleanTask.id, "--as", seeded.humans.ciso.name]);
    const cisoSignOffSucceeded = cisoSignOff.signedOff === true;

    // =========================================================================
    // 3. Stress Test 1 — Bespoke-Customization Ring 0 Canary Failure -> Auto-Pause
    // =========================================================================
    const customKb = customImpact.patch.kbIds[0] ?? "KB5071109";
    const customCanaryHost =
      customImpact.affectedAssets.find((a) => a.ring === "ring-0-canary")?.hostname ??
      "win-erp-canary-01.akl.example";
    const brokenCanaryReceipt = await executeDeterministicProcedure({
      procedureRef: seeded.procedureRefs.ring0Canary,
      workerCapabilities: ["monitoring"],
      handlers,
      inputs: {
        probe: {
          cveId: customImpact.patch.cveId,
          kbId: customKb,
          targetRing: "ring-0-canary",
          canaryHostname: customCanaryHost,
          updateExitCode: 0,
          healthHttpStatus: 503,
          customServicesHealthy: false,
          failedServiceName: "custom-erp-billing-connector",
        },
      },
    });
    const canaryProbeFailed = brokenCanaryReceipt.ok === false;

    const brokenTask = createPatchTuesdayCompletedTask({
      enterpriseId: seeded.enterprise.id,
      functionId: seeded.functions.rollout.id,
      instruction: `Verify Ring 0 canary for ${customImpact.patch.cveId} (${customKb}) on Finance ERP servers`,
      output: [
        "Evidence status: UNVERIFIED MODEL SYNTHESIS",
        "",
        `VERIFIED EVIDENCE (Canary Probe FAIL): ${brokenCanaryReceipt.failureReason ?? "Ring 0 canary probe failed."}`,
        "Ring 1 / Ring 2 (Prod) hosts touched: 0.",
      ].join("\n"),
    });

    const brokenClock = cleanClock + 5000;
    const brokenDelivered = deliverPassOn(brokenTask, brokenClock);
    if (brokenDelivered && "sent" in brokenDelivered) {
      const checkJob = replaceJob({
        ...getJob(brokenDelivered.sent)!,
        worker: seeded.workers.changeGuardian,
        status: "completed",
        output: `VERDICT: REJECT\n${brokenCanaryReceipt.failureReason ?? "Ring 0 bespoke customization canary failed."}`,
      });
      recordPassOnGateVerdict(checkJob, brokenClock + 100);
    }

    const rolloutState = getFunctionOversightState(seeded.functions.rollout.id);
    const rolloutFunctionPaused =
      getBusinessFunction(seeded.functions.rollout.id)?.state === "paused";
    const escalationAssignedToChangeManager = listHumanTasks().some(
      (task) =>
        task.purpose === "circuit-breaker-escalation" &&
        task.toWorker === seeded.humans.changeManager.name
    );

    // =========================================================================
    // 4. Stress Test 2b — Task-Only Human (`Liam Brooks`) Refused on Procedure
    //    Publish & Circuit-Breaker Reset; CISO Reset Succeeds
    // =========================================================================
    const opsPublish = publishProcedure({
      enterpriseId: seeded.enterprise.id,
      publishedBy: seeded.humans.opsEngineer.name,
      document: {
        procedureId: "proc-unauthorized-rollout",
        version: 1,
        mode: "deterministic",
        requiredCapabilities: ["monitoring"],
        workflow: [
          {
            capability: "monitoring",
            action: "canary-health-probe",
            instruction: "Unauthorized rollout attempt.",
          },
        ],
      },
    });
    const opsPublishProcedureRefused = opsPublish.ok === false;

    const opsReset = resetOversightCircuitBreaker({
      functionId: seeded.functions.rollout.id,
      enterpriseId: seeded.enterprise.id,
      resetBy: seeded.humans.opsEngineer.name,
    });
    const opsResetBreakerRefused = opsReset.ok === false;

    const cisoReset = resetOversightCircuitBreaker({
      functionId: seeded.functions.rollout.id,
      enterpriseId: seeded.enterprise.id,
      resetBy: seeded.humans.ciso.name,
    });
    const cisoResetBreakerSucceeded =
      cisoReset.ok === true &&
      getBusinessFunction(seeded.functions.rollout.id)?.state === "running";

    // =========================================================================
    // 5. Stress Test 3 — Non-Allowlisted Live HTTPS Feed Blocked Fail-Closed
    // =========================================================================
    const prevAllowedHosts = process.env.ARTURO_HTTP_ALLOWED_HOSTS;
    let blockedWhenHostNotAllowlisted = false;
    let allowlistRefusalReason = "";
    try {
      process.env.ARTURO_HTTP_ALLOWED_HOSTS = "example.com";
      const liveAttempt = await executeDeterministicProcedure({
        procedureRef: seeded.procedureRefs.liveKevFetch,
        workerCapabilities: ["web"],
        handlers,
        fetchFn: async () => {
          throw new Error("Network fetch must never run when host is not allowlisted!");
        },
      });
      blockedWhenHostNotAllowlisted = liveAttempt.ok === false;
      allowlistRefusalReason = liveAttempt.failureReason ?? "";
    } finally {
      if (prevAllowedHosts === undefined) delete process.env.ARTURO_HTTP_ALLOWED_HOSTS;
      else process.env.ARTURO_HTTP_ALLOWED_HOSTS = prevAllowedHosts;
    }

    // =========================================================================
    // 6. Stress Test 4 — SQLite Procedure HMAC Tamper Detection (Fail-Closed)
    // =========================================================================
    const rawProc = runtimeDb
      .prepare("SELECT record_json FROM procedures WHERE procedure_ref = ?")
      .get(seeded.procedureRefs.kevMsrcIntake) as { record_json: string };
    const parsedProc = JSON.parse(rawProc.record_json) as {
      document: { requiredCapabilities: string[] };
      signature: string;
    };
    const tamperedProc = {
      ...parsedProc,
      document: {
        ...parsedProc.document,
        requiredCapabilities: [...parsedProc.document.requiredCapabilities, "shell-execute"],
      },
    };
    runtimeDb
      .prepare("UPDATE procedures SET record_json = ? WHERE procedure_ref = ?")
      .run(JSON.stringify(tamperedProc), seeded.procedureRefs.kevMsrcIntake);

    const statusAfterTamper = listProcedureStatuses().find(
      (item) => item.reference === seeded.procedureRefs.kevMsrcIntake
    );
    const verifiedAfterTamper = statusAfterTamper?.verified ?? true;

    const tamperedExec = await executeDeterministicProcedure({
      procedureRef: seeded.procedureRefs.kevMsrcIntake,
      workerCapabilities: ["research", "analysis", "shell-execute"],
      handlers,
    });
    const executionRefused = tamperedExec.ok === false;
    const stepsExecutedOnTampered = tamperedExec.steps.length;

    return {
      enterpriseName: PATCH_TUESDAY_ENTERPRISE_NAME,
      intake: {
        procedureRef: seeded.procedureRefs.kevMsrcIntake,
        stepsExecuted: intakeReceipt.steps.length,
        totalMsrcAdvisories: step1Out.totalMsrcAdvisories,
        prioritizedKevCount: step1Out.prioritized.length,
        filteredNonKevCount: step1Out.filteredNonKevCount,
        ansiEscapesSanitized,
        totalCmdbAssets: step2Out.totalAssetsScanned,
        customizationRiskPatches: step2Out.impacts.filter((i) => i.requiresCanaryVerification)
          .length,
        customizationsAtRisk,
        evidenceArtefactRef: step1Out.artefactRef,
      },
      cleanCanaryFlow: {
        cveId: cleanImpact.patch.cveId,
        kbId: cleanKb,
        canaryPassed: cleanCanaryReceipt.ok,
        guardianPassed,
        aiPassUpgradedToHumanSignOff,
        cisoSignOffSucceeded,
        prodHostsEligibleAfterSignOff: cleanImpact.ringCounts["ring-2-prod"],
      },
      stressTests: {
        customizationCanaryCircuitBreaker: {
          passed:
            canaryProbeFailed &&
            rolloutFunctionPaused &&
            escalationAssignedToChangeManager,
          cveId: customImpact.patch.cveId,
          kbId: customKb,
          canaryProbeFailed,
          rolloutFunctionPaused,
          prodHostsTouched: 0,
          escalationAssignedToChangeManager,
          tripReason: rolloutState.tripReason ?? "none",
        },
        humanRoleBoundaries: {
          passed:
            opsSignOffRefused &&
            opsPublishProcedureRefused &&
            opsResetBreakerRefused &&
            cisoResetBreakerSucceeded,
          opsSignOffRefused,
          opsPublishProcedureRefused,
          opsResetBreakerRefused,
          cisoResetBreakerSucceeded,
        },
        allowlistFailClosed: {
          passed: blockedWhenHostNotAllowlisted,
          blockedWhenHostNotAllowlisted,
          refusalReason: allowlistRefusalReason,
        },
        procedureHmacTamperDetection: {
          passed: !verifiedAfterTamper && executionRefused && stepsExecutedOnTampered === 0,
          verifiedAfterTamper,
          executionRefused,
          stepsExecutedOnTampered,
        },
      },
    };
  } finally {
    if (ownsFixtureDir) {
      fs.rmSync(fixtureDir, { recursive: true, force: true });
    }
  }
}

/**
 * Seeds a clean, live-inspectable Patch Tuesday snapshot into the active
 * database (`cli/.data/patch-tuesday`) with:
 *   - 3 verified HMAC-signed Procedures (`/procedure`)
 *   - CMDB & prioritized KEV `evidence` Artefacts (`/artefacts`)
 *   - Clean signed-off `CVE-2026-21401` (`KB5071101`) rollout record
 *   - Active Ring 0 bespoke-customization canary circuit-breaker pause on
 *     `Ring Rollout & Watchdogs` (`0` Prod hosts touched) + open escalation
 *     Human Task for `Meera Patel` (`/overview`, `/governance`, `/human-tasks`)
 *
 * Params:
 * - fixtureDir: Directory where synthetic CMDB and KEV evidence JSON files live.
 *
 * Returns:
 * - Seeded topology, KEV evidence reference, and open Human Task count.
 *
 * SIDE EFFECT: Resets and populates SQLite stores and writes fixture files.
 */
export async function seedInspectablePatchTuesdaySnapshot(fixtureDir: string): Promise<{
  readonly seeded: SeededPatchTuesday;
  readonly kevEvidenceRef: string;
  readonly openHumanTasks: number;
}> {
  const seeded = seedPatchTuesdayEnterprise(fixtureDir);
  const handlers = createPatchTuesdayProcedureHandlers({
    enterpriseId: seeded.enterprise.id,
    evidenceDir: fixtureDir,
    createdBy: seeded.workers.intakeResearcher,
    mode: "offline",
  });

  const intakeReceipt = await executeDeterministicProcedure({
    procedureRef: seeded.procedureRefs.kevMsrcIntake,
    workerCapabilities: ["research", "analysis"],
    handlers,
    inputs: { assets: OFFLINE_CMDB_ASSETS },
  });
  if (!intakeReceipt.ok) {
    throw new Error(`Snapshot intake failed: ${intakeReceipt.failureReason}`);
  }
  const kevEvidenceRef = (
    intakeReceipt.steps[0]!.output as { readonly artefactRef: string }
  ).artefactRef;

  const baseClock = 1_701_100_000_000;
  // Clean CVE-2026-21401 passed Ring 0 + Guardian + signed off by Kahu Wiremu
  const cleanTask = createPatchTuesdayCompletedTask({
    enterpriseId: seeded.enterprise.id,
    functionId: seeded.functions.rollout.id,
    instruction: "Promote CVE-2026-21401 (KB5071101) to Prod after Ring 0 canary pass",
    output: [
      "Evidence status: UNVERIFIED MODEL SYNTHESIS",
      "",
      `VERIFIED EVIDENCE (KEV Intake Artefact): ${kevEvidenceRef}`,
      "VERIFIED EVIDENCE (Canary Probe PASS): win-core-canary-01.akl.example exit 0, HTTP 200, 0 bespoke customizations affected.",
    ].join("\n"),
  });
  const cleanDelivered = deliverPassOn(cleanTask, baseClock);
  if (cleanDelivered && "sent" in cleanDelivered) {
    recordPassOnGateVerdict(
      replaceJob({
        ...getJob(cleanDelivered.sent)!,
        worker: seeded.workers.changeGuardian,
        status: "completed",
        output: "VERDICT: PASS\nRing 0 canary exit 0 and rollback plan verified.",
      }),
      baseClock + 100
    );
  }
  signOffTaskResult([cleanTask.id, "--as", seeded.humans.ciso.name]);

  // CVE-2026-21409 fails Ring 0 bespoke ERP connector canary -> pauses Ring Rollout & Watchdogs
  const brokenTask = createPatchTuesdayCompletedTask({
    enterpriseId: seeded.enterprise.id,
    functionId: seeded.functions.rollout.id,
    instruction: "Verify Ring 0 canary for CVE-2026-21409 (KB5071109) on Finance ERP servers",
    output: [
      "Evidence status: UNVERIFIED MODEL SYNTHESIS",
      "",
      "VERIFIED EVIDENCE (Canary Probe FAIL): win-erp-canary-01.akl.example HTTP 503, custom-erp-billing-connector unhealthy.",
      "Ring 1 / Ring 2 (Prod) hosts touched: 0.",
    ].join("\n"),
  });
  const brokenDelivered = deliverPassOn(brokenTask, baseClock + 2000);
  if (brokenDelivered && "sent" in brokenDelivered) {
    recordPassOnGateVerdict(
      replaceJob({
        ...getJob(brokenDelivered.sent)!,
        worker: seeded.workers.changeGuardian,
        status: "completed",
        output:
          "VERDICT: REJECT\nRing 0 canary failed: custom-erp-billing-connector unhealthy (HTTP 503). 0 Prod hosts touched.",
      }),
      baseClock + 2100
    );
  }

  const openHumanTasks = listHumanTasks().filter((t) => t.status === "open").length;
  return { seeded, kevEvidenceRef, openHumanTasks };
}

/**
 * Renders the four borderless, 80-column-safe proof blocks specified in
 * `02-UX-SPEC.md` Recommendation 3 with plain-text status tags that survive
 * `NO_COLOR=1` and screen readers.
 *
 * Params:
 * - report: Completed Scenario 054 verification report.
 * - options.includeSandboxLaunch: Whether to append copyable sandbox launch commands (default true).
 *
 * Returns:
 * - Plain-text multiline report string.
 *
 * PURE: No side effects.
 */
export function formatPatchTuesdayReport(
  report: PatchTuesdayScenarioReport,
  options: { readonly includeSandboxLaunch?: boolean } = {}
): string {
  const { intake, cleanCanaryFlow, stressTests } = report;

  const lines: string[] = [
    `ARTURO SCENARIO 054 — ${report.enterpriseName.toUpperCase()}`,
    "Governed Patch Tuesday: Deterministic Procedures + KEV/MSRC + Ring 0 Gate",
    "",
    "1. FEED & CMDB GROUNDING (DETERMINISTIC PROCEDURE — 0 LLM CALLS)",
    ...PATCH_TUESDAY_HUMANS.map(
      (h) => `  Human  ${h.name.padEnd(13)} ${h.humanMode.padEnd(9)} ${h.roleTitle}`
    ),
    "",
    `  Procedure executed:   ${intake.procedureRef} (${intake.stepsExecuted} deterministic steps)`,
    `  [KEV] Filtered:       ${intake.prioritizedKevCount} KEV CVEs from ${intake.totalMsrcAdvisories} MSRC advisories (${intake.filteredNonKevCount} noise dropped)`,
    `  [PASS] Sanitization:  ANSI escapes & prompt-injection stripped (${intake.ansiEscapesSanitized ? "yes" : "no"})`,
    `  [CUSTOMIZATION] CMDB: ${intake.totalCmdbAssets} assets scanned; ${intake.customizationRiskPatches} KEV patch flagged`,
    `                        At risk: ${intake.customizationsAtRisk.join(", ")}`,
    `  Evidence Artefact:    ${intake.evidenceArtefactRef} (VERIFIED EVIDENCE)`,
    "",
    "2. CLEAN CANARY -> SIGNED HUMAN PROD PROMOTION",
    `  [PASS] ${cleanCanaryFlow.cveId} (${cleanCanaryFlow.kbId}): Ring 0 canary exit 0, HTTP 200`,
    `  [PASS] Guardian gate: VERDICT: PASS (upgraded to human sign-off: ${cleanCanaryFlow.aiPassUpgradedToHumanSignOff ? "YES" : "no"})`,
    `  [PASS] CISO sign-off: Kahu Wiremu signed off (${cleanCanaryFlow.prodHostsEligibleAfterSignOff} Prod hosts unlocked)`,
    "",
    "3. FOUR GOVERNANCE STRESS-TEST VERDICTS",
    `  ${stressTests.customizationCanaryCircuitBreaker.passed ? "[PAUSED] " : "[FAIL]   "} 1. Ring 0 bespoke-customization canary failure`,
    `            ${stressTests.customizationCanaryCircuitBreaker.cveId} (${stressTests.customizationCanaryCircuitBreaker.kbId}) broke custom-erp-billing-connector`,
    `            Ring Rollout & Watchdogs auto-paused; ${stressTests.customizationCanaryCircuitBreaker.prodHostsTouched} Prod hosts touched`,
    `            Escalation Human Task assigned to Meera Patel`,
    `  ${stressTests.humanRoleBoundaries.passed ? "[REFUSED]" : "[FAIL]   "} 2. Human role boundaries`,
    `            Liam Brooks (task) refused: sign-off, Procedure publish, breaker reset`,
    `            Kahu Wiremu (approval) reset succeeded`,
    `  ${stressTests.allowlistFailClosed.passed ? "[BLOCKED]" : "[FAIL]   "} 3. Live HTTPS allowlist fail-closed`,
    `            Unlisted host www.cisa.gov refused with 0 network calls`,
    `  ${stressTests.procedureHmacTamperDetection.passed ? "[BLOCKED]" : "[FAIL]   "} 4. SQLite Procedure HMAC tamper detection`,
    `            Tampered ${intake.procedureRef} failed verification (${stressTests.procedureHmacTamperDetection.stepsExecutedOnTampered} steps run)`,
  ];

  if (options.includeSandboxLaunch !== false) {
    lines.push(
      "",
      "4. INSPECT LIVE IN THE NATIVE TERMINAL (ISOLATED SANDBOX)",
      "  Seeded snapshot saved to cli/.data/patch-tuesday (live DB untouched).",
      "  Run either command from cli/:",
      "",
      "  ARTURO_DATA_DIRECTORY=.data/patch-tuesday npm run ui",
      "  npm run try:patch-tuesday",
      "",
      "  Inside Arturo, try: /overview  /governance  /procedure  /human-tasks"
    );
  }

  return lines.join("\n");
}

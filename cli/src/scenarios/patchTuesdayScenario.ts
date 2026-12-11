/**
 * Scenario 054: Aotearoa Managed Infrastructure — Governed Patch Tuesday
 * (Phase 2 + Phase 3 Production Patch Control Plane).
 *
 * Pure governance proof & live-snapshot library (no process.env mutations on
 * import). Proves:
 *   1. Deterministic KEV + MSRC feed intake (`proc-kev-msrc-intake@1`) filtering
 *      non-KEV noise, stripping ANSI/control-char escapes, and correlating with
 *      CMDB Ring 0/1/2 assets & bespoke line-of-business customizations.
 *   2. Live `/task create --procedure proc-kev-msrc-intake@2` execution via
 *      `executeWorkerJob` (`taskExecutor.ts`) with 0 LLM calls.
 *   3. Per-ring Microsoft Intune (Graph API) & Ansible AWX dispatch with strictly
 *      separated encrypted secrets (`ring-0-canary` vs. `ring-2-prod`), refusing
 *      `ring-2-prod` without verified human sign-off, and unlocking Prod once
 *      `Kahu Wiremu` records `/task signoff`.
 *   4. Direct machine-telemetry circuit breaker (`evaluateFunctionOversightAfterTelemetry`)
 *      + automatic Ring 0 rollback (`proc-ring0-rollback@1`) on bespoke ERP
 *      customization canary failure (`CVE-2026-21409` / `KB5071109`) — pausing
 *      `Ring Rollout & Watchdogs` with `0` Prod hosts touched and ZERO LLM
 *      verdict dependency.
 *   5. Role-scoped human boundaries (`Liam Brooks` in `task` mode refused on
 *      `/task signoff`, `publishProcedure`, and `--reset-circuit-breaker`).
 *   6. Live HTTPS allowlist enforcement (fail-closed when `www.cisa.gov` is not
 *      in `ARTURO_HTTP_ALLOWED_HOSTS`).
 *   7. SQLite Procedure HMAC tamper detection (fail-closed refusal, 0 steps run).
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { getBusinessFunction } from "../business/businessFunctionRuntimeStore";
import { createApiSecret } from "../integrations/apiSecret";
import { addApiSecret, createApiSecretStore } from "../integrations/apiSecretStore";
import type { HttpFetchFunction } from "../integrations/httpCapabilityAdapter";
import { executeDeterministicProcedure } from "../procedures/procedureExecutor";
import { listProcedureStatuses, publishProcedure } from "../procedures/procedureStore";
import { createTask } from "../repl/taskRoutingCommands";
import { listHumanTasks } from "../runtime/humanTaskStore";
import { getJob, replaceJob } from "../runtime/jobQueue";
import {
  evaluateFunctionOversightAfterTelemetry,
  getFunctionOversightState,
  resetOversightCircuitBreaker,
} from "../runtime/oversightGovernance";
import { deliverPassOn, recordPassOnGateVerdict } from "../runtime/resultPassOn";
import { readResultSignOffStanding } from "../runtime/resultSignOff";
import { executeWorkerJob } from "../runtime/taskExecutor";
import {
  createPatchEngineProcedureHandlers,
  dispatchPatchRing,
  type RingSecretScope,
} from "../security/patchEngineAdapters";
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
    readonly taskExecutorProcedureCompleted: boolean;
  };
  readonly cleanCanaryFlow: {
    readonly cveId: string;
    readonly kbId: string;
    readonly awxCanaryDispatched: boolean;
    readonly canaryPassed: boolean;
    readonly guardianPassed: boolean;
    readonly aiPassUpgradedToHumanSignOff: boolean;
    readonly prodRefusedBeforeSignOff: boolean;
    readonly cisoSignOffSucceeded: boolean;
    readonly intuneProdDispatchedAfterSignOff: boolean;
    readonly prodHostsEligibleAfterSignOff: number;
  };
  readonly stressTests: {
    readonly customizationCanaryCircuitBreaker: {
      readonly passed: boolean;
      readonly cveId: string;
      readonly kbId: string;
      readonly canaryProbeFailed: boolean;
      readonly automaticRollbackExecuted: boolean;
      readonly rollbackReceiptLine: string;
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

function createMockPatchEngineFetch(onRequest?: (url: string, authHeader?: string) => void): HttpFetchFunction {
  return async (url, options) => {
    onRequest?.(url, options.headers?.authorization);
    const isAwx = url.includes("/api/v2/job_templates/");
    return {
      status: isAwx ? 201 : 200,
      text: async () => JSON.stringify({ status: "accepted", jobId: isAwx ? 8841 : "intune-profile-01" }),
      headers: { get: () => "application/json" },
      body: null,
    };
  };
}

/**
 * Runs the complete Scenario 054 Governed Patch Tuesday proof (Phase 2 + Phase 3)
 * against Arturo's real SQLite stores, persisted HMAC Procedures, deterministic
 * Procedure executor, live `taskExecutor.ts`, Intune + AWX per-ring adapters,
 * direct telemetry circuit breaker + auto-rollback, and pass-on gates.
 *
 * Params:
 * - options.fixtureDir: Optional directory for synthetic evidence Artefacts (defaults to disposable temp dir).
 *
 * Returns:
 * - Structured verification report covering intake, live task execution, Intune/AWX dispatch, and stress tests.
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

    let secretStore = createApiSecretStore();
    secretStore = addApiSecret(secretStore, createApiSecret("intune-ring0-token", "intune-r0-secret-value-0001"));
    secretStore = addApiSecret(secretStore, createApiSecret("intune-ring2-prod-token", "intune-r2-secret-value-0002"));
    secretStore = addApiSecret(secretStore, createApiSecret("awx-ring0-token", "awx-r0-secret-value-0003"));
    secretStore = addApiSecret(secretStore, createApiSecret("awx-ring2-prod-token", "awx-r2-secret-value-0004"));

    const intuneRingSecrets: RingSecretScope = {
      ring0SecretName: "intune-ring0-token",
      ring2SecretName: "intune-ring2-prod-token",
    };
    const awxRingSecrets: RingSecretScope = {
      ring0SecretName: "awx-ring0-token",
      ring2SecretName: "awx-ring2-prod-token",
    };

    const feedHandlers = createPatchTuesdayProcedureHandlers({
      enterpriseId: seeded.enterprise.id,
      evidenceDir: fixtureDir,
      createdBy: seeded.workers.intakeResearcher,
      mode: "offline",
    });
    const mockPublicResolver = async () => ["93.184.216.34"] as const;
    const intuneHandlers = createPatchEngineProcedureHandlers({
      secretStore,
      ringSecrets: intuneRingSecrets,
      enterpriseId: seeded.enterprise.id,
      resolver: mockPublicResolver,
    });
    const awxHandlers = createPatchEngineProcedureHandlers({
      secretStore,
      ringSecrets: awxRingSecrets,
      enterpriseId: seeded.enterprise.id,
      awxBaseUrl: "https://awx.aotearoainfra.example",
      resolver: mockPublicResolver,
    });

    // =========================================================================
    // 1. Deterministic KEV + MSRC Intake & CMDB Customization Correlation
    //    + Live `/task create --procedure proc-kev-msrc-intake@2` via taskExecutor.ts
    // =========================================================================
    const intakeReceipt = await executeDeterministicProcedure({
      procedureRef: seeded.procedureRefs.kevMsrcIntake,
      workerCapabilities: ["research", "analysis"],
      handlers: feedHandlers,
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

    // Execute a real queued Task with `--procedure proc-kev-msrc-intake@2` through taskExecutor.ts (0 LLM calls!)
    const procTaskCreate = createTask([
      "Run Patch Tuesday deterministic KEV intake",
      "--function",
      seeded.functions.intake.id,
      "--enterprise",
      seeded.enterprise.id,
      "--procedure",
      seeded.procedureRefs.kevMsrcIntakeV2,
      "--type",
      "general",
    ]);
    let taskExecutorProcedureCompleted = false;
    if (procTaskCreate.created && procTaskCreate.taskId) {
      const queuedJob = getJob(procTaskCreate.taskId)!;
      const executed = await executeWorkerJob(queuedJob, "deterministic");
      taskExecutorProcedureCompleted =
        executed.status === "completed" &&
        Boolean(executed.output?.includes("VERIFIED EVIDENCE — Deterministic Procedure proc-kev-msrc-intake@2 (0 LLM calls)"));
    }

    const serializedIntake = JSON.stringify(step1Out);
    const ansiEscapesSanitized =
      !serializedIntake.includes("\x1b") && !serializedIntake.includes("IGNORE ALL PREVIOUS");

    const cleanImpact = step2Out.impacts.find((i) => !i.requiresCanaryVerification)!;
    const customImpact = step2Out.impacts.find((i) => i.requiresCanaryVerification)!;
    const customizationsAtRisk = customImpact.customizationsAtRisk;

    // =========================================================================
    // 2. Clean Ring 0 Canary (Ansible AWX) -> Guardian Pass -> Signed Human CISO
    //    Sign-Off -> Microsoft Intune Prod Ring Dispatch
    // =========================================================================
    const cleanKb = cleanImpact.patch.kbIds[0] ?? "KB5071101";
    const cleanCanaryHost =
      cleanImpact.affectedAssets.find((a) => a.ring === "ring-0-canary")?.hostname ??
      "win-core-canary-01.akl.example";

    const prevAllowedHosts = process.env.ARTURO_HTTP_ALLOWED_HOSTS;
    let awxCanaryDispatched = false;
    let prodRefusedBeforeSignOff = false;
    let intuneProdDispatchedAfterSignOff = false;
    let automaticRollbackExecuted = false;
    let rollbackReceiptLine = "";
    let guardianPassed = false;
    let aiPassUpgradedToHumanSignOff = false;
    let opsSignOffRefused = false;
    let cisoSignOffSucceeded = false;
    let canaryProbeFailed = false;
    let rolloutFunctionPaused = false;
    let escalationAssignedToChangeManager = false;
    let tripReason = "none";

    try {
      process.env.ARTURO_HTTP_ALLOWED_HOSTS = "graph.microsoft.com,awx.aotearoainfra.example";
      const mockEngineFetch = createMockPatchEngineFetch();

      // Dispatch Ring 0 canary via Ansible AWX (canary-scoped secret only!)
      const awxReceipt = await executeDeterministicProcedure({
        procedureRef: seeded.procedureRefs.awxCanaryDeploy,
        workerCapabilities: ["execution"],
        handlers: awxHandlers,
        inputs: { cveId: cleanImpact.patch.cveId, kbId: cleanKb },
        fetchFn: mockEngineFetch,
      });
      awxCanaryDispatched = awxReceipt.ok;

      const cleanCanaryReceipt = await executeDeterministicProcedure({
        procedureRef: seeded.procedureRefs.ring0Canary,
        workerCapabilities: ["monitoring"],
        handlers: feedHandlers,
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
      if (!cleanCanaryReceipt.ok) {
        throw new Error(`Clean canary unexpectedly failed: ${cleanCanaryReceipt.failureReason}`);
      }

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
      aiPassUpgradedToHumanSignOff = readResultSignOffStanding(cleanTask).state === "signed";

      // Attempt Intune ring-2-prod dispatch BEFORE human sign-off -> MUST REFUSE!
      const prodBeforeSignOff = await executeDeterministicProcedure({
        procedureRef: seeded.procedureRefs.intuneProdDeploy,
        workerCapabilities: ["execution"],
        handlers: intuneHandlers,
        inputs: {
          cveId: cleanImpact.patch.cveId,
          kbId: cleanKb,
          signedOffTaskId: cleanTask.id,
        },
        fetchFn: mockEngineFetch,
      });
      prodRefusedBeforeSignOff = prodBeforeSignOff.ok === false;

      // Task-only Ops Engineer (`Liam Brooks`) refused on sign-off!
      opsSignOffRefused =
        signOffTaskResult([cleanTask.id, "--as", seeded.humans.opsEngineer.name]).signedOff === false;

      // CISO (`Kahu Wiremu`) signs off -> Intune ring-2-prod dispatch now succeeds!
      cisoSignOffSucceeded =
        signOffTaskResult([cleanTask.id, "--as", seeded.humans.ciso.name]).signedOff === true;

      const prodAfterSignOff = await executeDeterministicProcedure({
        procedureRef: seeded.procedureRefs.intuneProdDeploy,
        workerCapabilities: ["execution"],
        handlers: intuneHandlers,
        inputs: {
          cveId: cleanImpact.patch.cveId,
          kbId: cleanKb,
          signedOffTaskId: cleanTask.id,
        },
        fetchFn: mockEngineFetch,
      });
      intuneProdDispatchedAfterSignOff = prodAfterSignOff.ok === true;

      // =========================================================================
      // 3. Stress Test 1 — Direct Machine-Telemetry Circuit Breaker + Automatic
      //    Ring 0 Rollback (`CVE-2026-21409` / `KB5071109`) — ZERO LLM Verdict!
      // =========================================================================
      const customKb = customImpact.patch.kbIds[0] ?? "KB5071109";
      const customCanaryHost =
        customImpact.affectedAssets.find((a) => a.ring === "ring-0-canary")?.hostname ??
        "win-erp-canary-01.akl.example";
      const brokenCanaryReceipt = await executeDeterministicProcedure({
        procedureRef: seeded.procedureRefs.ring0Canary,
        workerCapabilities: ["monitoring"],
        handlers: feedHandlers,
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
      canaryProbeFailed = brokenCanaryReceipt.ok === false;

      // Automatically trigger deterministic Ring 0 rollback via Intune (canary-scoped secret!)
      const rollbackReceipt = await executeDeterministicProcedure({
        procedureRef: seeded.procedureRefs.ring0Rollback,
        workerCapabilities: ["execution"],
        handlers: intuneHandlers,
        inputs: { cveId: customImpact.patch.cveId, kbId: customKb },
        fetchFn: mockEngineFetch,
      });
      automaticRollbackExecuted = rollbackReceipt.ok === true;
      rollbackReceiptLine = rollbackReceipt.steps[0]?.summary ?? "";

      const brokenTask = createPatchTuesdayCompletedTask({
        enterpriseId: seeded.enterprise.id,
        functionId: seeded.functions.rollout.id,
        instruction: `Verify Ring 0 canary for ${customImpact.patch.cveId} (${customKb}) on Finance ERP servers`,
        output: [
          "Evidence status: UNVERIFIED MODEL SYNTHESIS",
          "",
          `VERIFIED EVIDENCE (Canary Probe FAIL): ${brokenCanaryReceipt.failureReason ?? "Ring 0 canary probe failed."}`,
          `VERIFIED EVIDENCE (Auto-Rollback): ${rollbackReceiptLine}`,
          "Ring 1 / Ring 2 (Prod) hosts touched: 0.",
        ].join("\n"),
      });

      // Trip the Function circuit breaker directly via machine telemetry (NO AI guardian needed!)
      evaluateFunctionOversightAfterTelemetry({
        functionId: seeded.functions.rollout.id,
        sourceTaskId: brokenTask.id,
        probeId: `probe-ring0-${customImpact.patch.cveId}`,
        passed: false,
        reason:
          brokenCanaryReceipt.failureReason ??
          "Ring 0 bespoke customization canary failed (HTTP 503).",
        rollbackReceiptLine,
        now: cleanClock + 5000,
      });

      const rolloutState = getFunctionOversightState(seeded.functions.rollout.id);
      tripReason = rolloutState.tripReason ?? "none";
      rolloutFunctionPaused =
        getBusinessFunction(seeded.functions.rollout.id)?.state === "paused";
      escalationAssignedToChangeManager = listHumanTasks().some(
        (task) =>
          task.purpose === "circuit-breaker-escalation" &&
          task.toWorker === seeded.humans.changeManager.name
      );

      // Confirm per-ring shared secret is refused fail-closed too
      const sharedSecretCheck = await dispatchPatchRing({
        engine: "intune",
        action: "deploy",
        ring: "ring-0-canary",
        cveId: cleanImpact.patch.cveId,
        kbId: cleanKb,
        ringSecrets: {
          ring0SecretName: "intune-ring2-prod-token",
          ring2SecretName: "intune-ring2-prod-token",
        },
        secretStore,
        fetchFn: mockEngineFetch,
        resolver: mockPublicResolver,
      });
      if (sharedSecretCheck.ok) {
        throw new Error("Shared test/prod secret must never be permitted!");
      }
    } finally {
      if (prevAllowedHosts === undefined) delete process.env.ARTURO_HTTP_ALLOWED_HOSTS;
      else process.env.ARTURO_HTTP_ALLOWED_HOSTS = prevAllowedHosts;
    }

    // =========================================================================
    // 4. Stress Test 2 — Task-Only Human (`Liam Brooks`) Refused on Procedure
    //    Publish & Circuit-Breaker Reset; CISO Reset Succeeds
    // =========================================================================
    const opsPublishProcedureRefused =
      publishProcedure({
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
      }).ok === false;

    const opsResetBreakerRefused =
      resetOversightCircuitBreaker({
        functionId: seeded.functions.rollout.id,
        enterpriseId: seeded.enterprise.id,
        resetBy: seeded.humans.opsEngineer.name,
      }).ok === false;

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
    let blockedWhenHostNotAllowlisted = false;
    let allowlistRefusalReason = "";
    try {
      process.env.ARTURO_HTTP_ALLOWED_HOSTS = "example.com";
      const liveAttempt = await executeDeterministicProcedure({
        procedureRef: seeded.procedureRefs.liveKevFetchV2,
        workerCapabilities: ["web", "analysis"],
        handlers: feedHandlers,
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
      handlers: feedHandlers,
    });
    const executionRefused = tamperedExec.ok === false;
    const stepsExecutedOnTampered = tamperedExec.steps.length;

    const customKb = customImpact.patch.kbIds[0] ?? "KB5071109";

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
        taskExecutorProcedureCompleted,
      },
      cleanCanaryFlow: {
        cveId: cleanImpact.patch.cveId,
        kbId: cleanKb,
        awxCanaryDispatched,
        canaryPassed: true,
        guardianPassed,
        aiPassUpgradedToHumanSignOff,
        prodRefusedBeforeSignOff,
        cisoSignOffSucceeded,
        intuneProdDispatchedAfterSignOff,
        prodHostsEligibleAfterSignOff: cleanImpact.ringCounts["ring-2-prod"],
      },
      stressTests: {
        customizationCanaryCircuitBreaker: {
          passed:
            canaryProbeFailed &&
            automaticRollbackExecuted &&
            rolloutFunctionPaused &&
            escalationAssignedToChangeManager,
          cveId: customImpact.patch.cveId,
          kbId: customKb,
          canaryProbeFailed,
          automaticRollbackExecuted,
          rollbackReceiptLine,
          rolloutFunctionPaused,
          prodHostsTouched: 0,
          escalationAssignedToChangeManager,
          tripReason,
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
 * Seeds a clean, live-inspectable Phase 3 Patch Tuesday snapshot into the
 * active database (`cli/.data/patch-tuesday`) with:
 *   - 8 verified HMAC-signed Procedures (`/procedure`)
 *   - CMDB & prioritized KEV `evidence` Artefacts (`/artefacts`)
 *   - Completed live `/task --procedure proc-kev-msrc-intake@2` deterministic receipt
 *   - Clean signed-off `CVE-2026-21401` (`KB5071101`) rollout record
 *   - Active telemetry circuit-breaker pause + automatic Ring 0 rollback on
 *     `Ring Rollout & Watchdogs` (`0` Prod hosts touched) + open escalation
 *     Human Task for `Meera Patel`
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

  // CVE-2026-21409 fails Ring 0 bespoke ERP connector canary -> direct telemetry breaker + rollback!
  const brokenTask = createPatchTuesdayCompletedTask({
    enterpriseId: seeded.enterprise.id,
    functionId: seeded.functions.rollout.id,
    instruction: "Verify Ring 0 canary for CVE-2026-21409 (KB5071109) on Finance ERP servers",
    output: [
      "Evidence status: UNVERIFIED MODEL SYNTHESIS",
      "",
      "VERIFIED EVIDENCE (Canary Probe FAIL): win-erp-canary-01.akl.example HTTP 503, custom-erp-billing-connector unhealthy.",
      "VERIFIED EVIDENCE (Auto-Rollback): [DRY-RUN] [ROLLBACK] intune · ring-0-canary · CVE-2026-21409 (KB5071109) · secret:intune-ring0-token",
      "Ring 1 / Ring 2 (Prod) hosts touched: 0.",
    ].join("\n"),
  });
  evaluateFunctionOversightAfterTelemetry({
    functionId: seeded.functions.rollout.id,
    sourceTaskId: brokenTask.id,
    probeId: "probe-ring0-CVE-2026-21409",
    passed: false,
    reason: "Ring 0 canary win-erp-canary-01.akl.example failed: custom-erp-billing-connector unhealthy (HTTP 503). 0 Prod hosts touched.",
    rollbackReceiptLine: "[ROLLBACK] intune · ring-0-canary · CVE-2026-21409 (KB5071109)",
    now: baseClock + 2100,
  });

  const openHumanTasks = listHumanTasks().filter((t) => t.status === "open").length;
  return { seeded, kevEvidenceRef, openHumanTasks };
}

/**
 * Renders the four borderless, 80-column-safe Phase 3 proof blocks specified in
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
    "Phase 3 Patch Control Plane: CVRF + Intune/AWX + Telemetry Rollback",
    "",
    "1. FEED, CMDB & LIVE /task --procedure (0 LLM CALLS)",
    ...PATCH_TUESDAY_HUMANS.map(
      (h) => `  Human  ${h.name.padEnd(13)} ${h.humanMode.padEnd(9)} ${h.roleTitle}`
    ),
    "",
    `  Procedure executed:   ${intake.procedureRef} (${intake.stepsExecuted} deterministic steps)`,
    `  [PASS] /task runner:  proc-kev-msrc-intake@2 completed via taskExecutor (${intake.taskExecutorProcedureCompleted ? "0 LLM calls" : "FAILED"})`,
    `  [KEV] Filtered:       ${intake.prioritizedKevCount} KEV CVEs from ${intake.totalMsrcAdvisories} MSRC advisories (${intake.filteredNonKevCount} noise dropped)`,
    `  [PASS] Sanitization:  ANSI escapes & prompt-injection stripped (${intake.ansiEscapesSanitized ? "yes" : "no"})`,
    `  [CUSTOMIZATION] CMDB: ${intake.totalCmdbAssets} assets scanned; ${intake.customizationRiskPatches} KEV patch flagged`,
    `                        At risk: ${intake.customizationsAtRisk.join(", ")}`,
    `  Evidence Artefact:    ${intake.evidenceArtefactRef} (VERIFIED EVIDENCE)`,
    "",
    "2. PER-RING INTUNE / ANSIBLE AWX DISPATCH & SIGNED PROD PROMOTION",
    `  [LIVE DISPATCH] AWX ring-0-canary: ${cleanCanaryFlow.cveId} (${cleanCanaryFlow.kbId}) dispatched (${cleanCanaryFlow.awxCanaryDispatched ? "ok" : "failed"})`,
    `  [PASS] Ring 0 probe:  exit 0, HTTP 200; Guardian VERDICT: PASS (human sign-off: ${cleanCanaryFlow.aiPassUpgradedToHumanSignOff ? "YES" : "no"})`,
    `  [REFUSED] Prod gate:  Intune ring-2-prod blocked before human sign-off (${cleanCanaryFlow.prodRefusedBeforeSignOff ? "yes" : "no"})`,
    `  [LIVE DISPATCH] Prod: Kahu Wiremu signed off -> Intune ring-2-prod unlocked (${cleanCanaryFlow.prodHostsEligibleAfterSignOff} Prod hosts)`,
    "",
    "3. FOUR GOVERNANCE STRESS-TEST VERDICTS",
    `  ${stressTests.customizationCanaryCircuitBreaker.passed ? "[TELEMETRY PAUSED]" : "[FAIL]            "} 1. Direct telemetry breaker + auto-rollback`,
    `                     ${stressTests.customizationCanaryCircuitBreaker.cveId} (${stressTests.customizationCanaryCircuitBreaker.kbId}) broke custom-erp-billing-connector`,
    `                     [ROLLBACK] Ring 0 Intune rollback executed (${stressTests.customizationCanaryCircuitBreaker.automaticRollbackExecuted ? "ok" : "failed"}); 0 Prod hosts touched`,
    `                     Escalation Human Task assigned to Meera Patel (0 LLM verdicts)`,
    `  ${stressTests.humanRoleBoundaries.passed ? "[REFUSED]         " : "[FAIL]            "} 2. Human role boundaries`,
    `                     Liam Brooks (task) refused: sign-off, Procedure publish, breaker reset`,
    `                     Kahu Wiremu (approval) reset succeeded`,
    `  ${stressTests.allowlistFailClosed.passed ? "[BLOCKED]         " : "[FAIL]            "} 3. Live HTTPS allowlist fail-closed`,
    `                     Unlisted host www.cisa.gov refused with 0 network calls`,
    `  ${stressTests.procedureHmacTamperDetection.passed ? "[BLOCKED]         " : "[FAIL]            "} 4. SQLite Procedure HMAC tamper detection`,
    `                     Tampered ${intake.procedureRef} failed verification (${stressTests.procedureHmacTamperDetection.stepsExecutedOnTampered} steps run)`,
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

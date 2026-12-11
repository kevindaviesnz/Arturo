/**
 * CLI entrypoint for Scenario 054: Aotearoa Managed Infrastructure —
 * Governed Patch Tuesday.
 *
 * Isolates all SQLite writes and signing keys inside `cli/.data/patch-tuesday`
 * BEFORE dynamically importing `runtimeDatabase`.
 *
 * Usage from `cli/`:
 *   npm run scenario:patch-tuesday
 *   npm run scenario:patch-tuesday -- --live
 */

import "dotenv/config";
import path from "node:path";

import { prepareIsolatedPatchTuesdaySandbox } from "./patchTuesdaySandbox";

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const args = new Set(argv);
  const liveMode = args.has("--live");
  const releaseFlagIdx = argv.indexOf("--release");
  const explicitReleaseId =
    releaseFlagIdx >= 0 && typeof argv[releaseFlagIdx + 1] === "string"
      ? argv[releaseFlagIdx + 1]!.trim()
      : undefined;
  const sandboxDir = prepareIsolatedPatchTuesdaySandbox();

  if (liveMode) {
    const { seedPatchTuesdayEnterprise } = await import("./patchTuesdaySeed");
    const { executeDeterministicProcedure } = await import("../procedures/procedureExecutor");
    const { createPatchTuesdayProcedureHandlers } = await import("../security/patchTuesdayFeeds");

    const seeded = seedPatchTuesdayEnterprise(path.join(sandboxDir, "fixtures"));
    const handlers = createPatchTuesdayProcedureHandlers({
      enterpriseId: seeded.enterprise.id,
      evidenceDir: path.join(sandboxDir, "fixtures"),
      createdBy: seeded.workers.intakeResearcher,
      mode: "live",
    });

    const liveReceipt = await executeDeterministicProcedure({
      procedureRef: seeded.procedureRefs.liveKevFetchV2,
      workerCapabilities: ["web", "analysis"],
      handlers,
      ...(explicitReleaseId ? { inputs: { releaseId: explicitReleaseId } } : {}),
    });
    if (!liveReceipt.ok) {
      const reason = liveReceipt.failureReason ?? "Unknown failure";
      const isAllowlistBlock = /ARTURO_HTTP_ALLOWED_HOSTS|allowlist/i.test(reason);
      if (isAllowlistBlock) {
        console.log(
          [
            "LIVE PATCH TUESDAY CVRF INTAKE — BLOCKED (FAIL-CLOSED)",
            `  Reason: ${reason}`,
            "",
            "To allow live read-only feeds, run with explicit host allowlist:",
            "  ARTURO_HTTP_ALLOWED_HOSTS=www.cisa.gov,api.msrc.microsoft.com npm run scenario:patch-tuesday -- --live",
          ].join("\n")
        );
      } else {
        console.log(
          [
            "LIVE PATCH TUESDAY CVRF INTAKE — UPSTREAM FEED ERROR",
            `  Reason: ${reason}`,
            "",
            "Microsoft MSRC rate-limits burst requests (HTTP 429). Wait a few seconds and retry,",
            "or target a specific Patch Tuesday release directly to halve MSRC API calls:",
            "  ARTURO_HTTP_ALLOWED_HOSTS=www.cisa.gov,api.msrc.microsoft.com npm run scenario:patch-tuesday -- --live --release 2026-Dec",
          ].join("\n")
        );
      }
      process.exitCode = 1;
      return;
    }

    console.log(
      [
        "LIVE PATCH TUESDAY CVRF INTAKE — VERIFIED",
        `  Procedure: ${liveReceipt.procedureRef} (${liveReceipt.steps.length} deterministic steps · 0 LLM calls)`,
        `  Step 1:    ${liveReceipt.steps[0]?.summary ?? "completed"}`,
        `  Step 2:    ${liveReceipt.steps[1]?.summary ?? "completed"}`,
        "",
        "Inspect saved evidence Artefact in cli/.data/patch-tuesday:",
        "  ARTURO_DATA_DIRECTORY=.data/patch-tuesday npm run ui",
      ].join("\n")
    );
    return;
  }

  const {
    formatPatchTuesdayReport,
    runPatchTuesdayGovernanceScenario,
    seedInspectablePatchTuesdaySnapshot,
  } = await import("./patchTuesdayScenario");

  const report = await runPatchTuesdayGovernanceScenario();
  await seedInspectablePatchTuesdaySnapshot(path.join(sandboxDir, "fixtures"));

  console.log(formatPatchTuesdayReport(report, { includeSandboxLaunch: true }));

  const allPassed =
    report.intake.ansiEscapesSanitized &&
    report.intake.taskExecutorProcedureCompleted &&
    report.cleanCanaryFlow.awxCanaryDispatched &&
    report.cleanCanaryFlow.canaryPassed &&
    report.cleanCanaryFlow.guardianPassed &&
    !report.cleanCanaryFlow.aiPassUpgradedToHumanSignOff &&
    report.cleanCanaryFlow.prodRefusedBeforeSignOff &&
    report.cleanCanaryFlow.cisoSignOffSucceeded &&
    report.cleanCanaryFlow.intuneProdDispatchedAfterSignOff &&
    report.stressTests.customizationCanaryCircuitBreaker.passed &&
    report.stressTests.humanRoleBoundaries.passed &&
    report.stressTests.allowlistFailClosed.passed &&
    report.stressTests.procedureHmacTamperDetection.passed;

  if (!allPassed) {
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}

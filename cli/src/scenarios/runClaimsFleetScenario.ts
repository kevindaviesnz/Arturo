/**
 * CLI entrypoint for Scenario 053: Southern Cross Claims (3 Humans + 120 AI).
 *
 * Isolates all SQLite writes and signing keys inside `cli/.data/claims-fleet`
 * BEFORE importing `runtimeDatabase` so the operator's live Arturo database is
 * never touched.
 *
 * Usage from `cli/`:
 *   npm run scenario:claims-fleet
 *   npm run scenario:claims-fleet -- --seed-only
 */

import "dotenv/config";
import path from "node:path";

import { prepareIsolatedClaimsFleetSandbox } from "./claimsFleetSandbox";

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  const seedOnly = args.has("--seed-only");
  const tasksArg = process.argv.find((arg) => arg.startsWith("--tasks="));
  const steadyStateTasks = tasksArg
    ? Math.max(200, Number.parseInt(tasksArg.split("=")[1] ?? "240", 10) || 240)
    : 240;

  // Rebuild the isolated sandbox cleanly before loading runtimeDatabase.
  const sandboxDir = prepareIsolatedClaimsFleetSandbox();

  const {
    seedClaimsFleetEnterprise,
    seedInspectableClaimsFleetSnapshot,
  } = await import("./claimsFleetSeed");

  if (seedOnly) {
    const seeded = seedClaimsFleetEnterprise({ auditSampleRate: 0.05 });
    console.log(
      [
        `Seeded ${seeded.enterprise.name} into isolated sandbox cli/.data/claims-fleet`,
        `  ${seeded.humanWorkerCount} Humans · ${seeded.aiWorkerCount} AI Workers · 5 Business Functions (all running)`,
        "",
        "Open in Arturo's native terminal from cli/:",
        "",
        "  ARTURO_DATA_DIRECTORY=.data/claims-fleet npm run ui",
        "  npm run try:claims-fleet",
        "",
      ].join("\n")
    );
    return;
  }

  const {
    formatClaimsFleetReport,
    runClaimsFleetGovernanceScenario,
  } = await import("./claimsFleetScenario");

  const report = runClaimsFleetGovernanceScenario({ steadyStateTasks });

  // Leave a clean, rich, inspectable snapshot inside cli/.data/claims-fleet
  // signed with the exact same local signing secret `npm run ui` will load.
  seedInspectableClaimsFleetSnapshot(path.join(sandboxDir, "fixtures"));

  console.log(formatClaimsFleetReport(report, { includeSandboxLaunch: true }));

  const allPassed =
    report.topology.allAiSingleArchetype &&
    report.topology.emailReadRestrictedToIntakeOnly &&
    report.steadyState.falseBreakerTrips === 0 &&
    report.steadyState.aiPassesUpgradedToHumanSignOff === 0 &&
    report.stressTests.emailReadIsolation.passed &&
    report.stressTests.departmentBreakerIsolation.passed &&
    report.stressTests.rubberStampingGuardian.passed &&
    report.stressTests.humanRoleBoundaries.passed &&
    report.stressTests.hmacTamperDetection.passed;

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

/**
 * One-command interactive launcher for Scenario 054:
 * Aotearoa Managed Infrastructure — Governed Patch Tuesday.
 *
 * Rebuilds the isolated `cli/.data/patch-tuesday` sandbox without touching the
 * operator's real Arturo database, then opens `npm run ui`.
 *
 * Usage from `cli/`:
 *   npm run try:patch-tuesday
 */

import "dotenv/config";
import path from "node:path";

import { prepareIsolatedPatchTuesdaySandbox } from "./patchTuesdaySandbox";

async function main(): Promise<void> {
  const sandboxDir = prepareIsolatedPatchTuesdaySandbox();

  console.log(
    [
      "",
      "Setting up Aotearoa Managed Infrastructure (Governed Patch Tuesday) in its own sandbox.",
      "Your other Arturo data is not touched.",
    ].join("\n")
  );

  const { seedInspectablePatchTuesdaySnapshot } = await import("./patchTuesdayScenario");
  const snapshot = await seedInspectablePatchTuesdaySnapshot(path.join(sandboxDir, "fixtures"));

  const { checkOllamaAvailability } = await import("../llm/ollamaStatus");
  const { describeModelReadiness } = await import("../demo/tryArturo");

  console.log(
    [
      `Done: 3 Humans, 5 single-archetype AI Workers, 8 signed Procedures, ${snapshot.openHumanTasks} open Human Task(s).`,
      "CVE-2026-21401 is signed off by Kahu Wiremu; CVE-2026-21409 tripped the telemetry breaker + Ring 0 rollback (0 Prod hosts touched).",
      "",
      describeModelReadiness(await checkOllamaAvailability()),
      "",
      "Try:  /overview  ·  /governance  ·  /procedure  ·  /procedure inspect proc-kev-msrc-intake@1  ·  /human-tasks",
      "",
    ].join("\n")
  );

  const { startLineInterface } = await import("../ui/lineInterface");
  startLineInterface();
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}

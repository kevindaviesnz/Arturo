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
import fs from "node:fs";
import path from "node:path";

import {
  PATCH_TUESDAY_SANDBOX_DIR,
  prepareIsolatedPatchTuesdaySandbox,
} from "./patchTuesdaySandbox";

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  const keepExisting =
    args.has("--keep") && fs.existsSync(path.join(PATCH_TUESDAY_SANDBOX_DIR, "runtime.db"));

  let sandboxDir: string;
  if (keepExisting) {
    sandboxDir = PATCH_TUESDAY_SANDBOX_DIR;
    process.env.ARTURO_DATA_DIRECTORY = sandboxDir;
    delete process.env.ARTURO_RUNTIME_DATABASE_PATH;
    process.env.ARTURO_EXPORT_OUTPUTS = "0";
    process.env.ARTURO_EXPORT_SIGNED_OFF = "0";
  } else {
    sandboxDir = prepareIsolatedPatchTuesdaySandbox();
    console.log(
      [
        "",
        "Setting up Aotearoa Managed Infrastructure (Governed Patch Tuesday) in its own sandbox.",
        "Your other Arturo data is not touched.",
      ].join("\n")
    );
  }

  const { seedInspectablePatchTuesdaySnapshot } = await import("./patchTuesdayScenario");
  const { listEnterprises } = await import("../enterprise/enterpriseStore");
  const { signInSandboxOwner } = await import("./sandboxSession");

  let enterpriseId: string;
  let summaryLines: string[];
  if (keepExisting) {
    enterpriseId = listEnterprises()[0]?.id ?? "";
    summaryLines = [
      "",
      "Opened your saved Patch Tuesday sandbox (cli/.data/patch-tuesday).",
    ];
  } else {
    const snapshot = await seedInspectablePatchTuesdaySnapshot(path.join(sandboxDir, "fixtures"));
    enterpriseId = snapshot.seeded.enterprise.id;
    summaryLines = [
      `Done: 3 Humans, 5 single-archetype AI Workers, 8 signed Procedures, ${snapshot.openHumanTasks} open Human Task(s).`,
      "CVE-2026-21401 is signed off by Kahu Wiremu; CVE-2026-21409 tripped the telemetry breaker + Ring 0 rollback (0 Prod hosts touched).",
    ];
  }

  const signedIn = enterpriseId
    ? signInSandboxOwner({
        enterpriseId,
        ownerName: "Kahu Wiremu",
        email: "kahu.wiremu@aotearoainfra.example",
      })
    : { ok: false as const, error: "No Enterprise found in sandbox." };

  const { checkOllamaAvailability } = await import("../llm/ollamaStatus");
  const { describeModelReadiness } = await import("../demo/tryArturo");

  console.log(
    [
      ...summaryLines,
      ...(signedIn.ok
        ? [`Signed in as ${signedIn.ownerName} (Owner · sandbox password: ${signedIn.password}).`]
        : []),
      "",
      describeModelReadiness(await checkOllamaAvailability()),
      "",
      "Try:  /overview  ·  /files  ·  /signoff  ·  /governance  ·  /procedure",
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

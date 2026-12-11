/**
 * One-command interactive launcher for Scenario 053: Southern Cross Claims.
 *
 * Rebuilds the isolated `cli/.data/claims-fleet` sandbox (3 Humans + 120 AI
 * Workers + 5 Business Functions + live tripped-breaker & audit snapshot)
 * without touching the operator's real Arturo database, then opens `npm run ui`.
 *
 * Usage from `cli/`:
 *   npm run try:claims-fleet
 */

import "dotenv/config";
import path from "node:path";

import { prepareIsolatedClaimsFleetSandbox } from "./claimsFleetSandbox";

async function main(): Promise<void> {
  const sandboxDir = prepareIsolatedClaimsFleetSandbox();

  console.log(
    [
      "",
      "Setting up Southern Cross Claims (3 Humans, 120 AI Workers) in its own sandbox.",
      "Your other Arturo data is not touched.",
    ].join("\n")
  );

  const { seedInspectableClaimsFleetSnapshot } = await import("./claimsFleetSeed");
  const snapshot = seedInspectableClaimsFleetSnapshot(path.join(sandboxDir, "fixtures"));
  const { signInSandboxOwner } = await import("./sandboxSession");
  const signedIn = signInSandboxOwner({
    enterpriseId: snapshot.seeded.enterprise.id,
    ownerName: "Dana Chen",
    email: "dana.chen@southerncross.example",
  });

  const { checkOllamaAvailability } = await import("../llm/ollamaStatus");
  const { describeModelReadiness } = await import("../demo/tryArturo");

  console.log(
    [
      `Done: ${snapshot.seeded.humanWorkerCount} Humans, ${snapshot.seeded.aiWorkerCount} AI Workers, 5 Business Functions (${snapshot.openHumanTasks} open Human Tasks).`,
      "Claims Assessment has a tripped circuit breaker for triage; Intake and Correspondence stay running.",
      ...(signedIn.ok
        ? [`Signed in as ${signedIn.ownerName} (Owner · sandbox password: ${signedIn.password}).`]
        : []),
      "",
      describeModelReadiness(await checkOllamaAvailability()),
      "",
      "Try:  /overview  ·  /signoff  ·  /governance  ·  /workers  ·  /human-tasks",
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

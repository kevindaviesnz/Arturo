/**
 * Shared sandbox bootstrap for Scenario 053 CLI entrypoints.
 *
 * Deliberately imports ONLY Node built-ins so callers can prepare the isolated
 * `cli/.data/claims-fleet` directory and `process.env` BEFORE dynamically
 * importing `runtimeDatabase` or any SQLite-backed store.
 */

import fs from "node:fs";
import path from "node:path";

const CLI_DIR = path.resolve(__dirname, "../..");

/** Fixed isolated sandbox path under `cli/.data/claims-fleet` — never touches live user data. */
export const CLAIMS_FLEET_SANDBOX_DIR = path.join(CLI_DIR, ".data", "claims-fleet");

/**
 * Recreates the isolated `cli/.data/claims-fleet` sandbox directory and configures
 * Arturo environment variables so all SQLite records and local signing keys live
 * exclusively inside the sandbox.
 *
 * Returns:
 * - Absolute path to the prepared sandbox directory.
 *
 * SIDE EFFECT: Deletes and recreates `cli/.data/claims-fleet` and updates `process.env`.
 */
export function prepareIsolatedClaimsFleetSandbox(): string {
  fs.rmSync(CLAIMS_FLEET_SANDBOX_DIR, { recursive: true, force: true });
  fs.mkdirSync(CLAIMS_FLEET_SANDBOX_DIR, { recursive: true });

  process.env.ARTURO_DATA_DIRECTORY = CLAIMS_FLEET_SANDBOX_DIR;
  delete process.env.ARTURO_RUNTIME_DATABASE_PATH;
  process.env.ARTURO_EXPORT_OUTPUTS = "0";
  process.env.ARTURO_EXPORT_SIGNED_OFF = "0";

  return CLAIMS_FLEET_SANDBOX_DIR;
}

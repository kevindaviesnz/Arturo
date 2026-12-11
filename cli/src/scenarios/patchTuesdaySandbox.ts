/**
 * Shared sandbox bootstrap for Scenario 054 (Governed Patch Tuesday) CLI entrypoints.
 *
 * Imports ONLY Node built-ins so callers prepare the isolated
 * `cli/.data/patch-tuesday` directory and `process.env` BEFORE dynamically
 * importing `runtimeDatabase` or any SQLite-backed store.
 */

import fs from "node:fs";
import path from "node:path";

const CLI_DIR = path.resolve(__dirname, "../..");

/** Fixed isolated sandbox path under `cli/.data/patch-tuesday` — never touches live user data. */
export const PATCH_TUESDAY_SANDBOX_DIR = path.join(CLI_DIR, ".data", "patch-tuesday");

/**
 * Recreates the isolated `cli/.data/patch-tuesday` sandbox directory and sets
 * Arturo environment variables so all SQLite records and signing keys stay
 * strictly inside the sandbox.
 *
 * Returns:
 * - Absolute path to the prepared sandbox directory.
 *
 * SIDE EFFECT: Deletes and recreates `cli/.data/patch-tuesday` and updates `process.env`.
 */
export function prepareIsolatedPatchTuesdaySandbox(): string {
  fs.rmSync(PATCH_TUESDAY_SANDBOX_DIR, { recursive: true, force: true });
  fs.mkdirSync(PATCH_TUESDAY_SANDBOX_DIR, { recursive: true });

  process.env.ARTURO_DATA_DIRECTORY = PATCH_TUESDAY_SANDBOX_DIR;
  delete process.env.ARTURO_RUNTIME_DATABASE_PATH;
  process.env.ARTURO_EXPORT_OUTPUTS = "0";
  process.env.ARTURO_EXPORT_SIGNED_OFF = "0";

  return PATCH_TUESDAY_SANDBOX_DIR;
}

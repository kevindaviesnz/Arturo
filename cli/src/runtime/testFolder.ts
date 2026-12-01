/**
 * A data folder marked as a test folder (Grace's item 3, trusted-host-dev
 * conditions). The marker is a file holding a random value, not a folder
 * name: a name-only check is the same pattern the bot-folder fence closed.
 *
 * trusted-host-dev is refused on any folder that does not have this marker,
 * in addition to locked work, "no AI" work, a law-practice setting,
 * production, and off-terminal sign-off. The bot isolated marker
 * (.arturo-bot-isolated) is a different fence and does not count here.
 *
 * SIDE EFFECT: Reads or writes the marker file.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { join, resolve } from "node:path";

import { resolveRuntimeDataDirectory } from "../storage/runtimeStoragePaths";

export const TEST_FOLDER_MARKER = ".arturo-test-folder";

/** Writes a marker file with a random value. SIDE EFFECT: Writes one file. */
export function writeTestFolderMarker(folder: string, value = randomBytes(32).toString("hex")): string {
  const path = join(folder, TEST_FOLDER_MARKER);
  writeFileSync(path, value, { encoding: "utf8" });
  return path;
}

/**
 * Whether `folder` (or this process's data directory) is marked as a test
 * folder: the marker exists and is non-empty. Missing, empty or unreadable
 * counts as not a test folder (fail closed).
 *
 * SIDE EFFECT: Reads the file system.
 */
export function isMarkedTestFolder(
  folder: string = resolveRuntimeDataDirectory()
): boolean {
  try {
    const text = readFileSync(join(resolve(folder), TEST_FOLDER_MARKER), "utf8").trim();
    return text.length > 0;
  } catch {
    return false;
  }
}

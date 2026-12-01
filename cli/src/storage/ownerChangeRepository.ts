/**
 * Persistence for a business's change of owner, one signed record per
 * business: the latest request, waiting, cancelled or done (identity fence,
 * THREAT_MODEL item 4). The record that outlives /reset is written outside
 * the data folder by identity/ownerChange.ts; this table is only the working
 * copy.
 *
 * SIDE EFFECT: Reads and writes the runtime database.
 */

import { runtimeDb } from "./runtimeDatabase";

/** SIDE EFFECT: Reads one business's record. */
export function loadOwnerChangeRow(enterpriseId: string): string | undefined {
  const row = runtimeDb
    .prepare("SELECT record_json AS recordJson FROM owner_changes WHERE enterprise_id = ?")
    .get(enterpriseId) as { recordJson: string } | undefined;
  return row?.recordJson;
}

/** SIDE EFFECT: Inserts or replaces one business's record. */
export function saveOwnerChangeRow(enterpriseId: string, recordJson: string): void {
  runtimeDb
    .prepare("INSERT OR REPLACE INTO owner_changes (enterprise_id, record_json) VALUES (?, ?)")
    .run(enterpriseId, recordJson);
}

/** SIDE EFFECT: Deletes every record (tests and /reset; the record outside the data folder stays). */
export function clearPersistedOwnerChanges(): void {
  runtimeDb.prepare("DELETE FROM owner_changes").run();
}

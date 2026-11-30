/**
 * Persistence for the "keep signed records" setting and legal hold, one
 * signed record per business (reset brief final, story 5).
 *
 * SIDE EFFECT: Reads and writes the runtime database.
 */

import { runtimeDb } from "./runtimeDatabase";

/** SIDE EFFECT: Reads one business's setting. */
export function loadKeepSignedRecordsRow(enterpriseId: string): string | undefined {
  const row = runtimeDb
    .prepare("SELECT record_json AS recordJson FROM keep_signed_records WHERE enterprise_id = ?")
    .get(enterpriseId) as { recordJson: string } | undefined;
  return row?.recordJson;
}

/** SIDE EFFECT: Inserts or replaces one business's setting. */
export function saveKeepSignedRecordsRow(enterpriseId: string, recordJson: string): void {
  runtimeDb
    .prepare("INSERT OR REPLACE INTO keep_signed_records (enterprise_id, record_json) VALUES (?, ?)")
    .run(enterpriseId, recordJson);
}

/** SIDE EFFECT: Every stored setting, for the copy. */
export function loadKeepSignedRecordsRows(): string[] {
  const rows = runtimeDb
    .prepare("SELECT record_json AS recordJson FROM keep_signed_records ORDER BY enterprise_id")
    .all() as Array<{ recordJson: string }>;
  return rows.map((row) => row.recordJson);
}

/** SIDE EFFECT: Deletes every setting (tests and /reset). */
export function clearPersistedKeepSignedRecords(): void {
  runtimeDb.prepare("DELETE FROM keep_signed_records").run();
}

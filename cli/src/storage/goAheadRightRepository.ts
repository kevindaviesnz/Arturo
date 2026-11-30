import type { GoAheadRight } from "../identity/companySignIn";
import { runtimeDb } from "./runtimeDatabase";

/**
 * A person's right to give go-aheads, kept apart from their right to sign
 * off work (worker sign-off final, story 2 and section 8 question 1). One
 * signed record per person per business; no record means the right follows
 * the sign-off right, as before.
 */

/** SIDE EFFECT: Reads the runtime SQLite database. */
export function loadGoAheadRight(enterpriseId: string, workerName: string): GoAheadRight | undefined {
  const row = runtimeDb.prepare("SELECT record_json AS recordJson FROM go_ahead_rights WHERE enterprise_id = ? AND worker_name = ?").get(enterpriseId, workerName) as { recordJson: string } | undefined;
  return row ? (JSON.parse(row.recordJson) as GoAheadRight) : undefined;
}

/** SIDE EFFECT: Inserts or replaces one row. */
export function saveGoAheadRight(record: GoAheadRight): void {
  runtimeDb.prepare("INSERT OR REPLACE INTO go_ahead_rights (enterprise_id, worker_name, record_json) VALUES (?, ?, ?)").run(record.enterpriseId, record.workerName, JSON.stringify(record));
}

/** SIDE EFFECT: Deletes every go-ahead right (tests and /reset). */
export function clearPersistedGoAheadRights(): void {
  runtimeDb.prepare("DELETE FROM go_ahead_rights").run();
}

import type { ResultSignOff } from "../runtime/resultSignOff";
import { runtimeDb } from "./runtimeDatabase";

/**
 * AI workers' acceptances, kept apart from people's sign-offs
 * (result_sign_offs). A result can have both: an AI worker's acceptance and,
 * later, a person's sign-off. Only the person's sign-off releases work
 * (worker sign-off final, point 17). One acceptance per Task.
 */

/** SIDE EFFECT: Reads the runtime SQLite database. */
export function loadResultAiAcceptance(jobId: string): ResultSignOff | undefined {
  const row = runtimeDb
    .prepare("SELECT record_json AS recordJson FROM result_ai_acceptances WHERE job_id = ?")
    .get(jobId) as { recordJson: string } | undefined;
  return row ? (JSON.parse(row.recordJson) as ResultSignOff) : undefined;
}

/** Every stored acceptance, oldest first. SIDE EFFECT: Reads the runtime SQLite database. */
export function loadAllResultAiAcceptances(): ResultSignOff[] {
  const rows = runtimeDb
    .prepare("SELECT record_json AS recordJson FROM result_ai_acceptances ORDER BY rowid")
    .all() as Array<{ recordJson: string }>;
  return rows.map((row) => JSON.parse(row.recordJson) as ResultSignOff);
}

/** SIDE EFFECT: Inserts or replaces one row in the runtime SQLite database. */
export function saveResultAiAcceptance(acceptance: ResultSignOff): void {
  runtimeDb
    .prepare("INSERT OR REPLACE INTO result_ai_acceptances (job_id, record_json) VALUES (?, ?)")
    .run(acceptance.jobId, JSON.stringify(acceptance));
}

/** SIDE EFFECT: Deletes every stored acceptance (tests and /reset). */
export function clearPersistedResultAiAcceptances(): void {
  runtimeDb.prepare("DELETE FROM result_ai_acceptances").run();
}

/**
 * Persistence for who may sign off each business function (one signed record
 * per Function) and the owner's grants letting an AI worker accept results
 * (one signed record per Function and AI worker). Worker sign-off final,
 * points 4 and 8.
 *
 * SIDE EFFECT: Reads and writes the runtime database.
 */

import { runtimeDb } from "./runtimeDatabase";

/** SIDE EFFECT: Reads one Function's rule. */
export function loadSignOffRuleRow(functionId: string): string | undefined {
  const row = runtimeDb.prepare("SELECT record_json AS recordJson FROM sign_off_rules WHERE function_id = ?").get(functionId) as { recordJson: string } | undefined;
  return row?.recordJson;
}

/** SIDE EFFECT: Inserts or replaces one Function's rule. */
export function saveSignOffRuleRow(functionId: string, recordJson: string): void {
  runtimeDb.prepare("INSERT OR REPLACE INTO sign_off_rules (function_id, record_json) VALUES (?, ?)").run(functionId, recordJson);
}

/** SIDE EFFECT: Reads one grant. */
export function loadAiSignOffGrantRow(functionId: string, workerId: string): string | undefined {
  const row = runtimeDb.prepare("SELECT record_json AS recordJson FROM ai_sign_off_grants WHERE function_id = ? AND worker_id = ?").get(functionId, workerId) as { recordJson: string } | undefined;
  return row?.recordJson;
}

/** SIDE EFFECT: Every grant for one Function. */
export function loadAiSignOffGrantRows(functionId: string): string[] {
  const rows = runtimeDb.prepare("SELECT record_json AS recordJson FROM ai_sign_off_grants WHERE function_id = ? ORDER BY worker_id").all(functionId) as Array<{ recordJson: string }>;
  return rows.map((row) => row.recordJson);
}

/** SIDE EFFECT: Inserts or replaces one grant. */
export function saveAiSignOffGrantRow(functionId: string, workerId: string, recordJson: string): void {
  runtimeDb.prepare("INSERT OR REPLACE INTO ai_sign_off_grants (function_id, worker_id, record_json) VALUES (?, ?, ?)").run(functionId, workerId, recordJson);
}

/** SIDE EFFECT: Deletes one grant (removing a grant is immediate). */
export function deleteAiSignOffGrantRow(functionId: string, workerId: string): void {
  runtimeDb.prepare("DELETE FROM ai_sign_off_grants WHERE function_id = ? AND worker_id = ?").run(functionId, workerId);
}

/** SIDE EFFECT: Deletes every rule and grant (tests and /reset). */
export function clearPersistedSignOffRules(): void {
  runtimeDb.prepare("DELETE FROM sign_off_rules").run();
  runtimeDb.prepare("DELETE FROM ai_sign_off_grants").run();
}

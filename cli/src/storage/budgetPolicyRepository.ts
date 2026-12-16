/**
 * SQLite persistence repository for HMAC-signed per-business cloud AI spend
 * budget records (`business_budgets`).
 */

import { runtimeDb } from "./runtimeDatabase";

/** Saves one serialized signed business budget record. SIDE EFFECT: Writes SQLite. */
export function saveBusinessBudgetRow(enterpriseId: string, recordJson: string): void {
  runtimeDb
    .prepare(
      `
      INSERT OR REPLACE INTO business_budgets (enterprise_id, record_json)
      VALUES (?, ?)
      `
    )
    .run(enterpriseId, recordJson);
}

/** Loads one serialized business budget record by enterpriseId. SIDE EFFECT: Reads SQLite. */
export function loadBusinessBudgetRow(enterpriseId: string): string | undefined {
  const row = runtimeDb
    .prepare("SELECT record_json FROM business_budgets WHERE enterprise_id = ?")
    .get(enterpriseId) as { record_json: string } | undefined;
  return row?.record_json;
}

/** Lists all persisted business budget rows. SIDE EFFECT: Reads SQLite. */
export function listBusinessBudgetRows(): readonly { readonly enterpriseId: string; readonly recordJson: string }[] {
  const rows = runtimeDb
    .prepare("SELECT enterprise_id, record_json FROM business_budgets ORDER BY enterprise_id ASC")
    .all() as Array<{ enterprise_id: string; record_json: string }>;
  return rows.map((row) => ({
    enterpriseId: row.enterprise_id,
    recordJson: row.record_json,
  }));
}

/** Deletes one business budget row. SIDE EFFECT: Writes SQLite. */
export function deleteBusinessBudgetRow(enterpriseId: string): boolean {
  const result = runtimeDb
    .prepare("DELETE FROM business_budgets WHERE enterprise_id = ?")
    .run(enterpriseId);
  return result.changes > 0;
}

/** Deletes all persisted business budgets (tests and /reset). SIDE EFFECT: Writes SQLite. */
export function clearPersistedBusinessBudgets(): void {
  runtimeDb.prepare("DELETE FROM business_budgets").run();
}

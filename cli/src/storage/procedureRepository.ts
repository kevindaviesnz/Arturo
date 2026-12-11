/**
 * SQLite persistence repository for HMAC-signed, version-immutable Procedures
 * (`proc-<id>@<version>`).
 *
 * Corrupt/malformed JSON rows are returned explicitly as `{ parseError: true }`
 * instead of throwing so integrity checks always fail closed cleanly.
 */

import { runtimeDb } from "./runtimeDatabase";

export type PersistedProcedureEntry<T> = {
  readonly procedureRef: string;
  readonly record?: T;
  readonly parseError?: boolean;
};

function parseProcedureRow<T>(
  procedureRef: string,
  recordJson: string
): PersistedProcedureEntry<T> {
  try {
    return {
      procedureRef,
      record: JSON.parse(recordJson) as T,
    };
  } catch {
    return {
      procedureRef,
      parseError: true,
    };
  }
}

/**
 * Persists one signed Procedure record by its immutable exact-version reference.
 *
 * Params:
 * - procedureRef: Exact immutable reference (`proc-<id>@<version>`).
 * - record: Signed Procedure envelope to persist.
 *
 * SIDE EFFECT: Writes one row to the `procedures` SQLite table.
 */
export function saveProcedureRecord<T>(procedureRef: string, record: T): void {
  runtimeDb
    .prepare(
      `INSERT INTO procedures (procedure_ref, record_json)
       VALUES (?, ?)`
    )
    .run(procedureRef, JSON.stringify(record));
}

/**
 * Checks whether a row already exists for an immutable exact-version reference.
 *
 * Params:
 * - procedureRef: Exact immutable reference (`proc-<id>@<version>`).
 *
 * Returns:
 * - True when a row exists (even if corrupted), preventing silent overwrites.
 *
 * SIDE EFFECT: Reads the `procedures` SQLite table.
 */
export function hasProcedureRecord(procedureRef: string): boolean {
  const row = runtimeDb
    .prepare("SELECT 1 FROM procedures WHERE procedure_ref = ?")
    .get(procedureRef);
  return row !== undefined;
}

/**
 * Loads one persisted Procedure entry without throwing on corrupted JSON.
 *
 * Params:
 * - procedureRef: Exact immutable reference (`proc-<id>@<version>`).
 *
 * Returns:
 * - Parsed entry, `{ procedureRef, parseError: true }` on corruption, or undefined if absent.
 *
 * SIDE EFFECT: Reads the `procedures` SQLite table.
 */
export function loadProcedureEntry<T>(
  procedureRef: string
): PersistedProcedureEntry<T> | undefined {
  const row = runtimeDb
    .prepare("SELECT record_json FROM procedures WHERE procedure_ref = ?")
    .get(procedureRef) as { record_json: string } | undefined;
  if (!row) return undefined;
  return parseProcedureRow<T>(procedureRef, row.record_json);
}

/**
 * Loads one persisted Procedure record by its immutable reference.
 * Returns undefined when not found or when the stored JSON is corrupted.
 *
 * Params:
 * - procedureRef: Exact immutable reference (`proc-<id>@<version>`).
 *
 * Returns:
 * - Parsed persisted record, or undefined.
 *
 * SIDE EFFECT: Reads the `procedures` SQLite table.
 */
export function loadProcedureRecord<T>(procedureRef: string): T | undefined {
  return loadProcedureEntry<T>(procedureRef)?.record;
}

/**
 * Lists all persisted Procedure entries ordered deterministically by reference,
 * preserving corrupted rows as `{ parseError: true }` so callers fail closed.
 *
 * Returns:
 * - Array of persisted Procedure entries.
 *
 * SIDE EFFECT: Reads the `procedures` SQLite table.
 */
export function listProcedureEntries<T>(): PersistedProcedureEntry<T>[] {
  const rows = runtimeDb
    .prepare("SELECT procedure_ref, record_json FROM procedures ORDER BY procedure_ref ASC")
    .all() as Array<{ procedure_ref: string; record_json: string }>;
  return rows.map((row) => parseProcedureRow<T>(row.procedure_ref, row.record_json));
}

/**
 * Deletes every persisted Procedure record (used by `/reset` and tests).
 *
 * SIDE EFFECT: Truncates the `procedures` SQLite table.
 */
export function clearPersistedProcedures(): void {
  runtimeDb.prepare("DELETE FROM procedures").run();
}

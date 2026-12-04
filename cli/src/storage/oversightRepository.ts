import { runtimeDb } from "./runtimeDatabase";

export type PersistedOversightRuleRow = {
  readonly function_id: string;
  readonly record_json: string;
};

export type PersistedOversightStateRow = {
  readonly function_id: string;
  readonly record_json: string;
};

export type PersistedOversightVerdictRow = {
  readonly source_job_id: string;
  readonly function_id: string;
  readonly recorded_at: number;
  readonly record_json: string;
};

export function saveOversightRuleRecord<T>(functionId: string, record: T): void {
  runtimeDb
    .prepare(
      `INSERT INTO function_oversight_rules (function_id, record_json)
       VALUES (?, ?)
       ON CONFLICT(function_id) DO UPDATE SET record_json = excluded.record_json`
    )
    .run(functionId, JSON.stringify(record));
}

export function loadOversightRuleRecord<T>(functionId: string): T | undefined {
  const row = runtimeDb
    .prepare("SELECT record_json FROM function_oversight_rules WHERE function_id = ?")
    .get(functionId) as { record_json: string } | undefined;
  if (!row) return undefined;
  return JSON.parse(row.record_json) as T;
}

export function listOversightRuleRecords<T>(): T[] {
  const rows = runtimeDb
    .prepare("SELECT record_json FROM function_oversight_rules ORDER BY function_id ASC")
    .all() as { record_json: string }[];
  return rows.map((row) => JSON.parse(row.record_json) as T);
}

export function deleteOversightRuleRecord(functionId: string): void {
  runtimeDb.prepare("DELETE FROM function_oversight_rules WHERE function_id = ?").run(functionId);
}

export function saveOversightStateRecord<T>(functionId: string, record: T): void {
  runtimeDb
    .prepare(
      `INSERT INTO function_oversight_state (function_id, record_json)
       VALUES (?, ?)
       ON CONFLICT(function_id) DO UPDATE SET record_json = excluded.record_json`
    )
    .run(functionId, JSON.stringify(record));
}

export function loadOversightStateRecord<T>(functionId: string): T | undefined {
  const row = runtimeDb
    .prepare("SELECT record_json FROM function_oversight_state WHERE function_id = ?")
    .get(functionId) as { record_json: string } | undefined;
  if (!row) return undefined;
  return JSON.parse(row.record_json) as T;
}

export function listOversightStateRecords<T>(): T[] {
  const rows = runtimeDb
    .prepare("SELECT record_json FROM function_oversight_state ORDER BY function_id ASC")
    .all() as { record_json: string }[];
  return rows.map((row) => JSON.parse(row.record_json) as T);
}

export function deleteOversightStateRecord(functionId: string): void {
  runtimeDb.prepare("DELETE FROM function_oversight_state WHERE function_id = ?").run(functionId);
}

export function saveOversightVerdictRecord<T>(
  sourceJobId: string,
  functionId: string,
  recordedAt: number,
  record: T
): boolean {
  const info = runtimeDb
    .prepare(
      `INSERT OR IGNORE INTO function_oversight_verdicts (source_job_id, function_id, recorded_at, record_json)
       VALUES (?, ?, ?, ?)`
    )
    .run(sourceJobId, functionId, recordedAt, JSON.stringify(record));
  return info.changes > 0;
}

export function listOversightVerdictRecordsSince<T>(
  functionId: string,
  sinceTimestamp: number,
  limit = 500
): T[] {
  const rows = runtimeDb
    .prepare(
      `SELECT record_json FROM function_oversight_verdicts
       WHERE function_id = ? AND recorded_at >= ?
       ORDER BY recorded_at ASC, rowid ASC
       LIMIT ?`
    )
    .all(functionId, sinceTimestamp, limit) as { record_json: string }[];
  return rows.map((row) => JSON.parse(row.record_json) as T);
}

export function clearPersistedOversight(): void {
  runtimeDb.prepare("DELETE FROM function_oversight_rules").run();
  runtimeDb.prepare("DELETE FROM function_oversight_state").run();
  runtimeDb.prepare("DELETE FROM function_oversight_verdicts").run();
}

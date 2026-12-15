import { runtimeDb } from "./runtimeDatabase";

export type PersistedPersonSigningKeyRow = {
  readonly keyId: string;
  readonly enterpriseId: string;
  readonly personName: string;
  readonly status: string;
  readonly recordJson: string;
  readonly enrolledAt: number;
};

/** Persists or updates one person signing-key record in SQLite. SIDE EFFECT: Writes SQLite. */
export function savePersonSigningKeyRow(row: PersistedPersonSigningKeyRow): void {
  runtimeDb
    .prepare(
      `
      INSERT OR REPLACE INTO person_signing_keys (
        key_id,
        enterprise_id,
        person_name,
        status,
        record_json,
        enrolled_at
      ) VALUES (?, ?, ?, ?, ?, ?)
      `
    )
    .run(
      row.keyId,
      row.enterpriseId,
      row.personName,
      row.status,
      row.recordJson,
      row.enrolledAt
    );
}

/** Loads one key record by keyId. SIDE EFFECT: Reads SQLite. */
export function loadPersonSigningKeyRow(
  keyId: string
): PersistedPersonSigningKeyRow | undefined {
  const row = runtimeDb
    .prepare(
      `
      SELECT key_id, enterprise_id, person_name, status, record_json, enrolled_at
      FROM person_signing_keys
      WHERE key_id = ?
      `
    )
    .get(keyId) as
    | {
        key_id: string;
        enterprise_id: string;
        person_name: string;
        status: string;
        record_json: string;
        enrolled_at: number;
      }
    | undefined;

  if (!row) return undefined;
  return {
    keyId: row.key_id,
    enterpriseId: row.enterprise_id,
    personName: row.person_name,
    status: row.status,
    recordJson: row.record_json,
    enrolledAt: row.enrolled_at,
  };
}

/** Lists all persisted person signing keys, oldest first. SIDE EFFECT: Reads SQLite. */
export function listPersonSigningKeyRows(
  enterpriseId?: string
): readonly PersistedPersonSigningKeyRow[] {
  const rows = (
    enterpriseId
      ? runtimeDb
          .prepare(
            `
            SELECT key_id, enterprise_id, person_name, status, record_json, enrolled_at
            FROM person_signing_keys
            WHERE enterprise_id = ?
            ORDER BY enrolled_at ASC, key_id ASC
            `
          )
          .all(enterpriseId)
      : runtimeDb
          .prepare(
            `
            SELECT key_id, enterprise_id, person_name, status, record_json, enrolled_at
            FROM person_signing_keys
            ORDER BY enrolled_at ASC, key_id ASC
            `
          )
          .all()
  ) as Array<{
    key_id: string;
    enterprise_id: string;
    person_name: string;
    status: string;
    record_json: string;
    enrolled_at: number;
  }>;

  return rows.map((row) => ({
    keyId: row.key_id,
    enterpriseId: row.enterprise_id,
    personName: row.person_name,
    status: row.status,
    recordJson: row.record_json,
    enrolledAt: row.enrolled_at,
  }));
}

/** Deletes all persisted person signing keys (tests and /reset). SIDE EFFECT: Writes SQLite. */
export function clearPersistedPersonSigningKeys(): void {
  runtimeDb.prepare("DELETE FROM person_signing_keys").run();
}

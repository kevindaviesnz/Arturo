/**
 * Persistence for the owner's recovery code, the email on record used for
 * recovery notices, and a waiting recovery (THREAT_MODEL item 36). The
 * records that outlive /reset are written outside the data folder by
 * identity/ownerRecoveryCode.ts; these tables are only the working copy.
 * /reset clears them, which revokes the live code.
 *
 * SIDE EFFECT: Reads and writes the runtime database.
 */

import { runtimeDb } from "./runtimeDatabase";

/** SIDE EFFECT: Reads one business's recovery-code record. */
export function loadOwnerRecoveryCodeRow(enterpriseId: string): string | undefined {
  const row = runtimeDb
    .prepare("SELECT record_json AS recordJson FROM owner_recovery_codes WHERE enterprise_id = ?")
    .get(enterpriseId) as { recordJson: string } | undefined;
  return row?.recordJson;
}

/** SIDE EFFECT: Inserts or replaces one business's recovery-code record. */
export function saveOwnerRecoveryCodeRow(enterpriseId: string, recordJson: string): void {
  runtimeDb
    .prepare("INSERT OR REPLACE INTO owner_recovery_codes (enterprise_id, record_json) VALUES (?, ?)")
    .run(enterpriseId, recordJson);
}

/** SIDE EFFECT: Reads one business's waiting recovery. */
export function loadOwnerRecoveryRow(enterpriseId: string): string | undefined {
  const row = runtimeDb
    .prepare("SELECT record_json AS recordJson FROM owner_recoveries WHERE enterprise_id = ?")
    .get(enterpriseId) as { recordJson: string } | undefined;
  return row?.recordJson;
}

/** SIDE EFFECT: Inserts or replaces one business's waiting recovery. */
export function saveOwnerRecoveryRow(enterpriseId: string, recordJson: string): void {
  runtimeDb
    .prepare("INSERT OR REPLACE INTO owner_recoveries (enterprise_id, record_json) VALUES (?, ?)")
    .run(enterpriseId, recordJson);
}

/** SIDE EFFECT: Reads one business's owner-email record. */
export function loadOwnerEmailRow(enterpriseId: string): string | undefined {
  const row = runtimeDb
    .prepare("SELECT record_json AS recordJson FROM owner_emails WHERE enterprise_id = ?")
    .get(enterpriseId) as { recordJson: string } | undefined;
  return row?.recordJson;
}

/** SIDE EFFECT: Inserts or replaces one business's owner-email record. */
export function saveOwnerEmailRow(enterpriseId: string, recordJson: string): void {
  runtimeDb
    .prepare("INSERT OR REPLACE INTO owner_emails (enterprise_id, record_json) VALUES (?, ?)")
    .run(enterpriseId, recordJson);
}

/** SIDE EFFECT: Deletes every recovery-code, recovery and owner-email record (tests and /reset). */
export function clearPersistedOwnerRecovery(): void {
  runtimeDb.prepare("DELETE FROM owner_recovery_codes").run();
  runtimeDb.prepare("DELETE FROM owner_recoveries").run();
  runtimeDb.prepare("DELETE FROM owner_emails").run();
}

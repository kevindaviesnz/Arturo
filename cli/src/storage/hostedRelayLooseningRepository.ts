/**
 * Persistence for a business's hosted-relay loosening, one signed record
 * per business: the latest request, waiting, cancelled, on or off
 * (THREAT_MODEL item 28). The record that outlives /reset is written
 * outside the data folder by offterminal/hostedRelayLoosening.ts; this
 * table is only the working copy.
 *
 * SIDE EFFECT: Reads and writes the runtime database.
 */

import { runtimeDb } from "./runtimeDatabase";

/** SIDE EFFECT: Reads one business's record. */
export function loadHostedRelayLooseningRow(enterpriseId: string): string | undefined {
  const row = runtimeDb
    .prepare("SELECT record_json AS recordJson FROM hosted_relay_loosening WHERE enterprise_id = ?")
    .get(enterpriseId) as { recordJson: string } | undefined;
  return row?.recordJson;
}

/** SIDE EFFECT: Inserts or replaces one business's record. */
export function saveHostedRelayLooseningRow(enterpriseId: string, recordJson: string): void {
  runtimeDb
    .prepare("INSERT OR REPLACE INTO hosted_relay_loosening (enterprise_id, record_json) VALUES (?, ?)")
    .run(enterpriseId, recordJson);
}

/** SIDE EFFECT: Deletes every record (tests and /reset; the record outside the data folder stays). */
export function clearPersistedHostedRelayLoosening(): void {
  runtimeDb.prepare("DELETE FROM hosted_relay_loosening").run();
}

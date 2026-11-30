import { runtimeDb } from "./runtimeDatabase";

/**
 * When AI acceptances were last shown at this terminal, for the quiet
 * session line "4 results were accepted by AI workers since you last
 * looked." (worker sign-off final, story 9). Not a signed record: it only
 * decides what the line counts from.
 */

/** SIDE EFFECT: Reads the runtime SQLite database. */
export function loadAiAcceptanceSeenAt(scope: string): number | undefined {
  const row = runtimeDb.prepare("SELECT seen_at AS seenAt FROM ai_acceptance_seen WHERE scope = ?").get(scope) as { seenAt: number } | undefined;
  return row?.seenAt;
}

/** SIDE EFFECT: Inserts or replaces one row. */
export function saveAiAcceptanceSeenAt(scope: string, seenAt: number): void {
  runtimeDb.prepare("INSERT OR REPLACE INTO ai_acceptance_seen (scope, seen_at) VALUES (?, ?)").run(scope, seenAt);
}

/** SIDE EFFECT: Deletes every row (tests and /reset). */
export function clearAiAcceptanceSeen(): void {
  runtimeDb.prepare("DELETE FROM ai_acceptance_seen").run();
}

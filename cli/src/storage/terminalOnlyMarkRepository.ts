import { runtimeDb } from "./runtimeDatabase";

/**
 * The "sign off at the terminal only" marks (off-terminal sign-off final;
 * worker sign-off final, story 5). One signed record per business, kind
 * (a Function or a work type) and target. Stored as text so that a record
 * that will not parse still fails closed in business/terminalOnlyMark.ts.
 */

export type TerminalOnlyMarkKind = "function" | "work-type";

/** SIDE EFFECT: Reads the runtime SQLite database. */
export function loadTerminalOnlyMarkRow(enterpriseId: string, kind: TerminalOnlyMarkKind, target: string): string | undefined {
  const row = runtimeDb.prepare("SELECT record_json AS recordJson FROM terminal_only_marks WHERE enterprise_id = ? AND kind = ? AND target = ?").get(enterpriseId, kind, target) as { recordJson: string } | undefined;
  return row?.recordJson;
}

/** SIDE EFFECT: Reads the runtime SQLite database. */
export function listTerminalOnlyMarkRows(enterpriseId: string): Array<{ readonly kind: TerminalOnlyMarkKind; readonly target: string; readonly recordJson: string }> {
  return runtimeDb.prepare("SELECT kind, target, record_json AS recordJson FROM terminal_only_marks WHERE enterprise_id = ? ORDER BY kind, target").all(enterpriseId) as Array<{ kind: TerminalOnlyMarkKind; target: string; recordJson: string }>;
}

/** SIDE EFFECT: Inserts or replaces one row. */
export function saveTerminalOnlyMarkRow(enterpriseId: string, kind: TerminalOnlyMarkKind, target: string, recordJson: string): void {
  runtimeDb.prepare("INSERT OR REPLACE INTO terminal_only_marks (enterprise_id, kind, target, record_json) VALUES (?, ?, ?, ?)").run(enterpriseId, kind, target, recordJson);
}

/** SIDE EFFECT: Deletes every mark (tests and /reset). */
export function clearPersistedTerminalOnlyMarks(): void {
  runtimeDb.prepare("DELETE FROM terminal_only_marks").run();
}

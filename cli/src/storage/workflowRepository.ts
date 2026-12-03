import type { Workflow } from "../control/workflows";
import { runtimeDb } from "./runtimeDatabase";

/** SIDE EFFECT: Reads one saved Workflow from SQLite. */
export function loadSavedWorkflow(name: string): Workflow | undefined {
  const row = runtimeDb
    .prepare("SELECT record_json AS recordJson FROM saved_workflows WHERE name = ?")
    .get(name) as { recordJson: string } | undefined;
  return row ? (JSON.parse(row.recordJson) as Workflow) : undefined;
}

/** SIDE EFFECT: Reads all saved Workflows from SQLite. */
export function loadSavedWorkflows(): Workflow[] {
  const rows = runtimeDb
    .prepare("SELECT record_json AS recordJson FROM saved_workflows ORDER BY rowid ASC")
    .all() as Array<{ recordJson: string }>;
  return rows.map((row) => JSON.parse(row.recordJson) as Workflow);
}

/** SIDE EFFECT: Inserts or replaces one saved Workflow in SQLite. */
export function savePersistedWorkflow(workflow: Workflow): void {
  runtimeDb
    .prepare("INSERT OR REPLACE INTO saved_workflows (name, record_json) VALUES (?, ?)")
    .run(workflow.name, JSON.stringify(workflow));
}

/** SIDE EFFECT: Deletes all saved Workflows from SQLite. */
export function clearPersistedWorkflows(): void {
  runtimeDb.prepare("DELETE FROM saved_workflows").run();
}

import type { TaskAuthorRecord } from "../runtime/taskAuthor";
import { runtimeDb } from "./runtimeDatabase";

/**
 * SIDE EFFECT: Reads the runtime SQLite database.
 */
export function loadTaskAuthor(jobId: string): TaskAuthorRecord | undefined {
  const row = runtimeDb
    .prepare("SELECT record_json AS recordJson FROM task_authors WHERE job_id = ?")
    .get(jobId) as { recordJson: string } | undefined;
  return row ? (JSON.parse(row.recordJson) as TaskAuthorRecord) : undefined;
}

/**
 * SIDE EFFECT: Inserts or replaces one row in the runtime SQLite database.
 */
export function saveTaskAuthor(record: TaskAuthorRecord): void {
  runtimeDb
    .prepare("INSERT OR REPLACE INTO task_authors (job_id, record_json) VALUES (?, ?)")
    .run(record.jobId, JSON.stringify(record));
}

/**
 * SIDE EFFECT: Deletes every stored task author.
 */
export function clearTaskAuthors(): void {
  runtimeDb.prepare("DELETE FROM task_authors").run();
}

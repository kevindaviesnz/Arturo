/**
 * SQLite persistence repository for deterministic MCP write idempotency keys
 * (`mcp_write_executions`).
 *
 * Security invariant:
 * - `reserveMcpWriteExecution` uses an atomic `INSERT OR IGNORE` against the
 *   `idempotency_key` primary key BEFORE outbound HTTPS I/O so retries,
 *   replays, or concurrent workers can never execute the same approved external
 *   MCP write twice.
 */

import { runtimeDb } from "./runtimeDatabase";

export type McpWriteExecutionStatus =
  | "reserved"
  | "completed"
  | "remote_error"
  | "transport_failed";

export type PersistedMcpWriteExecution = {
  readonly idempotencyKey: string;
  readonly enterpriseId: string;
  readonly jobId: string;
  readonly procedureRef: string | null;
  readonly stepIndex: number;
  readonly serverName: string;
  readonly toolName: string;
  readonly pinnedSha256: string;
  readonly jobContentHash: string;
  readonly approvedBy: string;
  readonly personalKeyId: string | null;
  readonly status: McpWriteExecutionStatus;
  readonly executedAt: number;
};

type RawRow = {
  idempotency_key: string;
  enterprise_id: string;
  job_id: string;
  procedure_ref: string | null;
  step_index: number;
  server_name: string;
  tool_name: string;
  pinned_sha256: string;
  job_content_hash: string;
  approved_by: string;
  personal_key_id: string | null;
  status: McpWriteExecutionStatus;
  executed_at: number;
};

function mapRow(row: RawRow): PersistedMcpWriteExecution {
  return {
    idempotencyKey: row.idempotency_key,
    enterpriseId: row.enterprise_id,
    jobId: row.job_id,
    procedureRef: row.procedure_ref,
    stepIndex: row.step_index,
    serverName: row.server_name,
    toolName: row.tool_name,
    pinnedSha256: row.pinned_sha256,
    jobContentHash: row.job_content_hash,
    approvedBy: row.approved_by,
    personalKeyId: row.personal_key_id,
    status: row.status,
    executedAt: row.executed_at,
  };
}

/** Looks up one reserved/completed MCP write execution by idempotency key. SIDE EFFECT: Reads SQLite. */
export function getMcpWriteExecution(
  idempotencyKey: string
): PersistedMcpWriteExecution | undefined {
  const row = runtimeDb
    .prepare(
      `
      SELECT idempotency_key, enterprise_id, job_id, procedure_ref, step_index,
             server_name, tool_name, pinned_sha256, job_content_hash,
             approved_by, personal_key_id, status, executed_at
      FROM mcp_write_executions
      WHERE idempotency_key = ?
      `
    )
    .get(idempotencyKey) as RawRow | undefined;
  return row ? mapRow(row) : undefined;
}

/**
 * Atomically reserves one MCP write execution key in SQLite BEFORE network I/O.
 * Returns `{ reserved: true }` only for the very first caller; any retry or
 * duplicate receives `{ reserved: false, existing }`.
 *
 * SIDE EFFECT: Writes SQLite.
 */
export function reserveMcpWriteExecution(
  row: Omit<PersistedMcpWriteExecution, "status">
):
  | { readonly reserved: true }
  | { readonly reserved: false; readonly existing: PersistedMcpWriteExecution } {
  const result = runtimeDb
    .prepare(
      `
      INSERT OR IGNORE INTO mcp_write_executions (
        idempotency_key,
        enterprise_id,
        job_id,
        procedure_ref,
        step_index,
        server_name,
        tool_name,
        pinned_sha256,
        job_content_hash,
        approved_by,
        personal_key_id,
        status,
        executed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'reserved', ?)
      `
    )
    .run(
      row.idempotencyKey,
      row.enterpriseId,
      row.jobId,
      row.procedureRef,
      row.stepIndex,
      row.serverName,
      row.toolName,
      row.pinnedSha256,
      row.jobContentHash,
      row.approvedBy,
      row.personalKeyId,
      row.executedAt
    );

  if (result.changes === 1) {
    return { reserved: true };
  }
  const existingByKey = getMcpWriteExecution(row.idempotencyKey);
  if (existingByKey) {
    return { reserved: false, existing: existingByKey };
  }
  const existingByJobStep = runtimeDb
    .prepare(
      `
      SELECT idempotency_key, enterprise_id, job_id, procedure_ref, step_index,
             server_name, tool_name, pinned_sha256, job_content_hash,
             approved_by, personal_key_id, status, executed_at
      FROM mcp_write_executions
      WHERE job_id = ? AND step_index = ? AND server_name = ? AND tool_name = ?
      `
    )
    .get(row.jobId, row.stepIndex, row.serverName, row.toolName) as RawRow | undefined;
  return {
    reserved: false,
    existing: existingByJobStep ? mapRow(existingByJobStep) : { ...row, status: "reserved" },
  };
}

/** Updates the final outcome status for a reserved MCP write execution. SIDE EFFECT: Writes SQLite. */
export function updateMcpWriteExecutionStatus(
  idempotencyKey: string,
  status: Exclude<McpWriteExecutionStatus, "reserved">
): void {
  runtimeDb
    .prepare(
      `
      UPDATE mcp_write_executions
      SET status = ?
      WHERE idempotency_key = ?
      `
    )
    .run(status, idempotencyKey);
}

/** Lists all recorded MCP write executions for one Job. SIDE EFFECT: Reads SQLite. */
export function listMcpWriteExecutionsForJob(
  jobId: string
): readonly PersistedMcpWriteExecution[] {
  const rows = runtimeDb
    .prepare(
      `
      SELECT idempotency_key, enterprise_id, job_id, procedure_ref, step_index,
             server_name, tool_name, pinned_sha256, job_content_hash,
             approved_by, personal_key_id, status, executed_at
      FROM mcp_write_executions
      WHERE job_id = ?
      ORDER BY executed_at ASC, step_index ASC
      `
    )
    .all(jobId) as RawRow[];
  return rows.map(mapRow);
}

/** Deletes all persisted MCP write execution records (tests and /reset). SIDE EFFECT: Writes SQLite. */
export function clearPersistedMcpWriteExecutions(): void {
  runtimeDb.prepare("DELETE FROM mcp_write_executions").run();
}

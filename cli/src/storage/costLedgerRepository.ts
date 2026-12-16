/**
 * SQLite persistence repository for `llm_usage_ledger` rows attributing token
 * counts and estimated USD spend to Enterprises and Jobs.
 */

import { runtimeDb } from "./runtimeDatabase";

export type PersistedLlmUsageRow = {
  readonly id: string;
  readonly enterpriseId: string | null;
  readonly jobId: string | null;
  readonly provider: string;
  readonly model: string;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly estimatedCostUsd: number;
  readonly pricingSource: string;
  readonly createdAt: number;
};

/** Inserts one LLM usage record into SQLite. SIDE EFFECT: Writes SQLite. */
export function insertLlmUsageRow(row: PersistedLlmUsageRow): void {
  runtimeDb
    .prepare(
      `
      INSERT INTO llm_usage_ledger (
        id,
        enterprise_id,
        job_id,
        provider,
        model,
        input_tokens,
        output_tokens,
        estimated_cost_usd,
        pricing_source,
        created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `
    )
    .run(
      row.id,
      row.enterpriseId,
      row.jobId,
      row.provider,
      row.model,
      row.inputTokens,
      row.outputTokens,
      row.estimatedCostUsd,
      row.pricingSource,
      row.createdAt
    );
}

type RawRow = {
  id: string;
  enterprise_id: string | null;
  job_id: string | null;
  provider: string;
  model: string;
  input_tokens: number;
  output_tokens: number;
  estimated_cost_usd: number;
  pricing_source: string;
  created_at: number;
};

function mapRow(row: RawRow): PersistedLlmUsageRow {
  return {
    id: row.id,
    enterpriseId: row.enterprise_id,
    jobId: row.job_id,
    provider: row.provider,
    model: row.model,
    inputTokens: row.input_tokens,
    outputTokens: row.output_tokens,
    estimatedCostUsd: row.estimated_cost_usd,
    pricingSource: row.pricing_source,
    createdAt: row.created_at,
  };
}

/** Lists usage rows for one Enterprise from `sinceMs` onward. SIDE EFFECT: Reads SQLite. */
export function listLlmUsageRowsForEnterpriseSince(
  enterpriseId: string,
  sinceMs: number
): readonly PersistedLlmUsageRow[] {
  const rows = runtimeDb
    .prepare(
      `
      SELECT id, enterprise_id, job_id, provider, model, input_tokens, output_tokens,
             estimated_cost_usd, pricing_source, created_at
      FROM llm_usage_ledger
      WHERE enterprise_id = ? AND created_at >= ?
      ORDER BY created_at ASC, id ASC
      `
    )
    .all(enterpriseId, sinceMs) as RawRow[];
  return rows.map(mapRow);
}

/** Lists usage rows recorded for one Job/Task. SIDE EFFECT: Reads SQLite. */
export function listLlmUsageRowsForJob(
  jobId: string
): readonly PersistedLlmUsageRow[] {
  const rows = runtimeDb
    .prepare(
      `
      SELECT id, enterprise_id, job_id, provider, model, input_tokens, output_tokens,
             estimated_cost_usd, pricing_source, created_at
      FROM llm_usage_ledger
      WHERE job_id = ?
      ORDER BY created_at ASC, id ASC
      `
    )
    .all(jobId) as RawRow[];
  return rows.map(mapRow);
}

/** Deletes all persisted LLM usage rows (tests and /reset). SIDE EFFECT: Writes SQLite. */
export function clearPersistedLlmUsage(): void {
  runtimeDb.prepare("DELETE FROM llm_usage_ledger").run();
}

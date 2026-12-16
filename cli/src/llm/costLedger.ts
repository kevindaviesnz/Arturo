/**
 * Persistent SQLite ledger attributing model calls, tokens, and honest
 * estimated USD spend to Enterprises and Tasks (`jobId`).
 */

import crypto from "node:crypto";

import {
  clearPersistedLlmUsage,
  insertLlmUsageRow,
  listLlmUsageRowsForEnterpriseSince,
  listLlmUsageRowsForJob,
  type PersistedLlmUsageRow,
} from "../storage/costLedgerRepository";
import {
  estimateCallCostUsd,
  estimateTokensFromText,
  formatEstimatedUsd,
  type PricingSource,
} from "./modelPricing";

export type EnterpriseCloudSpendSummary = {
  readonly enterpriseId: string;
  readonly todayUsd: number;
  readonly monthUsd: number;
  readonly todayTokens: number;
  readonly monthTokens: number;
  readonly todayCalls: number;
  readonly monthCalls: number;
};

export type JobSpendSummary = {
  readonly jobId: string;
  readonly callCount: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly totalTokens: number;
  readonly estimatedCostUsd: number;
  readonly provider: string;
  readonly model: string;
  readonly isLocalOnly: boolean;
};

function startOfLocalDayMs(nowMs: number): number {
  const d = new Date(nowMs);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function startOfLocalMonthMs(nowMs: number): number {
  const d = new Date(nowMs);
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
}

/**
 * Records one completed LLM call into the persistent SQLite cost ledger.
 * Uses exact provider token counts when available, falling back cleanly to
 * conservative character-based estimates (`estimated-chars`).
 *
 * SIDE EFFECT: Writes one row to `llm_usage_ledger` in SQLite.
 */
export function recordLlmCallCost(input: {
  readonly enterpriseId?: string;
  readonly jobId?: string;
  readonly provider: string;
  readonly model: string;
  readonly prompt?: string;
  readonly responseText?: string;
  readonly inputTokens?: number;
  readonly outputTokens?: number;
  readonly createdAt?: number;
}): PersistedLlmUsageRow {
  const hasProviderUsage =
    typeof input.inputTokens === "number" &&
    Number.isFinite(input.inputTokens) &&
    input.inputTokens >= 0 &&
    typeof input.outputTokens === "number" &&
    Number.isFinite(input.outputTokens) &&
    input.outputTokens >= 0 &&
    (input.inputTokens > 0 || input.outputTokens > 0);

  const inputTokens = hasProviderUsage
    ? Math.floor(input.inputTokens!)
    : estimateTokensFromText(input.prompt ?? "");
  const outputTokens = hasProviderUsage
    ? Math.floor(input.outputTokens!)
    : estimateTokensFromText(input.responseText ?? "");

  const { estimatedCostUsd, pricingSource } = estimateCallCostUsd({
    provider: input.provider,
    model: input.model,
    inputTokens,
    outputTokens,
  });

  const resolvedSource: string =
    pricingSource === "local-free"
      ? "local-free"
      : hasProviderUsage
        ? pricingSource
        : `${pricingSource}+estimated-chars`;

  const row: PersistedLlmUsageRow = {
    id: `usage-${crypto.randomUUID()}`,
    enterpriseId: input.enterpriseId?.trim() || null,
    jobId: input.jobId?.trim() || null,
    provider: input.provider.trim().toLowerCase(),
    model: input.model.trim(),
    inputTokens,
    outputTokens,
    estimatedCostUsd,
    pricingSource: resolvedSource,
    createdAt: input.createdAt ?? Date.now(),
  };

  insertLlmUsageRow(row);
  return row;
}

/**
 * Summarizes paid cloud spend (excluding free local Ollama calls) for one
 * Enterprise over the current local day and calendar month.
 *
 * SIDE EFFECT: Reads `llm_usage_ledger` in SQLite.
 */
export function summarizeEnterpriseCloudSpend(
  enterpriseId: string,
  nowMs: number = Date.now()
): EnterpriseCloudSpendSummary {
  const dayStart = startOfLocalDayMs(nowMs);
  const monthStart = startOfLocalMonthMs(nowMs);
  const rows = listLlmUsageRowsForEnterpriseSince(enterpriseId, monthStart);

  let todayUsd = 0;
  let monthUsd = 0;
  let todayTokens = 0;
  let monthTokens = 0;
  let todayCalls = 0;
  let monthCalls = 0;

  for (const row of rows) {
    if (row.provider === "ollama") continue;
    if (row.createdAt > nowMs) continue;
    monthUsd += row.estimatedCostUsd;
    monthTokens += row.inputTokens + row.outputTokens;
    monthCalls += 1;
    if (row.createdAt >= dayStart) {
      todayUsd += row.estimatedCostUsd;
      todayTokens += row.inputTokens + row.outputTokens;
      todayCalls += 1;
    }
  }

  return {
    enterpriseId,
    todayUsd: Math.round(todayUsd * 1_000_000) / 1_000_000,
    monthUsd: Math.round(monthUsd * 1_000_000) / 1_000_000,
    todayTokens,
    monthTokens,
    todayCalls,
    monthCalls,
  };
}

/**
 * Summarizes recorded model spend for one Task (`jobId`) for `/task inspect`.
 *
 * SIDE EFFECT: Reads `llm_usage_ledger` in SQLite.
 */
export function summarizeJobSpend(jobId: string): JobSpendSummary | undefined {
  const rows = listLlmUsageRowsForJob(jobId);
  if (rows.length === 0) return undefined;

  let inputTokens = 0;
  let outputTokens = 0;
  let estimatedCostUsd = 0;
  let isLocalOnly = true;
  let lastProvider = rows[0]!.provider;
  let lastModel = rows[0]!.model;

  for (const row of rows) {
    inputTokens += row.inputTokens;
    outputTokens += row.outputTokens;
    estimatedCostUsd += row.estimatedCostUsd;
    if (row.provider !== "ollama") {
      isLocalOnly = false;
      lastProvider = row.provider;
      lastModel = row.model;
    }
  }

  return {
    jobId,
    callCount: rows.length,
    inputTokens,
    outputTokens,
    totalTokens: inputTokens + outputTokens,
    estimatedCostUsd: Math.round(estimatedCostUsd * 1_000_000) / 1_000_000,
    provider: lastProvider,
    model: lastModel,
    isLocalOnly,
  };
}

/**
 * Formats the single plain-English `Estimated cost` line for `/task inspect`
 * matching 02-UX-SPEC.md Recommendation 2.
 *
 * PURE: No side effects.
 */
export function formatJobSpendInspectLine(summary: JobSpendSummary): string {
  if (summary.isLocalOnly) {
    return `$0.00 (local model on this computer · ${summary.totalTokens.toLocaleString("en-US")} tokens)`;
  }
  const formatted = formatEstimatedUsd(summary.estimatedCostUsd, false);
  return `${formatted} (${summary.totalTokens.toLocaleString("en-US")} tokens via ${summary.model} — estimate only)`;
}

/** Clears all persisted LLM usage records (tests and /reset). SIDE EFFECT: Writes SQLite. */
export function clearCostLedger(): void {
  clearPersistedLlmUsage();
}

export type { PricingSource };

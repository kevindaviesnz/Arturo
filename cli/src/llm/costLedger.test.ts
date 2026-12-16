import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  clearCostLedger,
  formatJobSpendInspectLine,
  recordLlmCallCost,
  summarizeEnterpriseCloudSpend,
  summarizeJobSpend,
} from "./costLedger";

describe("costLedger", () => {
  beforeEach(() => {
    clearCostLedger();
  });

  afterEach(() => {
    clearCostLedger();
  });

  it("persists per-Task usage and aggregates cloud daily/monthly spend while excluding local Ollama", () => {
    const now = new Date(2026, 11, 16, 14, 0, 0).getTime();
    const yesterday = new Date(2026, 11, 15, 10, 0, 0).getTime();
    const lastMonth = new Date(2026, 10, 20, 10, 0, 0).getTime();

    // Last month call -> excluded from current month & day
    recordLlmCallCost({
      enterpriseId: "enterprise-1",
      jobId: "task-old",
      provider: "openai",
      model: "gpt-4o",
      inputTokens: 1_000_000,
      outputTokens: 0,
      createdAt: lastMonth,
    });

    // Yesterday call (same month) -> counted in monthUsd, NOT todayUsd
    recordLlmCallCost({
      enterpriseId: "enterprise-1",
      jobId: "task-yesterday",
      provider: "anthropic",
      model: "claude-sonnet-5",
      inputTokens: 1_000_000,
      outputTokens: 0,
      createdAt: yesterday,
    });

    // Today cloud call -> counted in both todayUsd and monthUsd
    recordLlmCallCost({
      enterpriseId: "enterprise-1",
      jobId: "task-today",
      provider: "anthropic",
      model: "claude-sonnet-5",
      inputTokens: 100_000,
      outputTokens: 10_000,
      createdAt: now,
    });

    // Today local Ollama call -> $0.00 and excluded from cloud spend totals
    recordLlmCallCost({
      enterpriseId: "enterprise-1",
      jobId: "task-local",
      provider: "ollama",
      model: "qwen2.5:14b",
      inputTokens: 50_000,
      outputTokens: 10_000,
      createdAt: now,
    });

    const summary = summarizeEnterpriseCloudSpend("enterprise-1", now);
    expect(summary.todayCalls).toBe(1);
    expect(summary.monthCalls).toBe(2);
    expect(summary.todayUsd).toBeCloseTo(0.45, 4);
    expect(summary.monthUsd).toBeCloseTo(3.45, 4);

    const cloudJob = summarizeJobSpend("task-today");
    expect(cloudJob?.isLocalOnly).toBe(false);
    expect(cloudJob?.totalTokens).toBe(110_000);
    expect(formatJobSpendInspectLine(cloudJob!)).toContain("$0.45");
    expect(formatJobSpendInspectLine(cloudJob!)).toContain("estimate only");

    const localJob = summarizeJobSpend("task-local");
    expect(localJob?.isLocalOnly).toBe(true);
    expect(formatJobSpendInspectLine(localJob!)).toContain("$0.00 (local model on this computer");
  });

  it("falls back to conservative char estimates when provider token counts are absent", () => {
    const row = recordLlmCallCost({
      enterpriseId: "enterprise-1",
      jobId: "task-fallback",
      provider: "gemini",
      model: "gemini-2.5-flash",
      prompt: "x".repeat(400),
      responseText: "y".repeat(200),
    });

    expect(row.inputTokens).toBe(100);
    expect(row.outputTokens).toBe(50);
    expect(row.pricingSource).toContain("estimated-chars");
    expect(row.estimatedCostUsd).toBeGreaterThan(0);
  });
});

import { describe, expect, it } from "vitest";

import {
  estimateCallCostUsd,
  estimatePreCallCostUsd,
  estimateTokensFromText,
  formatEstimatedUsd,
  resolveModelPricing,
} from "./modelPricing";

describe("modelPricing", () => {
  it("treats local Ollama models as $0.00 free", () => {
    const resolved = resolveModelPricing("ollama", "qwen2.5:14b");
    expect(resolved.source).toBe("local-free");
    expect(resolved.rate).toEqual({ inputPerMillionUsd: 0, outputPerMillionUsd: 0 });

    const call = estimateCallCostUsd({
      provider: "ollama",
      model: "qwen2.5:14b",
      inputTokens: 10_000,
      outputTokens: 5_000,
    });
    expect(call.estimatedCostUsd).toBe(0);
    expect(formatEstimatedUsd(call.estimatedCostUsd, true)).toBe("$0.00");
  });

  it("estimates known catalog cloud models and uses conservative fallback for unknown cloud models", () => {
    const sonnet = estimateCallCostUsd({
      provider: "anthropic",
      model: "claude-sonnet-5",
      inputTokens: 1_000_000,
      outputTokens: 1_000_000,
    });
    expect(sonnet.pricingSource).toBe("catalog-estimate");
    expect(sonnet.estimatedCostUsd).toBe(18);

    const unknown = estimateCallCostUsd({
      provider: "openai",
      model: "custom-future-model",
      inputTokens: 1_000_000,
      outputTokens: 0,
    });
    expect(unknown.pricingSource).toBe("conservative-fallback");
    expect(unknown.estimatedCostUsd).toBe(5);
  });

  it("honours ARTURO_MODEL_PRICING_JSON overrides", () => {
    const overridden = estimateCallCostUsd(
      {
        provider: "openai",
        model: "gpt-4o-mini",
        inputTokens: 1_000_000,
        outputTokens: 0,
      },
      {
        ARTURO_MODEL_PRICING_JSON: JSON.stringify({
          "openai:gpt-4o-mini": { inputPerMillionUsd: 2, outputPerMillionUsd: 8 },
        }),
      }
    );
    expect(overridden.pricingSource).toBe("env-override");
    expect(overridden.estimatedCostUsd).toBe(2);
  });

  it("formats tiny non-zero cloud costs as <$0.01 instead of $0.00", () => {
    expect(formatEstimatedUsd(0.0004)).toBe("<$0.01");
    expect(formatEstimatedUsd(0.005)).toBe("$0.01");
    expect(formatEstimatedUsd(1.423)).toBe("$1.42");
    expect(estimateTokensFromText("abcd".repeat(100))).toBe(100);
    expect(
      estimatePreCallCostUsd({
        provider: "gemini",
        model: "gemini-2.5-flash",
        prompt: "Draft a brief client letter.",
      }).estimatedCostUsd
    ).toBeGreaterThan(0);
  });
});

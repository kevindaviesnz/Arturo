/**
 * Transparent local pricing estimates for Arturo's supported LLM providers.
 *
 * All cloud USD figures are local catalog estimates — never official provider
 * invoices. Local Ollama calls always estimate to $0.00. Operators can override
 * per-model rates via `ARTURO_MODEL_PRICING_JSON` (JSON object mapping
 * `"provider:model"` or `"model"` to `{ inputPerMillionUsd, outputPerMillionUsd }`).
 */

export type ModelPricingRate = {
  readonly inputPerMillionUsd: number;
  readonly outputPerMillionUsd: number;
};

export type PricingSource =
  | "local-free"
  | "env-override"
  | "catalog-estimate"
  | "conservative-fallback";

const BUILT_IN_CLOUD_RATES: Readonly<Record<string, ModelPricingRate>> = {
  // Anthropic Claude
  "claude-haiku-4-5": { inputPerMillionUsd: 0.8, outputPerMillionUsd: 4.0 },
  "claude-sonnet-5": { inputPerMillionUsd: 3.0, outputPerMillionUsd: 15.0 },
  "claude-opus-4-8": { inputPerMillionUsd: 15.0, outputPerMillionUsd: 75.0 },
  // OpenAI GPT
  "gpt-4o-mini": { inputPerMillionUsd: 0.15, outputPerMillionUsd: 0.6 },
  "gpt-4o": { inputPerMillionUsd: 2.5, outputPerMillionUsd: 10.0 },
  // Google Gemini
  "gemini-2.5-flash": { inputPerMillionUsd: 0.3, outputPerMillionUsd: 2.5 },
  "gemini-2.5-pro": { inputPerMillionUsd: 1.25, outputPerMillionUsd: 10.0 },
};

/** Conservative fallback rate when an operator enters a custom unlisted cloud model. */
const CONSERVATIVE_CLOUD_FALLBACK: ModelPricingRate = {
  inputPerMillionUsd: 5.0,
  outputPerMillionUsd: 15.0,
};

function parseEnvPricingOverrides(
  env: Readonly<Record<string, string | undefined>> = process.env
): Readonly<Record<string, ModelPricingRate>> {
  const raw = env.ARTURO_MODEL_PRICING_JSON?.trim();
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return {};
    const valid: Record<string, ModelPricingRate> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (!value || typeof value !== "object") continue;
      const candidate = value as Record<string, unknown>;
      const inputRate = Number(candidate.inputPerMillionUsd);
      const outputRate = Number(candidate.outputPerMillionUsd);
      if (
        Number.isFinite(inputRate) &&
        inputRate >= 0 &&
        Number.isFinite(outputRate) &&
        outputRate >= 0
      ) {
        valid[key.trim().toLowerCase()] = {
          inputPerMillionUsd: inputRate,
          outputPerMillionUsd: outputRate,
        };
      }
    }
    return valid;
  } catch {
    return {};
  }
}

/**
 * Resolves the USD-per-1M-token estimate for one provider/model pair.
 *
 * @param provider Provider name (`ollama`, `gemini`, `anthropic`, `openai`).
 * @param model Exact model name.
 * @param env Optional environment override map.
 * @returns Rate and provenance label.
 *
 * SIDE EFFECT: Reads `ARTURO_MODEL_PRICING_JSON` when `env` defaults to `process.env`.
 */
export function resolveModelPricing(
  provider: string,
  model: string,
  env: Readonly<Record<string, string | undefined>> = process.env
): { readonly rate: ModelPricingRate; readonly source: PricingSource } {
  const normalizedProvider = provider.trim().toLowerCase();
  const normalizedModel = model.trim().toLowerCase();
  if (normalizedProvider === "ollama") {
    return {
      rate: { inputPerMillionUsd: 0, outputPerMillionUsd: 0 },
      source: "local-free",
    };
  }

  const overrides = parseEnvPricingOverrides(env);
  const override =
    overrides[`${normalizedProvider}:${normalizedModel}`] ??
    overrides[normalizedModel];
  if (override) {
    return { rate: override, source: "env-override" };
  }

  // Exact match or prefix match (e.g. claude-haiku-4-5-20260101 -> claude-haiku-4-5).
  const direct = BUILT_IN_CLOUD_RATES[normalizedModel];
  if (direct) {
    return { rate: direct, source: "catalog-estimate" };
  }
  for (const [catalogKey, rate] of Object.entries(BUILT_IN_CLOUD_RATES)) {
    if (normalizedModel.startsWith(`${catalogKey}-`) || normalizedModel.startsWith(`${catalogKey}:`)) {
      return { rate, source: "catalog-estimate" };
    }
  }

  return {
    rate: CONSERVATIVE_CLOUD_FALLBACK,
    source: "conservative-fallback",
  };
}

/**
 * Conservative character-to-token estimate (~4 chars/token) used before a call
 * or whenever a provider omits token counts.
 *
 * PURE: No side effects.
 */
export function estimateTokensFromText(text: string): number {
  const length = text.length;
  if (length <= 0) return 0;
  return Math.max(1, Math.ceil(length / 4));
}

/**
 * Estimates USD cost for one model call from input/output token counts.
 *
 * @param input Provider, model, inputTokens, outputTokens.
 * @param env Optional environment map for pricing overrides.
 * @returns Non-negative estimated USD cost and pricing source.
 */
export function estimateCallCostUsd(
  input: {
    readonly provider: string;
    readonly model: string;
    readonly inputTokens: number;
    readonly outputTokens: number;
  },
  env: Readonly<Record<string, string | undefined>> = process.env
): { readonly estimatedCostUsd: number; readonly pricingSource: PricingSource } {
  const { rate, source } = resolveModelPricing(input.provider, input.model, env);
  const safeIn = Number.isFinite(input.inputTokens) && input.inputTokens > 0 ? input.inputTokens : 0;
  const safeOut = Number.isFinite(input.outputTokens) && input.outputTokens > 0 ? input.outputTokens : 0;
  const rawUsd =
    (safeIn / 1_000_000) * rate.inputPerMillionUsd +
    (safeOut / 1_000_000) * rate.outputPerMillionUsd;
  return {
    estimatedCostUsd: Math.round(rawUsd * 1_000_000) / 1_000_000,
    pricingSource: source,
  };
}

/**
 * Pre-call conservative cost estimate from prompt text before sending a cloud
 * request (assumes output is bounded at `max(512, min(4096, inputTokens))`
 * tokens when `expectedOutputTokens` is omitted).
 *
 * @param input Provider, model, prompt text, and optional expected output token count.
 * @param env Optional environment override map for `ARTURO_MODEL_PRICING_JSON`.
 * @returns Estimated input/output tokens, USD cost, and pricing provenance.
 *
 * SIDE EFFECT: Reads `ARTURO_MODEL_PRICING_JSON` when `env` defaults to `process.env`.
 */
export function estimatePreCallCostUsd(
  input: {
    readonly provider: string;
    readonly model: string;
    readonly prompt: string;
    readonly expectedOutputTokens?: number;
  },
  env: Readonly<Record<string, string | undefined>> = process.env
): {
  readonly inputTokens: number;
  readonly expectedOutputTokens: number;
  readonly estimatedCostUsd: number;
  readonly pricingSource: PricingSource;
} {
  const inputTokens = estimateTokensFromText(input.prompt);
  const expectedOutputTokens =
    input.expectedOutputTokens ?? Math.max(512, Math.min(4096, inputTokens));
  const { estimatedCostUsd, pricingSource } = estimateCallCostUsd(
    {
      provider: input.provider,
      model: input.model,
      inputTokens,
      outputTokens: expectedOutputTokens,
    },
    env
  );
  return {
    inputTokens,
    expectedOutputTokens,
    estimatedCostUsd,
    pricingSource,
  };
}

/**
 * Formats estimated USD cleanly for terminal output per 02-UX-SPEC.md:
 * - Local free models show `$0.00`
 * - Tiny non-zero cloud costs (`0 < usd < 0.005`) show `<$0.01` so a paid call
 *   never looks free
 * - All other values show `$X.XX`.
 *
 * PURE: No side effects.
 */
export function formatEstimatedUsd(amountUsd: number, isLocal = false): string {
  const safe = Number.isFinite(amountUsd) && amountUsd > 0 ? amountUsd : 0;
  if (isLocal || safe === 0) return "$0.00";
  if (safe < 0.005) return "<$0.01";
  return `$${safe.toFixed(2)}`;
}

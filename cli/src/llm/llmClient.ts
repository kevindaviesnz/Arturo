import {
  generateWithGemini,
} from "./geminiClient";

import {
  generateWithOllama,
} from "./ollamaClient";
import {
  getModelRoutingStatus,
  reservePaidEscalation,
  reserveSelectedCloudModelCall,
  type PaidEscalationReason,
} from "./modelRouting";
import { areExternalModelsAllowed } from "../work/practiceSetting";

import {
  getSelectedModel,
} from "./modelSelection";

import {
  generateWithAnthropic,
} from "./anthropicClient";

import {
  generateWithOpenAi,
} from "./openaiClient";

import {
  CLOUD_CATALOG,
} from "./modelCatalog";

export type LlmProvider =
  | "ollama"
  | "gemini";

/**
 * Purpose: Resolves the active LLM provider.
 *
 * Params:
 * - value: Optional provider override.
 *
 * Returns:
 * - Supported LLM provider.
 *
 * PURE: No side effects.
 */
export function resolveLlmProvider(
  value: string | undefined
): LlmProvider {
  return value === "gemini"
    ? "gemini"
    : "ollama";
}

/**
 * Purpose: Generates text using the configured LLM provider.
 *
 * Params:
 * - model: Model name for the selected provider.
 * - prompt: Prompt text.
 *
 * Returns:
 * - Generated response text.
 *
 * SIDE EFFECT:
 * - May call Ollama locally.
 * - May call Gemini API over the network.
 */
export async function generateWithConfiguredLlm(input: {
  readonly model: string;
  readonly prompt: string;
  readonly enterpriseId?: string;
}): Promise<{
  readonly response: string;
}> {
  // Enforce both the per-business external-model fence (fail-closed by default)
  // and the session call cap before any cloud provider call leaves this machine.
  const assertExternalAllowed = (
    provider: "gemini" | "anthropic" | "openai",
    model: string
  ): void => {
    if (input.enterpriseId && !areExternalModelsAllowed(input.enterpriseId)) {
      throw new Error(
        `External AI model (${provider}/${model}) is blocked for this business. Allow external models for this business first, or switch back to a local model with /model. Nothing was sent.`
      );
    }
    reserveSelectedCloudModelCall(provider, model);
  };

  const selected = getSelectedModel();
  if (selected?.provider === "gemini") {
    assertExternalAllowed("gemini", selected.model);
    return generateWithGemini({
      model: selected.model,
      prompt: input.prompt,
    });
  }
  if (selected?.provider === "anthropic") {
    assertExternalAllowed("anthropic", selected.model);
    return generateWithAnthropic({
      model: selected.model,
      prompt: input.prompt,
    });
  }
  if (selected?.provider === "openai") {
    assertExternalAllowed("openai", selected.model);
    return generateWithOpenAi({
      model: selected.model,
      prompt: input.prompt,
    });
  }

  const routing = getModelRoutingStatus();
  if (routing.mode === "local-first") {
    return generateWithOllama({
      model: routing.localModel,
      prompt: input.prompt,
    });
  }

  const provider =
    resolveLlmProvider(
      process.env.ARTURO_LLM_PROVIDER
    );

  if (provider === "gemini") {
    assertExternalAllowed("gemini", input.model);
    return generateWithGemini(input);
  }
  return generateWithOllama(input);
}

/**
 * The provider the next generateWithConfiguredLlm call goes to, by the same
 * order it uses: a paid model picked in /model, then local-first routing,
 * then ARTURO_LLM_PROVIDER. Recorded in the work send log before the call.
 *
 * SIDE EFFECT: Reads the selected model and the process environment.
 */
export function resolveConfiguredProvider(): { readonly provider: string; readonly routingMode: "single" | "local-first" } {
  const selected = getSelectedModel();
  const routing = getModelRoutingStatus();
  if (selected?.provider === "gemini" || selected?.provider === "anthropic" || selected?.provider === "openai") {
    return { provider: selected.provider, routingMode: routing.mode };
  }
  if (routing.mode === "local-first") return { provider: "ollama", routingMode: routing.mode };
  return { provider: resolveLlmProvider(process.env.ARTURO_LLM_PROVIDER), routingMode: routing.mode };
}

/**
 * The model the next generateWithConfiguredLlm call uses, by the same order:
 * a paid model picked in /model, then the local-first model, then the model
 * the caller asked for. Recorded with every send so a sign-off can tell
 * which model wrote a result (worker sign-off final, point 5).
 *
 * SIDE EFFECT: Reads the selected model and the routing status.
 */
export function resolveConfiguredModel(requested: string): string {
  const selected = getSelectedModel();
  if (selected?.provider === "gemini" || selected?.provider === "anthropic" || selected?.provider === "openai") {
    return selected.model;
  }
  const routing = getModelRoutingStatus();
  if (routing.mode === "local-first") return routing.localModel;
  return requested;
}

/**
 * Performs one explicitly justified paid escalation after local work failed a
 * deterministic gate. The session budget is reserved before network I/O.
 */
export async function generateWithPaidEscalation(input: {
  readonly prompt: string;
  readonly reason: PaidEscalationReason;
  readonly model?: string;
}): Promise<{ readonly response: string }> {
  const before = getModelRoutingStatus();
  reservePaidEscalation(input.reason);
  try {
    return await generateWithGemini({
      model: input.model ?? before.paidModel!,
      prompt: input.prompt,
    });
  } catch (error) {
    throw new Error(
      [
        error instanceof Error
          ? error.message
          : "External model request failed.",
        describeUnknownEscalationModel(
          input.model ?? before.paidModel
        ),
        "The external-call allowance was reserved before the request and remains consumed.",
      ]
        .filter(Boolean)
        .join(" ")
    );
  }
}

/**
 * Names a configured model Arturo has never heard of, when one fails.
 *
 * A provider answers a model it does not have with whatever status it likes —
 * 503 UNAVAILABLE, in the case that sent three scenario runs looking for an
 * outage that was not happening. "Check provider status and configuration" is
 * true and useless; the configuration is the part worth pointing at, because
 * Arturo already knows the id is not one of its own.
 *
 * Only ever a hint. The catalog is a curated list, not an allowlist — a model
 * newer than this build is legitimate, so this never refuses the call.
 */
function describeUnknownEscalationModel(
  model: string | undefined
): string {
  if (!model) return "";
  const known = CLOUD_CATALOG.filter(
    (entry) => entry.provider === "gemini"
  ).map(
    (entry) => entry.model
  );
  if (known.includes(model)) return "";
  return `"${model}" is not a model Arturo knows about — check ARTURO_PAID_ESCALATION_MODEL and ARTURO_MODEL_PROFILES_JSON. Known Gemini models: ${known.join(", ")}.`;
}

/** Generates with a caller-resolved approved profile. */
export async function generateWithModelProfile(input: {
  readonly provider: LlmProvider;
  readonly model: string;
  readonly prompt: string;
}): Promise<{ readonly response: string }> {
  if (input.provider === "gemini") {
    return generateWithPaidEscalation({
      prompt: input.prompt,
      model: input.model,
      reason: "human-authorized-quality-review",
    });
  }

  return generateWithOllama({
    model: input.model,
    prompt: input.prompt,
  });
}

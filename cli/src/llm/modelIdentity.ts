/**
 * The real identity of a configured model: its provider and family, not a
 * label or alias (demo 2 Dec 2026, name-only fences).
 *
 * Aliases such as "local" or "premium" are resolved through the model
 * profiles and catalog Arturo already keeps, including local Ollama models.
 * A family is the canonical model id with an Ollama tag or a dated suffix
 * removed, so llama3.1:8b and llama3.1:70b are the same family. If the
 * provider or family cannot be resolved, the caller must fail closed.
 *
 * SIDE EFFECT: May read model profiles from the environment.
 */

import { CLOUD_CATALOG, LOCAL_CATALOG } from "./modelCatalog";
import { resolveModelProfile } from "./modelProfiles";

export type ModelIdentity = {
  readonly provider: string;
  readonly model: string;
  readonly family: string;
};

const DATE_SUFFIX = /-(?:\d{4}-\d{2}-\d{2}|\d{8})$/;

/** The family of a model id: the name without an Ollama tag or a dated build. PURE. */
export function modelFamily(model: string): string {
  const base = model.trim().toLowerCase().split(":")[0] ?? "";
  return base.replace(DATE_SUFFIX, "");
}

function catalogMatch(model: string): { readonly provider: string; readonly model: string } | undefined {
  const needle = model.trim().toLowerCase();
  if (!needle) return undefined;
  const catalogs = [...LOCAL_CATALOG, ...CLOUD_CATALOG];
  const exact = catalogs.find((row) => row.model.toLowerCase() === needle);
  if (exact) return { provider: exact.provider, model: exact.model };
  const tagged = catalogs.find((row) => needle.startsWith(`${row.model.toLowerCase()}:`));
  if (tagged) return { provider: tagged.provider, model: tagged.model };
  return undefined;
}

function inferProvider(model: string): string | undefined {
  const base = modelFamily(model);
  if (!base) return undefined;
  const listed = catalogMatch(model);
  if (listed) return listed.provider;
  if (base.startsWith("claude-")) return "anthropic";
  if (base.startsWith("gpt-") || /^o[1-9](?:-|$)/.test(base)) return "openai";
  if (base.startsWith("gemini-")) return "gemini";
  if (model.includes(":") || /^(llama|qwen|mistral|gemma|phi|deepseek|mixtral|codellama|vicuna)/.test(base)) {
    return "ollama";
  }
  return undefined;
}

function fromProfile(choice: string, environment: Readonly<Record<string, string | undefined>>): { readonly provider: string; readonly model: string } | undefined {
  try {
    const profile = resolveModelProfile(choice, environment);
    if (profile.provider && profile.model.trim()) return { provider: profile.provider, model: profile.model.trim() };
  } catch {
    return undefined;
  }
  return undefined;
}

/**
 * Resolves a worker's configured model, or a recorded send, to a provider and
 * family. Undefined means the identity could not be resolved.
 *
 * SIDE EFFECT: May read model profiles from the environment.
 */
export function resolveModelIdentity(
  input: { readonly model?: string; readonly provider?: string },
  environment: Readonly<Record<string, string | undefined>> = process.env
): ModelIdentity | undefined {
  const raw = input.model?.trim();
  if (!raw) return undefined;
  const fromAlias = fromProfile(raw, environment);
  const fromCatalog = catalogMatch(fromAlias?.model ?? raw);
  const model = fromAlias?.model ?? fromCatalog?.model ?? raw;
  const provider = (
    input.provider?.trim() ||
    fromAlias?.provider ||
    fromCatalog?.provider ||
    inferProvider(model) ||
    ""
  ).toLowerCase();
  const family = modelFamily(model);
  if (!provider || !family) return undefined;
  return { provider, model, family };
}

/** Whether two resolved identities are the same model: same provider and family. PURE. */
export function sameModelIdentity(left: ModelIdentity, right: ModelIdentity): boolean {
  return left.provider === right.provider && left.family === right.family;
}

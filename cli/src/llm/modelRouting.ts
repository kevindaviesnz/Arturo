import {
  getSelectedModel,
} from "./modelSelection";

export type PaidEscalationReason =
  | "repeated-structured-output-failure"
  | "local-provider-failure"
  | "human-authorized-quality-review";

export type ModelRoutingStatus = {
  readonly mode: "single" | "local-first";
  readonly localProvider: "ollama";
  readonly localModel: string;
  readonly paidEscalationEnabled: boolean;
  readonly paidProvider: "gemini";
  readonly paidModel?: string;
  readonly maxPaidCallsPerSession: number;
  readonly paidCallsUsed: number;
  readonly paidCallsRemaining: number;
  readonly cloudModelSessionCap: number;
  readonly cloudModelCallsUsed: number;
  readonly cloudModelCallsRemaining: number;
  readonly configured: boolean;
  readonly configurationError?: string;
  readonly lastEscalationReason?: PaidEscalationReason;
};

/** Safe bounded session cap for direct cloud `/model` calls when no env cap is configured. */
export const DEFAULT_CLOUD_MODEL_SESSION_CAP = 20;

let paidCallsUsed = 0;
let cloudModelCallsUsed = 0;
let lastEscalationReason: PaidEscalationReason | undefined;

function nonNegativeInteger(value: string | undefined): number {
  if (!value?.trim()) return 0;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : 0;
}

function resolveCloudModelSessionCap(): number {
  if (process.env.ARTURO_CLOUD_MODEL_MAX_CALLS_PER_SESSION !== undefined) {
    return nonNegativeInteger(process.env.ARTURO_CLOUD_MODEL_MAX_CALLS_PER_SESSION);
  }
  if (process.env.ARTURO_PAID_ESCALATION_MAX_CALLS_PER_SESSION !== undefined) {
    return nonNegativeInteger(process.env.ARTURO_PAID_ESCALATION_MAX_CALLS_PER_SESSION);
  }
  return DEFAULT_CLOUD_MODEL_SESSION_CAP;
}

/** Reads the fail-closed model-routing policy from the process environment. */
export function getModelRoutingStatus(): ModelRoutingStatus {
  const mode = process.env.ARTURO_LLM_ROUTING_MODE === "local-first"
    ? "local-first"
    : "single";
  const paidEscalationEnabled = process.env.ARTURO_PAID_ESCALATION_ENABLED === "true";
  const paidModel = process.env.ARTURO_PAID_ESCALATION_MODEL?.trim() || undefined;
  const maxPaidCallsPerSession = nonNegativeInteger(
    process.env.ARTURO_PAID_ESCALATION_MAX_CALLS_PER_SESSION
  );
  const errors = [
    mode !== "local-first" ? "routing mode is not local-first" : undefined,
    !paidEscalationEnabled ? "paid escalation is disabled" : undefined,
    !paidModel ? "ARTURO_PAID_ESCALATION_MODEL is not set" : undefined,
    !process.env.GEMINI_API_KEY?.trim() ? "GEMINI_API_KEY is not set" : undefined,
    maxPaidCallsPerSession < 1 ? "paid escalation call budget is zero" : undefined,
  ].filter((item): item is string => Boolean(item));
  const paidCallsRemaining = Math.max(0, maxPaidCallsPerSession - paidCallsUsed);
  const cloudModelSessionCap = resolveCloudModelSessionCap();
  const cloudModelCallsRemaining = Math.max(0, cloudModelSessionCap - cloudModelCallsUsed);

  return {
    mode,
    localProvider: "ollama",
    // The operator's runtime /model choice outranks the install-time
    // environment default. Only a LOCAL selection is honoured here; a paid
    // selection never changes the local route — it is applied per call
    // through the budget-capped escalation path, so it can never become an
    // implicit default.
    localModel:
      (() => {
        const selected = getSelectedModel();
        return selected?.provider === "ollama"
          ? selected.model
          : process.env.ARTURO_LLM_MODEL ?? "llama3.2:latest";
      })(),
    paidEscalationEnabled,
    paidProvider: "gemini",
    paidModel,
    maxPaidCallsPerSession,
    paidCallsUsed,
    paidCallsRemaining,
    cloudModelSessionCap,
    cloudModelCallsUsed,
    cloudModelCallsRemaining,
    configured: errors.length === 0,
    configurationError: errors.join("; ") || undefined,
    lastEscalationReason,
  };
}

/** True only when paid escalation is configured and the session budget remains. */
export function canUsePaidEscalation(): boolean {
  const status = getModelRoutingStatus();
  return status.configured && status.paidCallsRemaining > 0;
}

/** Reserves one paid call before network I/O so failures cannot bypass the cap. */
export function reservePaidEscalation(reason: PaidEscalationReason): ModelRoutingStatus {
  const status = getModelRoutingStatus();
  if (!status.configured) {
    throw new Error(`Paid model escalation is not configured: ${status.configurationError}`);
  }
  if (status.paidCallsRemaining < 1) {
    throw new Error("Paid model escalation session call budget is exhausted");
  }
  paidCallsUsed += 1;
  lastEscalationReason = reason;
  return getModelRoutingStatus();
}

/**
 * Reserves one call against the fail-closed cloud `/model` session cap before
 * network I/O so persisted cloud selections can never run unbounded.
 */
export function reserveSelectedCloudModelCall(
  provider: "gemini" | "anthropic" | "openai",
  model: string
): ModelRoutingStatus {
  const cap = resolveCloudModelSessionCap();
  if (cap < 1) {
    throw new Error(
      `External cloud model calls (${provider}/${model}) are blocked because the session cap is 0. Raise ARTURO_CLOUD_MODEL_MAX_CALLS_PER_SESSION (or switch back to a local model with /model).`
    );
  }
  if (cloudModelCallsUsed >= cap) {
    throw new Error(
      `Cloud model session call cap exhausted (${cloudModelCallsUsed}/${cap} calls used for ${provider}/${model}). Switch to a local model with /model or restart with a higher ARTURO_CLOUD_MODEL_MAX_CALLS_PER_SESSION.`
    );
  }
  cloudModelCallsUsed += 1;
  return getModelRoutingStatus();
}

/** Resets process-local routing usage. Intended for tests and application reset. */
export function resetModelRoutingUsage(): void {
  paidCallsUsed = 0;
  cloudModelCallsUsed = 0;
  lastEscalationReason = undefined;
}

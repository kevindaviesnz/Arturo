import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateWithGemini } from "./geminiClient";
import { generateWithOllama } from "./ollamaClient";
import { generateWithConfiguredLlm, generateWithPaidEscalation } from "./llmClient";
import { getModelRoutingStatus, resetModelRoutingUsage } from "./modelRouting";
import { clearSelectedModel, setSelectedModel } from "./modelSelection";
import { clearPracticeSettings, saveSignedPracticeSetting } from "../work/practiceSetting";
import { clearBusinessBudgets, setBusinessBudget } from "./budgetPolicy";
import { clearCostLedger, summarizeEnterpriseCloudSpend } from "./costLedger";
import { clearEnterprises, createAndSaveEnterprise } from "../enterprise/enterpriseStore";

vi.mock("./geminiClient", () => ({ generateWithGemini: vi.fn() }));
vi.mock("./ollamaClient", () => ({ generateWithOllama: vi.fn() }));

const keys = [
  "ARTURO_LLM_PROVIDER",
  "ARTURO_LLM_MODEL",
  "ARTURO_LLM_ROUTING_MODE",
  "ARTURO_PAID_ESCALATION_ENABLED",
  "ARTURO_PAID_ESCALATION_MODEL",
  "ARTURO_PAID_ESCALATION_MAX_CALLS_PER_SESSION",
  "ARTURO_CLOUD_MODEL_MAX_CALLS_PER_SESSION",
  "GEMINI_API_KEY",
] as const;
let original: Record<string, string | undefined>;

beforeEach(() => {
  original = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  for (const key of keys) delete process.env[key];
  resetModelRoutingUsage();
  vi.resetAllMocks();
});

afterEach(() => {
  for (const key of keys) {
    const value = original[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  clearSelectedModel();
  clearPracticeSettings();
  clearBusinessBudgets();
  clearCostLedger();
  clearEnterprises();
  resetModelRoutingUsage();
});

describe("llm client routing", () => {
  it("keeps ordinary calls local by default", async () => {
    vi.mocked(generateWithOllama).mockResolvedValue({ response: "local" });
    await expect(generateWithConfiguredLlm({ model: "local-model", prompt: "work" }))
      .resolves.toEqual({ response: "local" });
    expect(generateWithGemini).not.toHaveBeenCalled();
  });

  it("uses the separately configured paid model only through explicit escalation", async () => {
    process.env.ARTURO_LLM_ROUTING_MODE = "local-first";
    process.env.ARTURO_PAID_ESCALATION_ENABLED = "true";
    process.env.ARTURO_PAID_ESCALATION_MODEL = "approved-paid-model";
    process.env.ARTURO_PAID_ESCALATION_MAX_CALLS_PER_SESSION = "1";
    process.env.GEMINI_API_KEY = "secret";
    vi.mocked(generateWithGemini).mockResolvedValue({ response: "corrected" });

    await expect(generateWithPaidEscalation({
      prompt: "repair schema",
      reason: "repeated-structured-output-failure",
    })).resolves.toEqual({ response: "corrected" });
    expect(generateWithGemini).toHaveBeenCalledWith({
      model: "approved-paid-model",
      prompt: "repair schema",
    });
    expect(getModelRoutingStatus().paidCallsUsed).toBe(1);
  });

  it("forces ordinary local-first calls through the configured Ollama tier", async () => {
    process.env.ARTURO_LLM_PROVIDER = "gemini";
    process.env.ARTURO_LLM_ROUTING_MODE = "local-first";
    process.env.ARTURO_LLM_MODEL = "approved-local-model";
    vi.mocked(generateWithOllama).mockResolvedValue({ response: "local" });

    await expect(generateWithConfiguredLlm({ model: "remote-worker-model", prompt: "work" }))
      .resolves.toEqual({ response: "local" });
    expect(generateWithOllama).toHaveBeenCalledWith({
      model: "approved-local-model",
      prompt: "work",
    });
    expect(generateWithGemini).not.toHaveBeenCalled();
  });

  it("does not call a provider when escalation is disabled", async () => {
    await expect(generateWithPaidEscalation({
      prompt: "work",
      reason: "human-authorized-quality-review",
    })).rejects.toThrow("Paid model escalation is not configured");
    expect(generateWithGemini).not.toHaveBeenCalled();
  });

  it("explains that failed external escalation still consumes its reservation", async () => {
    process.env.ARTURO_LLM_ROUTING_MODE = "local-first";
    process.env.ARTURO_PAID_ESCALATION_ENABLED = "true";
    process.env.ARTURO_PAID_ESCALATION_MODEL = "approved-paid-model";
    process.env.ARTURO_PAID_ESCALATION_MAX_CALLS_PER_SESSION = "1";
    process.env.GEMINI_API_KEY = "secret";
    vi.mocked(generateWithGemini).mockRejectedValue(
      new Error("Provider quota unavailable.")
    );

    await expect(
      generateWithPaidEscalation({
        prompt: "work",
        reason: "human-authorized-quality-review",
      })
    ).rejects.toThrow(
      "allowance was reserved"
    );
    expect(
      getModelRoutingStatus().paidCallsRemaining
    ).toBe(0);
  });
});

describe("a paid escalation to a model Arturo has never heard of", () => {
  it("names the configured model instead of blaming the provider", async () => {
    // Three scenario runs read "HTTP 503 UNAVAILABLE ... Check provider status
    // and configuration" as an outage. The configuration was the problem:
    // ARTURO_PAID_ESCALATION_MODEL was set to a Gemini model that does not
    // exist, and Arturo already knew the id was not one of its own.
    process.env.ARTURO_LLM_ROUTING_MODE = "local-first";
    process.env.ARTURO_PAID_ESCALATION_ENABLED = "true";
    process.env.ARTURO_PAID_ESCALATION_MODEL = "gemini-3.5-flash";
    process.env.ARTURO_PAID_ESCALATION_MAX_CALLS_PER_SESSION = "1";
    process.env.GEMINI_API_KEY = "test-key";
    vi.mocked(generateWithGemini).mockRejectedValue(
      new Error("Gemini request failed for model gemini-3.5-flash. HTTP 503.")
    );

    const failure = await generateWithPaidEscalation({
      prompt: "anything",
      reason: "human-authorized-quality-review",
    }).catch((error: Error) => error.message);

    expect(failure).toContain("gemini-3.5-flash");
    expect(failure).toContain("not a model Arturo knows about");
    expect(failure).toContain("ARTURO_PAID_ESCALATION_MODEL");
    // The known ids come from the catalog, so the hint cannot go stale.
    expect(failure).toContain("gemini-2.5-flash");
    // And the reservation is still reported, because it still happened.
    expect(failure).toContain("remains consumed");
  });

  it("says nothing extra when the model is one it knows", async () => {
    process.env.ARTURO_LLM_ROUTING_MODE = "local-first";
    process.env.ARTURO_PAID_ESCALATION_ENABLED = "true";
    process.env.ARTURO_PAID_ESCALATION_MODEL = "gemini-2.5-flash";
    process.env.ARTURO_PAID_ESCALATION_MAX_CALLS_PER_SESSION = "1";
    process.env.GEMINI_API_KEY = "test-key";
    vi.mocked(generateWithGemini).mockRejectedValue(
      new Error("Gemini request failed. HTTP 503.")
    );

    const failure = await generateWithPaidEscalation({
      prompt: "anything",
      reason: "human-authorized-quality-review",
    }).catch((error: Error) => error.message);

    expect(failure).not.toContain("not a model Arturo knows about");
  });
});

describe("H3: persisted cloud /model session cap and per-business external-model fence", () => {
  it("enforces the fail-closed session cap on persisted cloud /model selections", async () => {
    process.env.ARTURO_CLOUD_MODEL_MAX_CALLS_PER_SESSION = "1";
    setSelectedModel({ provider: "gemini", model: "gemini-2.5-flash" });
    vi.mocked(generateWithGemini).mockResolvedValue({ response: "cloud-1" });

    await expect(
      generateWithConfiguredLlm({ model: "ignored", prompt: "first" })
    ).resolves.toEqual({ response: "cloud-1" });
    expect(getModelRoutingStatus().cloudModelCallsUsed).toBe(1);
    expect(getModelRoutingStatus().cloudModelCallsRemaining).toBe(0);

    await expect(
      generateWithConfiguredLlm({ model: "ignored", prompt: "second" })
    ).rejects.toThrow(/session call cap exhausted/i);
    expect(generateWithGemini).toHaveBeenCalledTimes(1);
  });

  it("blocks persisted cloud /model calls when the configured cap is 0", async () => {
    process.env.ARTURO_PAID_ESCALATION_MAX_CALLS_PER_SESSION = "0";
    setSelectedModel({ provider: "gemini", model: "gemini-2.5-flash" });

    await expect(
      generateWithConfiguredLlm({ model: "ignored", prompt: "blocked" })
    ).rejects.toThrow(/session cap is 0/i);
    expect(generateWithGemini).not.toHaveBeenCalled();
  });

  it("blocks cloud /model calls for any business until externalModelsAllowed is signed true", async () => {
    setSelectedModel({ provider: "gemini", model: "gemini-2.5-flash" });
    vi.mocked(generateWithGemini).mockResolvedValue({ response: "cloud-ok" });

    // Default (no practice setting) -> fail closed
    await expect(
      generateWithConfiguredLlm({
        model: "ignored",
        prompt: "client matter note",
        enterpriseId: "enterprise-solo",
      })
    ).rejects.toThrow(/blocked for this business/i);
    expect(generateWithGemini).not.toHaveBeenCalled();
    expect(getModelRoutingStatus().cloudModelCallsUsed).toBe(0);

    // Explicitly signed externalModelsAllowed: true -> permitted and counted against cap
    saveSignedPracticeSetting({
      enterpriseId: "enterprise-solo",
      lawPractice: false,
      externalModelsAllowed: true,
      customMatterTypes: [],
      version: 1,
      changedBy: "Kahu Wiremu",
      at: Date.now(),
    });
    await expect(
      generateWithConfiguredLlm({
        model: "ignored",
        prompt: "client matter note",
        enterpriseId: "enterprise-solo",
      })
    ).resolves.toEqual({ response: "cloud-ok" });
    expect(generateWithGemini).toHaveBeenCalledTimes(1);
    expect(getModelRoutingStatus().cloudModelCallsUsed).toBe(1);
  });

  it("enforces signed spend budgets and records usage on generateWithPaidEscalation", async () => {
    process.env.ARTURO_LLM_ROUTING_MODE = "local-first";
    process.env.ARTURO_PAID_ESCALATION_ENABLED = "true";
    process.env.ARTURO_PAID_ESCALATION_MODEL = "gemini-2.5-flash";
    process.env.ARTURO_PAID_ESCALATION_MAX_CALLS_PER_SESSION = "2";
    process.env.GEMINI_API_KEY = "secret";

    const enterprise = createAndSaveEnterprise({
      name: "Escalation Cap Ltd",
      mission: "Test paid escalation budget enforcement.",
    });
    expect(
      setBusinessBudget({
        enterpriseId: enterprise.id,
        dailyLimitUsd: 0,
        updatedBy: "Owner",
      }).ok
    ).toBe(true);

    // Blocked before reserving escalation or calling Gemini
    await expect(
      generateWithPaidEscalation({
        prompt: "escalate this",
        reason: "human-authorized-quality-review",
      })
    ).rejects.toThrow(/\[BLOCKED\]/);
    expect(generateWithGemini).not.toHaveBeenCalled();
    expect(getModelRoutingStatus().paidCallsUsed).toBe(0);

    // Raising the budget permits escalation and records usage in the ledger
    expect(
      setBusinessBudget({
        enterpriseId: enterprise.id,
        dailyLimitUsd: 5,
        updatedBy: "Owner",
      }).ok
    ).toBe(true);
    vi.mocked(generateWithGemini).mockResolvedValue({
      response: "escalated answer",
      usage: { inputTokens: 1000, outputTokens: 500 },
    });

    await expect(
      generateWithPaidEscalation({
        prompt: "escalate this",
        reason: "human-authorized-quality-review",
      })
    ).resolves.toMatchObject({ response: "escalated answer" });
    expect(summarizeEnterpriseCloudSpend(enterprise.id).todayCalls).toBe(1);
  });
});

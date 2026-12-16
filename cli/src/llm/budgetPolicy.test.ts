import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { setUpBusiness } from "../clients/clientCommands";
import { clearWorkers } from "../control/workers";
import { clearEnterprises, listEnterprises } from "../enterprise/enterpriseStore";
import { clearSignIn, turnOnSignIn } from "../identity/companySignIn";
import { runtimeDb } from "../storage/runtimeDatabase";
import {
  clearBusinessBudgets,
  evaluateTaskSpendThreshold,
  getBusinessBudgetStanding,
  refuseCloudCallForBudget,
  removeBusinessBudget,
  setBusinessBudget,
} from "./budgetPolicy";
import { clearCostLedger, recordLlmCallCost } from "./costLedger";

function resetAll(): void {
  clearBusinessBudgets();
  clearCostLedger();
  clearSignIn();
  clearWorkers();
  clearEnterprises();
  runtimeDb.prepare("DELETE FROM enterprise_worker_memberships").run();
  runtimeDb.prepare("DELETE FROM enterprise_user_memberships").run();
  runtimeDb.prepare("DELETE FROM identity_users").run();
  runtimeDb.prepare("DELETE FROM identity_sessions").run();
}

describe("budgetPolicy", () => {
  beforeEach(resetAll);
  afterEach(resetAll);

  it("stores HMAC-signed budgets, blocks daily/monthly overages, allows local Ollama, and fails closed on SQLite tamper", () => {
    const saved = setBusinessBudget({
      enterpriseId: "enterprise-1",
      dailyLimitUsd: 5.0,
      monthlyLimitUsd: 20.0,
      taskApprovalThresholdUsd: 0.5,
      updatedBy: "Principal Lawyer",
    });
    expect(saved.ok).toBe(true);
    expect(getBusinessBudgetStanding("enterprise-1").state).toBe("verified");

    const now = Date.now();
    // Spend $4.95 today -> a $0.10 cloud call must be blocked, while Ollama is still allowed!
    recordLlmCallCost({
      enterpriseId: "enterprise-1",
      jobId: "task-prior",
      provider: "anthropic",
      model: "claude-sonnet-5",
      inputTokens: 1_650_000, // $4.95 at $3/M
      outputTokens: 0,
      createdAt: now,
    });

    const blockedDaily = refuseCloudCallForBudget({
      enterpriseId: "enterprise-1",
      provider: "anthropic",
      model: "claude-sonnet-5",
      prompt: "x".repeat(40_000),
      expectedOutputTokens: 4000,
      now,
    });
    expect(blockedDaily).toContain("[BLOCKED]");
    expect(blockedDaily).toContain("daily limit");
    expect(blockedDaily).toContain("/model");
    expect(blockedDaily).toContain("/budget");

    // Local Ollama is NEVER blocked by a cloud budget cap
    expect(
      refuseCloudCallForBudget({
        enterpriseId: "enterprise-1",
        provider: "ollama",
        model: "qwen2.5:14b",
        prompt: "x".repeat(40_000),
        now,
      })
    ).toBeUndefined();

    // Per-Task approval threshold triggers on large cloud prompts, never on Ollama
    const bigTask = evaluateTaskSpendThreshold({
      enterpriseId: "enterprise-1",
      provider: "anthropic",
      model: "claude-opus-4-8",
      prompt: "x".repeat(80_000),
      expectedOutputTokens: 4000,
    });
    expect(bigTask.requiresApproval).toBe(true);
    if (bigTask.requiresApproval) {
      expect(bigTask.reason).toContain("per-task limit");
    }
    expect(
      evaluateTaskSpendThreshold({
        enterpriseId: "enterprise-1",
        provider: "ollama",
        model: "qwen2.5:14b",
        prompt: "x".repeat(80_000),
      }).requiresApproval
    ).toBe(false);

    // SQLite tampering fails closed: paid cloud calls are blocked with [ALERT]
    const raw = runtimeDb
      .prepare("SELECT record_json FROM business_budgets WHERE enterprise_id = ?")
      .get("enterprise-1") as { record_json: string };
    const tampered = { ...JSON.parse(raw.record_json), dailyLimitUsd: 9999 };
    runtimeDb
      .prepare("UPDATE business_budgets SET record_json = ? WHERE enterprise_id = ?")
      .run(JSON.stringify(tampered), "enterprise-1");

    expect(getBusinessBudgetStanding("enterprise-1").state).toBe("tampered");
    const tamperedRefusal = refuseCloudCallForBudget({
      enterpriseId: "enterprise-1",
      provider: "openai",
      model: "gpt-4o-mini",
      prompt: "Hello",
      now,
    });
    expect(tamperedRefusal).toContain("[ALERT]");
    expect(tamperedRefusal).toContain("tamper check");
  });

  it("refuses non-owner budget edits and clears when business sign-in is enabled", () => {
    expect(
      setUpBusiness(["Harbour Legal", "--owner", "Principal Lawyer", "--about", "Commercial law."]).created
    ).toBe(true);
    const enterpriseId = listEnterprises()[0]!.id;
    const turned = turnOnSignIn({ enterpriseId, owner: "Principal Lawyer" });
    expect("refused" in turned).toBe(false);

    expect(
      setBusinessBudget({
        enterpriseId,
        dailyLimitUsd: 100,
        updatedBy: "Junior Clerk",
      }).ok
    ).toBe(false);

    expect(
      setBusinessBudget({
        enterpriseId,
        dailyLimitUsd: 10,
        updatedBy: "Principal Lawyer",
      }).ok
    ).toBe(true);

    expect(
      removeBusinessBudget({
        enterpriseId,
        clearedBy: "Junior Clerk",
      }).ok
    ).toBe(false);

    expect(
      removeBusinessBudget({
        enterpriseId,
        clearedBy: "Principal Lawyer",
      })
    ).toEqual({ ok: true, removed: true });
  });

  it("enforces limit validation rules and fails closed when enterpriseId is omitted", () => {
    expect(
      setUpBusiness(["Harbour Legal", "--owner", "Principal Lawyer", "--about", "Commercial law."]).created
    ).toBe(true);
    const enterpriseId = listEnterprises()[0]!.id;

    // Rejects dailyLimitUsd > monthlyLimitUsd
    const badOrder = setBusinessBudget({
      enterpriseId,
      dailyLimitUsd: 50,
      monthlyLimitUsd: 10,
      updatedBy: "Principal Lawyer",
    });
    expect(badOrder.ok).toBe(false);

    // Rejects sub-cent positive values instead of silently rounding to $0.00
    const subCent = setBusinessBudget({
      enterpriseId,
      taskApprovalThresholdUsd: 0.004,
      updatedBy: "Principal Lawyer",
    });
    expect(subCent.ok).toBe(false);

    // Rejects empty actor on removeBusinessBudget
    expect(removeBusinessBudget({ enterpriseId, clearedBy: "   " }).ok).toBe(false);

    // Omitting enterpriseId still enforces the sole business's $0 daily cap
    expect(
      setBusinessBudget({
        enterpriseId,
        dailyLimitUsd: 0,
        updatedBy: "Principal Lawyer",
      }).ok
    ).toBe(true);
    expect(
      refuseCloudCallForBudget({
        provider: "openai",
        model: "gpt-4o",
        prompt: "Draft a brief reply.",
      })
    ).toContain("[BLOCKED]");

    // Tampered budget row fails closed even when enterpriseId is omitted
    runtimeDb
      .prepare("UPDATE business_budgets SET record_json = ? WHERE enterprise_id = ?")
      .run('{"enterpriseId":"' + enterpriseId + '","signature":"bad"}', enterpriseId);
    expect(
      refuseCloudCallForBudget({
        provider: "gemini",
        model: "gemini-2.5-flash",
        prompt: "Hello",
      })
    ).toContain("[ALERT]");
  });
});

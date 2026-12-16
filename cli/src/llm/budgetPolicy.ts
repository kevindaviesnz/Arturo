/**
 * HMAC-signed per-business cloud AI spend budgets and deterministic pre-call /
 * per-Task approval threshold checks.
 *
 * Security invariants:
 * - Every budget record is signed with domain-separated HMAC-SHA256
 *   (`purpose: "business-budget", version: 1`) verified via timingSafeEqual.
 * - Any corrupted or tampered budget row FAILS CLOSED: paid cloud calls are
 *   refused and `/governance` + `/overview` emit an explicit `[ALERT]`.
 * - When business sign-in is enabled, only the business Owner may set, update,
 *   or clear a spend budget.
 * - Local Ollama calls are always free ($0.00) and never blocked by cloud caps.
 */

import crypto from "node:crypto";

import { getEnterprise, listEnterprises } from "../enterprise/enterpriseStore";
import { isOwner, signInOn } from "../identity/companySignIn";
import { getLocalApprovalSigningSecret } from "../runtime/runtimeSecrets";
import {
  clearPersistedBusinessBudgets,
  deleteBusinessBudgetRow,
  listBusinessBudgetRows,
  loadBusinessBudgetRow,
  saveBusinessBudgetRow,
} from "../storage/budgetPolicyRepository";
import { summarizeEnterpriseCloudSpend } from "./costLedger";
import { estimatePreCallCostUsd, formatEstimatedUsd } from "./modelPricing";

export type BusinessBudgetRecord = {
  readonly enterpriseId: string;
  readonly dailyLimitUsd?: number;
  readonly monthlyLimitUsd?: number;
  readonly taskApprovalThresholdUsd?: number;
  readonly updatedBy: string;
  readonly updatedAt: number;
  readonly signature: string;
};

export type BusinessBudgetStanding =
  | { readonly state: "none" }
  | { readonly state: "verified"; readonly budget: BusinessBudgetRecord }
  | { readonly state: "tampered"; readonly enterpriseId: string; readonly reason: string };

export type TaskSpendThresholdVerdict =
  | { readonly requiresApproval: false }
  | {
      readonly requiresApproval: true;
      readonly estimatedCostUsd?: number;
      readonly thresholdUsd?: number;
      readonly reason: string;
    };

function payloadOf(unsigned: Omit<BusinessBudgetRecord, "signature">): string {
  return JSON.stringify({
    purpose: "business-budget",
    version: 1,
    enterpriseId: unsigned.enterpriseId,
    dailyLimitUsd: unsigned.dailyLimitUsd ?? null,
    monthlyLimitUsd: unsigned.monthlyLimitUsd ?? null,
    taskApprovalThresholdUsd: unsigned.taskApprovalThresholdUsd ?? null,
    updatedBy: unsigned.updatedBy,
    updatedAt: unsigned.updatedAt,
  });
}

function signBudget(unsigned: Omit<BusinessBudgetRecord, "signature">): string {
  return crypto
    .createHmac("sha256", getLocalApprovalSigningSecret())
    .update(payloadOf(unsigned), "utf8")
    .digest("hex");
}

function isValidOptionalLimit(value: number | undefined): boolean {
  return value === undefined || (typeof value === "number" && Number.isFinite(value) && value >= 0);
}

function verifyParsedBudget(raw: unknown, expectedEnterpriseId: string): BusinessBudgetStanding {
  if (!raw || typeof raw !== "object") {
    return {
      state: "tampered",
      enterpriseId: expectedEnterpriseId,
      reason: "Budget record is not a valid JSON object.",
    };
  }
  const candidate = raw as BusinessBudgetRecord;
  if (
    candidate.enterpriseId !== expectedEnterpriseId ||
    typeof candidate.updatedBy !== "string" ||
    typeof candidate.updatedAt !== "number" ||
    typeof candidate.signature !== "string" ||
    !isValidOptionalLimit(candidate.dailyLimitUsd) ||
    !isValidOptionalLimit(candidate.monthlyLimitUsd) ||
    !isValidOptionalLimit(candidate.taskApprovalThresholdUsd)
  ) {
    return {
      state: "tampered",
      enterpriseId: expectedEnterpriseId,
      reason: "Budget record failed schema validation.",
    };
  }

  const { signature, ...unsigned } = candidate;
  const expected = Buffer.from(signBudget(unsigned), "utf8");
  const actual = Buffer.from(signature, "utf8");
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    return {
      state: "tampered",
      enterpriseId: expectedEnterpriseId,
      reason: "Budget record failed HMAC integrity verification.",
    };
  }
  return { state: "verified", budget: candidate };
}

/**
 * Reads and verifies one business's signed cloud spend budget.
 *
 * SIDE EFFECT: Reads SQLite and APPROVAL_SIGNING_SECRET.
 */
export function getBusinessBudgetStanding(enterpriseId: string): BusinessBudgetStanding {
  const rawJson = loadBusinessBudgetRow(enterpriseId);
  if (rawJson === undefined) return { state: "none" };
  try {
    return verifyParsedBudget(JSON.parse(rawJson), enterpriseId);
  } catch {
    return {
      state: "tampered",
      enterpriseId,
      reason: "Budget record contains corrupted JSON.",
    };
  }
}

/** Lists verified/tampered standings for all businesses with a saved budget. SIDE EFFECT: Reads SQLite. */
export function listAllBusinessBudgetStandings(): readonly BusinessBudgetStanding[] {
  return listBusinessBudgetRows().map((row) => {
    try {
      return verifyParsedBudget(JSON.parse(row.recordJson), row.enterpriseId);
    } catch {
      return {
        state: "tampered" as const,
        enterpriseId: row.enterpriseId,
        reason: "Budget record contains corrupted JSON.",
      };
    }
  });
}

/**
 * Saves or updates an HMAC-signed spend budget for one business.
 * Enforces owner-only edits when business sign-in is enabled.
 *
 * SIDE EFFECT: Writes SQLite and reads sign-in state + APPROVAL_SIGNING_SECRET.
 */
export function setBusinessBudget(input: {
  readonly enterpriseId: string;
  readonly dailyLimitUsd?: number;
  readonly monthlyLimitUsd?: number;
  readonly taskApprovalThresholdUsd?: number;
  readonly updatedBy: string;
  readonly now?: number;
}): { readonly ok: true; readonly budget: BusinessBudgetRecord } | { readonly ok: false; readonly reason: string } {
  const enterpriseId = input.enterpriseId.trim();
  const updatedBy = input.updatedBy.trim();
  if (!enterpriseId || !updatedBy) {
    return { ok: false, reason: "Business and actor name are required to set a budget." };
  }
  if (signInOn(enterpriseId) && !isOwner(enterpriseId, updatedBy)) {
    return { ok: false, reason: "Only the business owner can change spend limits." };
  }
  if (
    !isValidOptionalLimit(input.dailyLimitUsd) ||
    !isValidOptionalLimit(input.monthlyLimitUsd) ||
    !isValidOptionalLimit(input.taskApprovalThresholdUsd)
  ) {
    return { ok: false, reason: "Spend limits must be zero or positive dollar numbers." };
  }
  const limitsToCheck = [
    input.dailyLimitUsd,
    input.monthlyLimitUsd,
    input.taskApprovalThresholdUsd,
  ];
  if (limitsToCheck.some((value) => value !== undefined && value > 0 && value < 0.01)) {
    return {
      ok: false,
      reason: "Use $0 to block cloud spend, or at least $0.01 for a positive limit.",
    };
  }
  if (
    input.dailyLimitUsd !== undefined &&
    input.monthlyLimitUsd !== undefined &&
    input.dailyLimitUsd > input.monthlyLimitUsd
  ) {
    return {
      ok: false,
      reason: "Daily limit cannot be higher than monthly limit.",
    };
  }
  if (
    input.dailyLimitUsd === undefined &&
    input.monthlyLimitUsd === undefined &&
    input.taskApprovalThresholdUsd === undefined
  ) {
    return {
      ok: false,
      reason: "Set at least one limit (--daily, --monthly, or --approval-over).",
    };
  }

  const unsigned: Omit<BusinessBudgetRecord, "signature"> = {
    enterpriseId,
    ...(input.dailyLimitUsd !== undefined ? { dailyLimitUsd: Math.round(input.dailyLimitUsd * 100) / 100 } : {}),
    ...(input.monthlyLimitUsd !== undefined ? { monthlyLimitUsd: Math.round(input.monthlyLimitUsd * 100) / 100 } : {}),
    ...(input.taskApprovalThresholdUsd !== undefined
      ? { taskApprovalThresholdUsd: Math.round(input.taskApprovalThresholdUsd * 100) / 100 }
      : {}),
    updatedBy,
    updatedAt: input.now ?? Date.now(),
  };

  const signed: BusinessBudgetRecord = {
    ...unsigned,
    signature: signBudget(unsigned),
  };
  saveBusinessBudgetRow(enterpriseId, JSON.stringify(signed));
  return { ok: true, budget: signed };
}

/**
 * Removes a business's spend budget (owner-only when sign-in is enabled).
 *
 * SIDE EFFECT: Deletes one row in SQLite.
 */
export function removeBusinessBudget(input: {
  readonly enterpriseId: string;
  readonly clearedBy: string;
}): { readonly ok: true; readonly removed: boolean } | { readonly ok: false; readonly reason: string } {
  const enterpriseId = input.enterpriseId.trim();
  const clearedBy = input.clearedBy.trim();
  if (!enterpriseId || !clearedBy) {
    return { ok: false, reason: "Business and actor name are required to remove a budget." };
  }
  if (signInOn(enterpriseId) && !isOwner(enterpriseId, clearedBy)) {
    return { ok: false, reason: "Only the business owner can remove spend limits." };
  }
  return { ok: true, removed: deleteBusinessBudgetRow(enterpriseId) };
}

/**
 * Deterministic pre-call check before sending any paid cloud model request.
 * Returns a plain-English `[BLOCKED]` / `[ALERT]` refusal string when blocked,
 * or `undefined` when permitted. Local Ollama calls always return `undefined`.
 *
 * SIDE EFFECT: Reads SQLite budget and spend ledger.
 */
export function refuseCloudCallForBudget(input: {
  readonly enterpriseId?: string;
  readonly provider: string;
  readonly model: string;
  readonly prompt: string;
  readonly expectedOutputTokens?: number;
  readonly now?: number;
}): string | undefined {
  if (input.provider.trim().toLowerCase() === "ollama") {
    return undefined;
  }

  const checkEnterpriseBudget = (targetEnterpriseId: string): string | undefined => {
    const standing = getBusinessBudgetStanding(targetEnterpriseId);
    if (standing.state === "none") {
      return undefined;
    }
    if (standing.state === "tampered") {
      return "[ALERT] Cloud AI budget rule failed tamper check — paid cloud models are blocked. Nothing was sent. Ask the owner to reset /budget.";
    }

    const { budget } = standing;
    const spend = summarizeEnterpriseCloudSpend(targetEnterpriseId, input.now);
    const estimate = estimatePreCallCostUsd({
      provider: input.provider,
      model: input.model,
      prompt: input.prompt,
      expectedOutputTokens: input.expectedOutputTokens,
    });
    const businessName = getEnterprise(targetEnterpriseId)?.name ?? targetEnterpriseId;

    if (
      budget.dailyLimitUsd !== undefined &&
      spend.todayUsd + estimate.estimatedCostUsd > budget.dailyLimitUsd
    ) {
      return `[BLOCKED] This cloud AI call (estimated ${formatEstimatedUsd(estimate.estimatedCostUsd)}) would push ${businessName} over its ${formatEstimatedUsd(budget.dailyLimitUsd)} daily limit (${formatEstimatedUsd(spend.todayUsd, spend.todayUsd === 0)} spent today). Nothing was sent. Switch to a free local model with /model, or ask the owner to update /budget.`;
    }

    if (
      budget.monthlyLimitUsd !== undefined &&
      spend.monthUsd + estimate.estimatedCostUsd > budget.monthlyLimitUsd
    ) {
      return `[BLOCKED] This cloud AI call (estimated ${formatEstimatedUsd(estimate.estimatedCostUsd)}) would push ${businessName} over its ${formatEstimatedUsd(budget.monthlyLimitUsd)} monthly limit (${formatEstimatedUsd(spend.monthUsd, spend.monthUsd === 0)} spent this month). Nothing was sent. Switch to a free local model with /model, or ask the owner to update /budget.`;
    }

    return undefined;
  };

  const explicitId = input.enterpriseId?.trim();
  if (explicitId) {
    return checkEnterpriseBudget(explicitId);
  }

  // Fail closed when enterpriseId is omitted: any tampered persisted budget
  // blocks paid cloud calls, and any sole or configured business budget is
  // enforced so unattributed helper flows cannot bypass spend caps.
  const allStandings = listAllBusinessBudgetStandings();
  if (allStandings.some((s) => s.state === "tampered")) {
    return "[ALERT] Cloud AI budget rule failed tamper check — paid cloud models are blocked. Nothing was sent. Ask the owner to reset /budget.";
  }

  const enterprises = listEnterprises();
  if (enterprises.length === 1) {
    return checkEnterpriseBudget(enterprises[0]!.id);
  }

  for (const standing of allStandings) {
    if (standing.state === "verified") {
      const refusal = checkEnterpriseBudget(standing.budget.enterpriseId);
      if (refusal) return refusal;
    }
  }

  return undefined;
}

/**
 * Evaluates whether a Task targeting a paid cloud model meets or exceeds the
 * business's `taskApprovalThresholdUsd` (or hits a tampered budget row) and
 * must be held for human go-ahead.
 *
 * SIDE EFFECT: Reads SQLite budget record.
 */
export function evaluateTaskSpendThreshold(input: {
  readonly enterpriseId?: string;
  readonly provider: string;
  readonly model: string;
  readonly prompt: string;
  readonly expectedOutputTokens?: number;
}): TaskSpendThresholdVerdict {
  if (input.provider.trim().toLowerCase() === "ollama") {
    return { requiresApproval: false };
  }
  const enterpriseId = input.enterpriseId?.trim();
  if (!enterpriseId) {
    return { requiresApproval: false };
  }

  const standing = getBusinessBudgetStanding(enterpriseId);
  if (standing.state === "none") {
    return { requiresApproval: false };
  }
  if (standing.state === "tampered") {
    return {
      requiresApproval: true,
      reason: "[ALERT] Cloud AI budget rule failed tamper check — holding paid cloud work for human review.",
    };
  }

  const threshold = standing.budget.taskApprovalThresholdUsd;
  if (threshold === undefined) {
    return { requiresApproval: false };
  }

  const estimate = estimatePreCallCostUsd({
    provider: input.provider,
    model: input.model,
    prompt: input.prompt,
    expectedOutputTokens: input.expectedOutputTokens,
  });

  if (estimate.estimatedCostUsd >= threshold) {
    return {
      requiresApproval: true,
      estimatedCostUsd: estimate.estimatedCostUsd,
      thresholdUsd: threshold,
      reason: `Estimated cloud AI cost (${formatEstimatedUsd(estimate.estimatedCostUsd)}) is at or above your ${formatEstimatedUsd(threshold)} per-task limit.`,
    };
  }

  return { requiresApproval: false };
}

/** Clears all persisted business budgets (tests and /reset). SIDE EFFECT: Writes SQLite. */
export function clearBusinessBudgets(): void {
  clearPersistedBusinessBudgets();
}

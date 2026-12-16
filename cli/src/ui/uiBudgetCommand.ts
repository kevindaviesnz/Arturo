/**
 * Plain-English `/budget` terminal command for viewing and managing per-business
 * HMAC-signed cloud AI spend limits and per-Task approval thresholds.
 *
 * Matches `docs/pipeline/02-UX-SPEC.md` Recommendations 1–3 (~12-year-old
 * reading level, `NO_COLOR=1`-safe prefixes, explicit "estimate only" labels).
 */

import {
  getEnterpriseByIdOrName,
  listEnterprises,
} from "../enterprise/enterpriseStore";
import { isOwner, signInOn } from "../identity/companySignIn";
import {
  getBusinessBudgetStanding,
  removeBusinessBudget,
  setBusinessBudget,
} from "../llm/budgetPolicy";
import { summarizeEnterpriseCloudSpend } from "../llm/costLedger";
import { formatEstimatedUsd } from "../llm/modelPricing";
import { findUnknownUiFlags, getUiFlagValue } from "./uiFlagHelpers";
import type { WorkStreamEntry } from "./uiState";
import { getActiveTerminalAccount } from "./uiUserSession";

const entry = (label: string, body: string): WorkStreamEntry => ({
  actor: "Arturo",
  label,
  body,
});

function readFlag(args: readonly string[], flag: string): string | undefined {
  return getUiFlagValue(args, flag)?.trim();
}

function parseDollarFlag(raw: string | undefined, flagName: string): { readonly ok: true; readonly value: number | undefined } | { readonly ok: false; readonly reason: string } {
  if (raw === undefined) return { ok: true, value: undefined };
  const cleaned = raw.replace(/^\$/, "").trim();
  const parsed = Number(cleaned);
  if (!cleaned || !Number.isFinite(parsed) || parsed < 0) {
    return {
      ok: false,
      reason: `${flagName} must be a zero or positive dollar amount (for example: ${flagName} 25).`,
    };
  }
  return { ok: true, value: parsed };
}

function resolveTargetEnterprise(args: readonly string[]) {
  const explicit = readFlag(args, "--enterprise");
  if (explicit) {
    return getEnterpriseByIdOrName(explicit);
  }
  const active = getActiveTerminalAccount();
  if (active) {
    const firstId = active.roles.keys().next().value;
    if (firstId) {
      const found = getEnterpriseByIdOrName(firstId);
      if (found) return found;
    }
  }
  const all = listEnterprises();
  return all.length === 1 ? all[0] : undefined;
}

function formatLimitLine(
  spentUsd: number,
  limitUsd: number | undefined,
  periodWord: "daily" | "monthly"
): string {
  const spentLabel = formatEstimatedUsd(spentUsd, spentUsd === 0);
  if (limitUsd === undefined) {
    return `${spentLabel} spent (no ${periodWord} limit set — estimated USD)`;
  }
  return `${spentLabel} of ${formatEstimatedUsd(limitUsd)} ${periodWord} limit (estimated USD)`;
}

function buildStatusBody(enterpriseId: string, enterpriseName: string): string {
  const standing = getBusinessBudgetStanding(enterpriseId);
  const spend = summarizeEnterpriseCloudSpend(enterpriseId);
  const account = getActiveTerminalAccount();
  const canEdit =
    !signInOn(enterpriseId) ||
    Boolean(account && isOwner(enterpriseId, account.workerName));

  if (standing.state === "tampered") {
    return [
      `Business          ${enterpriseName}`,
      `Status            [ALERT] Cloud AI budget rule failed tamper check — paid cloud models are blocked.`,
      `Detail            ${standing.reason}`,
      `Local AI          Free ($0.00 on this computer — still works normally)`,
      "",
      canEdit
        ? "Reset budget      /budget set --daily 5 --monthly 25 --approval-over 1"
        : "Ask your business owner to reset /budget.",
    ].join("\n");
  }

  const budget = standing.state === "verified" ? standing.budget : undefined;
  const thresholdLine =
    budget?.taskApprovalThresholdUsd !== undefined
      ? `${formatEstimatedUsd(budget.taskApprovalThresholdUsd)} per task`
      : "Not set (no extra per-task cost pause)";

  const dailyBlocked =
    budget?.dailyLimitUsd !== undefined && spend.todayUsd >= budget.dailyLimitUsd;
  const monthlyBlocked =
    budget?.monthlyLimitUsd !== undefined && spend.monthUsd >= budget.monthlyLimitUsd;
  const dailyWarning =
    !dailyBlocked &&
    budget?.dailyLimitUsd !== undefined &&
    budget.dailyLimitUsd > 0 &&
    spend.todayUsd >= budget.dailyLimitUsd * 0.8;
  const monthlyWarning =
    !monthlyBlocked &&
    budget?.monthlyLimitUsd !== undefined &&
    budget.monthlyLimitUsd > 0 &&
    spend.monthUsd >= budget.monthlyLimitUsd * 0.8;

  const statusLines: string[] = [];
  if (dailyBlocked || monthlyBlocked) {
    statusLines.push(
      `Status            [BLOCKED] Cloud AI limit reached — new paid cloud calls are blocked until the period resets or the owner raises /budget.`
    );
  } else if (dailyWarning || monthlyWarning) {
    statusLines.push(
      `Status            [NOTE] Cloud AI spend is above 80% of your limit.`
    );
  }

  return [
    `Business          ${enterpriseName}`,
    ...statusLines,
    `Today             ${formatLimitLine(spend.todayUsd, budget?.dailyLimitUsd, "daily")}`,
    `This month        ${formatLimitLine(spend.monthUsd, budget?.monthlyLimitUsd, "monthly")}`,
    `Ask first over    ${thresholdLine}`,
    `Local AI          Free ($0.00 on this computer — never counts toward budget)`,
    "",
    ...(canEdit
      ? [
          "Update budget     /budget set --daily 5 --monthly 25 --approval-over 1",
          "Remove limits     /budget clear",
        ]
      : ["Only the business owner can change spend limits."]),
  ].join("\n");
}

/**
 * Handles `/budget`, `/budget status`, `/budget set ...`, and `/budget clear`.
 *
 * SIDE EFFECT: Reads/writes SQLite budget and usage ledger records.
 */
export function handleBudgetCommand(args: readonly string[]): readonly WorkStreamEntry[] {
  const enterprise = resolveTargetEnterprise(args);
  if (!enterprise) {
    const all = listEnterprises();
    return [
      entry(
        "Business needed",
        all.length === 0
          ? "Set up a business first with /setup before setting a cloud AI budget."
          : 'More than one business exists. Name which one with --enterprise "<business>".'
      ),
    ];
  }

  const sub = (args[0] ?? "").trim().toLowerCase();
  if (!sub || sub === "status" || sub === "--enterprise" || sub.startsWith("--enterprise=")) {
    const unknown = findUnknownUiFlags(args, ["--enterprise"]);
    if (unknown.length > 0) {
      return [
        entry(
          "Budget not changed",
          unknown.some((f) => ["--daily", "--monthly", "--approval-over"].includes(f))
            ? "To change spend limits, include `set` — for example: /budget set --daily 5 --monthly 25 --approval-over 1"
            : `Unknown option: ${unknown.join(", ")}. Run /help budget to see valid options.`
        ),
      ];
    }
    return [entry("Cloud AI budget", buildStatusBody(enterprise.id, enterprise.name))];
  }

  if (sub.startsWith("--")) {
    const unknown = findUnknownUiFlags(args, ["--daily", "--monthly", "--approval-over", "--enterprise"]);
    if (unknown.length > 0) {
      return [
        entry(
          "Budget not changed",
          `Unknown option: ${unknown.join(", ")}. Run /help budget to see valid options.`
        ),
      ];
    }
    return [
      entry(
        "Budget not changed",
        "To change spend limits, include `set` — for example: /budget set --daily 5 --monthly 25 --approval-over 1"
      ),
    ];
  }

  const account = getActiveTerminalAccount();
  const actorName = account?.workerName ?? (signInOn(enterprise.id) ? "" : "Owner");

  if (sub === "set") {
    const unknown = findUnknownUiFlags(args, ["--daily", "--monthly", "--approval-over", "--enterprise"]);
    if (unknown.length > 0) {
      return [
        entry(
          "Budget not changed",
          `Unknown option: ${unknown.join(", ")}. Valid options are --daily, --monthly, --approval-over, and --enterprise.`
        ),
      ];
    }
    if (signInOn(enterprise.id) && (!account || !isOwner(enterprise.id, account.workerName))) {
      return [entry("[BLOCKED] Budget not changed", "Only the business owner can change spend limits.")];
    }
    const daily = parseDollarFlag(readFlag(args, "--daily"), "--daily");
    if (!daily.ok) return [entry("Budget not changed", daily.reason)];
    const monthly = parseDollarFlag(readFlag(args, "--monthly"), "--monthly");
    if (!monthly.ok) return [entry("Budget not changed", monthly.reason)];
    const approvalOver = parseDollarFlag(readFlag(args, "--approval-over"), "--approval-over");
    if (!approvalOver.ok) return [entry("Budget not changed", approvalOver.reason)];

    // Preserve any existing verified limits not specified in this update.
    const existing = getBusinessBudgetStanding(enterprise.id);
    const prev = existing.state === "verified" ? existing.budget : undefined;
    const saved = setBusinessBudget({
      enterpriseId: enterprise.id,
      dailyLimitUsd: daily.value ?? prev?.dailyLimitUsd,
      monthlyLimitUsd: monthly.value ?? prev?.monthlyLimitUsd,
      taskApprovalThresholdUsd: approvalOver.value ?? prev?.taskApprovalThresholdUsd,
      updatedBy: actorName || "Owner",
    });
    if (!saved.ok) {
      return [entry("[BLOCKED] Budget not changed", saved.reason)];
    }
    return [
      entry(
        "Cloud AI budget saved",
        `Verified — spend limits updated for ${enterprise.name}.\n\n${buildStatusBody(enterprise.id, enterprise.name)}`
      ),
    ];
  }

  if (sub === "clear") {
    const unknown = findUnknownUiFlags(args, ["--enterprise"]);
    if (unknown.length > 0) {
      return [
        entry(
          "Budget not changed",
          `Unknown option: ${unknown.join(", ")}. Use /budget clear [--enterprise "<business>"].`
        ),
      ];
    }
    if (signInOn(enterprise.id) && (!account || !isOwner(enterprise.id, account.workerName))) {
      return [entry("[BLOCKED] Budget not changed", "Only the business owner can remove spend limits.")];
    }
    const removed = removeBusinessBudget({
      enterpriseId: enterprise.id,
      clearedBy: actorName || "Owner",
    });
    if (!removed.ok) {
      return [entry("[BLOCKED] Budget not changed", removed.reason)];
    }
    return [
      entry(
        "Cloud AI budget cleared",
        removed.removed
          ? `Spend limits removed for ${enterprise.name}. External cloud models still obey your business's external-model fence and session cap.`
          : `No spend limits were set for ${enterprise.name}.`
      ),
    ];
  }

  return [
    entry(
      "Usage",
      [
        "Use:",
        "  /budget",
        "  /budget set --daily 5 --monthly 25 --approval-over 1",
        "  /budget clear",
      ].join("\n")
    ),
  ];
}

/**
 * Plain-English Governance visibility helpers for the Arturo terminal.
 *
 * Brings all active deterministic trust boundaries into one honest view so an
 * operator does not have to hit a refusal to see what guardrails are active:
 *   - Model & data boundary (local Ollama vs cloud provider, paid escalation)
 *   - External access (web search, outbound HTTP allowlist)
 *   - People & authority (sign-in status, owner, limited workers)
 *   - Business Function permissions (AI allowed / People only / Locked)
 *   - Signed pass-on / route rules and custom policies
 */

import {
  getBusinessFunctionDefinition,
  listBusinessFunctionDefinitions,
} from "../business/businessFunctionDefinitionStore";
import { effectiveFunctionMark } from "../business/functionMark";
import { listEnterprises } from "../enterprise/enterpriseStore";
import {
  isOwner,
  listPeople,
  ownerOnSignInRecord,
  signInOn,
} from "../identity/companySignIn";
import {
  getBusinessBudgetStanding,
  listAllBusinessBudgetStandings,
} from "../llm/budgetPolicy";
import { summarizeEnterpriseCloudSpend } from "../llm/costLedger";
import { formatEstimatedUsd } from "../llm/modelPricing";
import { listAllMcpServerStandings } from "../mcp/mcpRegistry";
import { effectivePinnedAccessMode } from "../mcp/mcpToolPinning";
import { getWebSearchConfiguration } from "../integrations/webSearchConfig";
import { resolveConfiguredModel, resolveConfiguredProvider } from "../llm/llmClient";
import { getModelRoutingStatus } from "../llm/modelRouting";
import { listApprovalChains } from "../runtime/approvalChainStore";
import { listWatchedFolders } from "../intake/watchedFolderRuntime";
import { describeFunctionOversight, listFunctionOversightStatuses } from "../runtime/oversightGovernance";
import { listProcedureStatuses } from "../procedures/procedureStore";
import { countTamperedOperationalMemoryEntries } from "../memory/operationalMemoryStore";
import { verifyRuntimeEventStoreIntegrity } from "../runtime/runtimeEventStore";
import type { Job } from "../runtime/jobQueue";
import { getPassOnRule, passOnOf } from "../runtime/passOnRules";
import { readResultSignOffStanding } from "../runtime/resultSignOff";
import { loadPolicyRules } from "../storage/policyRepository";

function describeModelBoundary(): { readonly short: string; readonly detail: string } {
  const { provider } = resolveConfiguredProvider();
  const routing = getModelRoutingStatus();
  const model = resolveConfiguredModel("") || routing.localModel;
  if (provider === "ollama") {
    return {
      short: `Local only (${model})`,
      detail: `Local only (${model} on this computer — nothing leaves this computer)`,
    };
  }
  return {
    short: `Cloud (${provider}: ${model})`,
    detail: `Cloud provider (${provider}: ${model} — prompts leave this computer)`,
  };
}

function describeExternalAccess(
  env: Readonly<Record<string, string | undefined>> = process.env
): { readonly short: string; readonly detail: string } {
  const webSearch = getWebSearchConfiguration(env);
  const routing = getModelRoutingStatus();
  const allowedHosts = (env.ARTURO_HTTP_ALLOWED_HOSTS ?? "")
    .split(",")
    .map((host) => host.trim())
    .filter(Boolean);

  const webEnabled = webSearch.provider !== "disabled";
  const webPart = webEnabled
    ? webSearch.ready
      ? "Web search on"
      : "Web search enabled (not ready)"
    : "Web search off";
  const escalationOn = routing.paidEscalationEnabled && routing.configured;
  const escalationPart = escalationOn
    ? "Paid escalation on"
    : "Paid escalation off";
  const httpPart = allowedHosts.length
    ? `HTTP allowlist: ${allowedHosts.join(", ")}`
    : "Outbound HTTP blocked";

  const allClosed = !webEnabled && !escalationOn && allowedHosts.length === 0;
  return {
    short: allClosed ? "External access blocked" : `${webPart} · ${escalationPart}`,
    detail: `${webPart} · ${escalationPart} · ${httpPart}`,
  };
}

function describeAuthoritySummary(): { readonly short: string; readonly detail: string } {
  const enterprises = listEnterprises();
  if (enterprises.length === 0) {
    return { short: "No business set up yet", detail: "No business set up yet" };
  }
  const primary = enterprises[0]!;
  const enabled = signInOn(primary.id);
  const owner = ownerOnSignInRecord(primary.id);
  const people = listPeople(primary.id);
  const limitedWorkers = people.filter((person) => !isOwner(primary.id, person.name));

  if (!enabled) {
    return {
      short: "Sign-in off",
      detail: "Sign-in off (run /owner-password to protect owner actions)",
    };
  }
  const ownerLabel = owner?.name ? `Owner: ${owner.name}` : "Owner set";
  const workerPart =
    limitedWorkers.length > 0
      ? ` · ${limitedWorkers.length} limited worker${limitedWorkers.length === 1 ? "" : "s"} (${limitedWorkers.map((p) => p.name).join(", ")})`
      : "";
  return {
    short: `Sign-in on (${ownerLabel})`,
    detail: `Sign-in on · ${ownerLabel}${workerPart}`,
  };
}

function describeFunctionsAndRules(): { readonly functionsLine: string; readonly rulesLines: readonly string[] } {
  const definitions = listBusinessFunctionDefinitions();
  let aiAllowed = 0;
  let peopleOnly = 0;
  let locked = 0;
  const rulesLines: string[] = [];

  for (const fn of definitions) {
    const mark = effectiveFunctionMark(fn.id);
    if (mark === "locked") locked += 1;
    else if (mark === "people-only") peopleOnly += 1;
    else aiAllowed += 1;

    const rule = getPassOnRule(fn.id);
    if (!rule || rule.mode === "me") continue;
    if (rule.mode === "never") {
      rulesLines.push(`${fn.label}: never passed on (always comes to a person)`);
    } else if (rule.mode === "send" && rule.toFunctionId) {
      const target = getBusinessFunctionDefinition(rule.toFunctionId)?.label ?? rule.toFunctionId;
      rulesLines.push(`${fn.label} -> ${target}${rule.gate ? " (AI pass/reject gate)" : " (AI check before sign-off)"}`);
    } else if (rule.mode === "route" && rule.steps?.length) {
      const targets = rule.steps
        .map((step) => getBusinessFunctionDefinition(step.functionId)?.label ?? step.functionId)
        .join(" -> ");
      rulesLines.push(`${fn.label} -> ${targets} (signed route)`);
    }
  }

  return {
    functionsLine: `${aiAllowed} AI allowed · ${peopleOnly} people-only · ${locked} locked`,
    rulesLines,
  };
}

function describeWatchedFolders(): { readonly short?: string; readonly detail?: string } {
  const watched = listWatchedFolders();
  if (watched.length === 0) return {};
  const summary = watched
    .map((item) => `${item.folder} -> ${item.functionLabel}`)
    .join("; ");
  return {
    short: `${watched.length} watched folder${watched.length === 1 ? "" : "s"}`,
    detail: `${watched.length} active (${summary})`,
  };
}

function describeProcedures(): { readonly short?: string; readonly detail?: string } {
  const statuses = listProcedureStatuses();
  if (statuses.length === 0) return {};
  const tampered = statuses.filter((item) => !item.verified).length;
  const deterministic = statuses.filter(
    (item) => item.verified && item.signed?.document.mode === "deterministic"
  ).length;
  if (tampered > 0) {
    return {
      short: `${tampered} Procedure${tampered === 1 ? "" : "s"} TAMPERED`,
      detail: `${statuses.length - tampered} verified · ${tampered} TAMPERED (fail-closed — run /procedure)`,
    };
  }
  return {
    short: `${statuses.length} signed Procedure${statuses.length === 1 ? "" : "s"}`,
    detail: `${statuses.length} verified (${deterministic} deterministic · ${statuses.length - deterministic} generative) — /procedure`,
  };
}

function describeFleetOversight(): { readonly short?: string; readonly detail?: string } {
  const statuses = listFunctionOversightStatuses();
  if (statuses.length === 0) return {};
  const tripped = statuses.filter((item) => item.state.tripped || !item.verified);
  const lines = statuses.map((item) => {
    const label = getBusinessFunctionDefinition(item.rule.functionId)?.label ?? item.rule.functionId;
    return `${label}: ${describeFunctionOversight(item.rule.functionId) ?? "armed"}`;
  });
  return {
    short: tripped.length > 0
      ? `${tripped.length} circuit breaker${tripped.length === 1 ? "" : "s"} TRIPPED`
      : `${statuses.length} oversight rule${statuses.length === 1 ? "" : "s"} armed`,
    detail: lines.join("; "),
  };
}

/**
 * Formats a compact one-line Governance banner for terminal startup so active
 * guardrails are visible from the first second of a session.
 *
 * SIDE EFFECT: Reads Enterprise, model, web search, and identity state.
 */
export function formatStartupGovernanceLine(
  env: Readonly<Record<string, string | undefined>> = process.env
): string | undefined {
  if (listEnterprises().length === 0) return undefined;
  const model = describeModelBoundary();
  const external = describeExternalAccess(env);
  const authority = describeAuthoritySummary();
  const watched = describeWatchedFolders();
  const oversight = describeFleetOversight();
  const procedures = describeProcedures();
  return [
    `Governance: ${model.short}`,
    external.short,
    ...(watched.short ? [watched.short] : []),
    ...(oversight.short ? [oversight.short] : []),
    ...(procedures.short ? [procedures.short] : []),
    authority.short,
    "/governance",
  ].join(" · ");
}

/**
 * Formats the unified plain-English Governance posture shown in `/governance`
 * and `/overview`.
 *
 * SIDE EFFECT: Reads policies, approvals, model/web-search config, Functions,
 * pass-on rules, and identity records.
 */
export function formatLiveGovernancePostureLines(
  env: Readonly<Record<string, string | undefined>> = process.env
): readonly string[] {
  const model = describeModelBoundary();
  const external = describeExternalAccess(env);
  const authority = describeAuthoritySummary();
  const watched = describeWatchedFolders();
  const oversight = describeFleetOversight();
  const procedures = describeProcedures();
  const { functionsLine, rulesLines } = describeFunctionsAndRules();
  const policies = loadPolicyRules();
  const pendingApprovals = listApprovalChains().filter((chain) => chain.status === "pending").length;
  const auditIntegrity = verifyRuntimeEventStoreIntegrity();
  const tamperedMemoryCount = countTamperedOperationalMemoryEntries();
  const auditLine = !auditIntegrity.ok
    ? `Audit log:         [ALERT] Audit log integrity FAILED at event #${auditIntegrity.brokenAtSequence} — records may have been altered.`
    : auditIntegrity.legacyCount > 0
      ? `Audit log:         [ALERT] ${auditIntegrity.legacyCount} unsigned event${auditIntegrity.legacyCount === 1 ? "" : "s"} present (${auditIntegrity.chainedCount} verified chained) — inspect for signature stripping.`
      : `Audit log:         Verified (${auditIntegrity.chainedCount} chained event${auditIntegrity.chainedCount === 1 ? "" : "s"})`;
  const memoryLine =
    tamperedMemoryCount > 0
      ? `Memory:            [ALERT] ${tamperedMemoryCount} memory item${tamperedMemoryCount === 1 ? "" : "s"} failed tamper check and ${tamperedMemoryCount === 1 ? "is" : "are"} excluded from AI prompts.`
      : "Memory:            Signed & client-isolated";

  const budgetLine = (() => {
    const standings = listAllBusinessBudgetStandings();
    const tampered = standings.find((s) => s.state === "tampered");
    if (tampered) {
      return "Cloud budget:      [ALERT] Budget rule failed tamper check — paid cloud calls blocked.";
    }
    const enterprises = listEnterprises();
    const primaryId = enterprises[0]?.id;
    if (!primaryId) {
      return "Cloud budget:      Local only (no cloud spend)";
    }
    const standing = getBusinessBudgetStanding(primaryId);
    const spend = summarizeEnterpriseCloudSpend(primaryId);
    if (standing.state === "none" && spend.monthCalls === 0) {
      return "Cloud budget:      Local only (no cloud spend)";
    }
    if (standing.state === "verified") {
      const parts: string[] = [];
      if (standing.budget.monthlyLimitUsd !== undefined) {
        parts.push(
          `${formatEstimatedUsd(spend.monthUsd, spend.monthUsd === 0)} / ${formatEstimatedUsd(standing.budget.monthlyLimitUsd)} this month`
        );
      }
      if (standing.budget.dailyLimitUsd !== undefined) {
        parts.push(
          `${formatEstimatedUsd(spend.todayUsd, spend.todayUsd === 0)} / ${formatEstimatedUsd(standing.budget.dailyLimitUsd)} today`
        );
      }
      if (standing.budget.taskApprovalThresholdUsd !== undefined) {
        parts.push(
          `ask first over ${formatEstimatedUsd(standing.budget.taskApprovalThresholdUsd)}/task`
        );
      }
      if (parts.length > 0) {
        return `Cloud budget:      ${parts.join(" · ")} (estimated USD)`;
      }
    }
    return `Cloud budget:      ${formatEstimatedUsd(spend.monthUsd, spend.monthUsd === 0)} this month (no limit set — estimated USD)`;
  })();

  const mcpLine = (() => {
    const standings = listAllMcpServerStandings();
    const tamperedCount = standings.filter((s) => s.state === "tampered").length;
    if (tamperedCount > 0) {
      return `MCP tools:         [ALERT] ${tamperedCount} server${tamperedCount === 1 ? "" : "s"} failed tamper check — tools blocked.`;
    }
    const verified = standings.filter(
      (s): s is Extract<typeof s, { readonly state: "verified" }> => s.state === "verified"
    );
    if (verified.length === 0) {
      return "MCP tools:         None connected";
    }
    const readOnlyPinned = verified.reduce(
      (sum, s) =>
        sum +
        s.server.pinnedTools.filter((t) => effectivePinnedAccessMode(t) === "read-only").length,
      0
    );
    const writePinned = verified.reduce(
      (sum, s) =>
        sum +
        s.server.pinnedTools.filter((t) => effectivePinnedAccessMode(t) === "write").length,
      0
    );
    if (writePinned > 0) {
      return `MCP tools:         ${verified.length} server${verified.length === 1 ? "" : "s"} · ${readOnlyPinned} read-only · ${writePinned} write tool${writePinned === 1 ? "" : "s"} (human /approve required)`;
    }
    return `MCP tools:         ${verified.length} server${verified.length === 1 ? "" : "s"} · ${readOnlyPinned} locked read-only tool${readOnlyPinned === 1 ? "" : "s"}`;
  })();

  return [
    `Model boundary:    ${model.detail}`,
    `External access:   ${external.detail}`,
    ...(watched.detail ? [`Watched folders:   ${watched.detail}`] : []),
    ...(oversight.detail ? [`Fleet oversight:   ${oversight.detail}`] : []),
    ...(procedures.detail ? [`Procedures:        ${procedures.detail}`] : []),
    `Sign-in & roles:   ${authority.detail}`,
    `Functions:         ${functionsLine}`,
    `Custom policies:   ${policies.length} rule${policies.length === 1 ? "" : "s"} · ${pendingApprovals} approval${pendingApprovals === 1 ? "" : "s"} waiting`,
    ...(rulesLines.length ? [`Signed handoffs:   ${rulesLines.join("; ")}`] : []),
    auditLine,
    memoryLine,
    budgetLine,
    mcpLine,
  ];
}

/**
 * Formats a compact, plain-English safety summary for `/overview`.
 * Healthy boundaries collapse onto one easy-to-read line, while any exception
 * (cloud AI, open internet access, tampered checklist, or tripped safety stop)
 * automatically expands as a labeled plain-text alert (`[ALERT]` / `[NOTE]`)
 * so nothing risky is ever hidden or signaled by color alone.
 *
 * SIDE EFFECT: Reads model, web-search, allowlist, Procedure, oversight, and identity state.
 */
export function formatCompactSafetyOverviewLines(
  env: Readonly<Record<string, string | undefined>> = process.env
): readonly string[] {
  const { provider } = resolveConfiguredProvider();
  const routing = getModelRoutingStatus();
  const modelName = resolveConfiguredModel("") || routing.localModel;
  const webSearch = getWebSearchConfiguration(env);
  const allowedHosts = (env.ARTURO_HTTP_ALLOWED_HOSTS ?? "")
    .split(",")
    .map((host) => host.trim())
    .filter(Boolean);
  const webEnabled = webSearch.provider !== "disabled";
  const escalationOn = routing.paidEscalationEnabled && routing.configured;
  const internetClosed = !webEnabled && !escalationOn && allowedHosts.length === 0;

  const procedures = listProcedureStatuses();
  const tamperedProcedures = procedures.filter((item) => !item.verified).length;
  const oversight = listFunctionOversightStatuses();
  const tamperedOversight = oversight.filter((item) => !item.verified).length;
  const trippedOversight = oversight.filter((item) => item.verified && item.state.tripped).length;
  const watched = listWatchedFolders();
  const authority = describeAuthoritySummary();

  const healthyParts: string[] = [];
  const alerts: string[] = [];

  if (provider === "ollama") {
    healthyParts.push(`Local AI only (${modelName})`);
  } else {
    alerts.push(`[NOTE] Cloud AI in use (${provider}: ${modelName}) — prompts leave this computer.`);
  }

  if (internetClosed) {
    healthyParts.push("Internet blocked");
  } else {
    const openParts: string[] = [];
    if (webEnabled) openParts.push("web search on");
    if (escalationOn) openParts.push("paid AI escalation on");
    if (allowedHosts.length > 0) openParts.push(`allowed websites: ${allowedHosts.join(", ")}`);
    alerts.push(`[NOTE] Internet access open (${openParts.join(" · ")}).`);
  }

  if (procedures.length > 0) {
    if (tamperedProcedures > 0) {
      alerts.push(
        `[ALERT] ${tamperedProcedures} checklist${tamperedProcedures === 1 ? "" : "s"} TAMPERED (blocked) — run /procedure.`
      );
    } else {
      healthyParts.push(`${procedures.length}/${procedures.length} checklists verified`);
    }
  }

  if (oversight.length > 0) {
    if (tamperedOversight > 0) {
      alerts.push(
        `[ALERT] ${tamperedOversight} safety rule${tamperedOversight === 1 ? "" : "s"} FAILED HMAC INTEGRITY — run /governance.`
      );
    } else if (trippedOversight > 0) {
      alerts.push(
        `[ALERT] ${trippedOversight} safety stop${trippedOversight === 1 ? "" : "s"} TRIPPED — see Needs you now above.`
      );
    } else {
      healthyParts.push("Safety stops ready");
    }
  }

  if (watched.length > 0) {
    healthyParts.push(`${watched.length} watched folder${watched.length === 1 ? "" : "s"}`);
  }

  if (authority.short.startsWith("Sign-in on")) {
    healthyParts.push(authority.short);
  }

  // Budget alerts stay completely quiet when local-only or below 80% spend.
  const cloudModelActive = resolveConfiguredProvider().provider !== "ollama";
  for (const standing of listAllBusinessBudgetStandings()) {
    if (standing.state === "tampered") {
      alerts.push(
        "[ALERT] Cloud AI budget rule failed tamper check — paid cloud models are blocked. Run /budget as the owner."
      );
      continue;
    }
    if (standing.state !== "verified") continue;
    const spend = summarizeEnterpriseCloudSpend(standing.budget.enterpriseId);
    const { dailyLimitUsd, monthlyLimitUsd } = standing.budget;
    if (dailyLimitUsd !== undefined) {
      if (dailyLimitUsd === 0) {
        if (cloudModelActive || spend.todayUsd > 0) {
          alerts.push(
            "[BLOCKED] Cloud AI daily limit is $0.00 — paid cloud models are blocked. Switch to local AI with /model or adjust /budget."
          );
        }
      } else {
        const pct = Math.round((spend.todayUsd / dailyLimitUsd) * 100);
        if (spend.todayUsd >= dailyLimitUsd) {
          alerts.push(
            `[BLOCKED] Cloud AI daily limit reached (${formatEstimatedUsd(spend.todayUsd)} / ${formatEstimatedUsd(dailyLimitUsd)} estimated) — switch to local AI with /model or adjust /budget.`
          );
        } else if (pct >= 80) {
          alerts.push(
            `[NOTE] Cloud AI spend is at ${pct}% of your daily limit (${formatEstimatedUsd(spend.todayUsd)} / ${formatEstimatedUsd(dailyLimitUsd)} estimated) — run /budget.`
          );
        }
      }
    }
    if (monthlyLimitUsd !== undefined) {
      if (monthlyLimitUsd === 0) {
        if (cloudModelActive || spend.monthUsd > 0) {
          alerts.push(
            "[BLOCKED] Cloud AI monthly limit is $0.00 — paid cloud models are blocked. Switch to local AI with /model or adjust /budget."
          );
        }
      } else {
        const pct = Math.round((spend.monthUsd / monthlyLimitUsd) * 100);
        if (spend.monthUsd >= monthlyLimitUsd) {
          alerts.push(
            `[BLOCKED] Cloud AI monthly limit reached (${formatEstimatedUsd(spend.monthUsd)} / ${formatEstimatedUsd(monthlyLimitUsd)} estimated) — switch to local AI with /model or adjust /budget.`
          );
        } else if (pct >= 80) {
          alerts.push(
            `[NOTE] Cloud AI spend is at ${pct}% of your monthly limit (${formatEstimatedUsd(spend.monthUsd)} / ${formatEstimatedUsd(monthlyLimitUsd)} estimated) — run /budget.`
          );
        }
      }
    }
  }

  // Quiet when unused or healthy: only interrupt /overview when an MCP server record fails tamper check.
  for (const standing of listAllMcpServerStandings()) {
    if (standing.state === "tampered") {
      alerts.push(
        `[ALERT] External tool server "${standing.serverName}" failed tamper check — its tools are blocked. Run /mcp as the owner.`
      );
    }
  }

  const lines: string[] = [];
  if (healthyParts.length > 0) {
    lines.push(healthyParts.join(" · "));
  }
  lines.push(...alerts);
  lines.push("Run /governance to see every safety rule.");
  return lines;
}

/**
 * Formats a single-line deterministic Governance receipt for `/task inspect`
 * so operators see what Arturo checked even when a Task was allowed to run.
 * Returns undefined for minimal synthetic jobs without Enterprise/Function
 * metadata so existing low-level formatter snapshots stay untouched.
 *
 * SIDE EFFECT: Reads model config, pass-on deliveries, and sign-off standing.
 */
export function formatTaskGovernanceReceipt(job: Job): string | undefined {
  if (!job.enterpriseId && !job.businessFunctionId && !job.workType) {
    return undefined;
  }

  const { provider } = resolveConfiguredProvider();
  const modelPart = provider === "ollama" ? "Local model" : `Cloud model (${provider})`;
  const toolsPart = job.webSearchQuery?.trim()
    ? `Web search: "${job.webSearchQuery.trim()}"`
    : "No external tools";
  const workPart = job.workType
    ? `${job.workType.charAt(0).toUpperCase()}${job.workType.slice(1)} work`
    : undefined;

  const standing = readResultSignOffStanding(job);
  const delivery = passOnOf(job.id);
  let gatePart = "Human sign-off required";
  if (standing.state === "signed") {
    gatePart = `Signed off by ${standing.signOff.worker}`;
  } else if (delivery?.gate) {
    gatePart =
      delivery.verdict === "pass"
        ? "Passed AI gate (still not human sign-off)"
        : delivery.verdict === "reject"
          ? "Rejected by AI gate (not exported)"
          : "Awaiting AI gate review";
  } else if (job.status === "awaiting_approval") {
    gatePart = "Waiting for human go-ahead";
  }

  return [modelPart, toolsPart, ...(workPart ? [workPart] : []), gatePart].join(" · ");
}

/**
 * Company overview (`/overview`) and waiting-work (`/waiting`) entry builders
 * for Arturo's native terminal interface.
 */

import { isWorkerAvailableForNewTask, listWorkers } from "../control/workers";
import { listEnterprises } from "../enterprise/enterpriseStore";
import { listBusinessFunctionDefinitions } from "../business/businessFunctionDefinitionStore";
import { listBusinessFunctions } from "../business/businessFunctionRuntimeStore";
import { listJobs } from "../runtime/jobQueue";
import { listWorkflowRuns } from "../runtime/workflowRunStore";
import { listHumanTasks } from "../runtime/humanTaskStore";
import { listApprovalChains } from "../runtime/approvalChainStore";
import { inspectApprovalChainIntegrity } from "../runtime/approvalGate";
import { readResultSetAsideStanding } from "../runtime/resultSetAside";
import { readResultSignOffStanding } from "../runtime/resultSignOff";
import { listStaffingAssignments } from "../staffing/staffingStore";
import type { WorkStreamEntry } from "./uiState";
import { formatHandBackWaitingSection, listOpenHandBacks } from "../staffing/handBack";
import { formatSignOffHomeLines, formatWaitingSignOffChanges } from "../business/signOffHomeLines";
import { listJobsWaitingForSignOff } from "../task/aiAcceptanceList";
import { listFunctionOversightStatuses } from "../runtime/oversightGovernance";
import { formatCompactSafetyOverviewLines } from "./uiGovernanceSummary";
import { formatHumanToAiRatio } from "./uiWorkerEntries";

const MAX_INLINE_ATTENTION_TASKS = 5;
const MAX_INLINE_TASK_TITLE_CHARS = 68;
const ANSI_ESCAPE_PATTERN =
  /\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)|[@-Z\\-_])/g;
const CONTROL_CHAR_PATTERN = /[\x00-\x1f\x7f-\x9f]+/g;

function summarizeInlineTaskTitle(raw: string | undefined): string {
  const clean = (raw ?? "")
    .replace(ANSI_ESCAPE_PATTERN, "")
    .replace(CONTROL_CHAR_PATTERN, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return "(untitled task)";
  if (clean.length <= MAX_INLINE_TASK_TITLE_CHARS) return clean;
  return `${clean.slice(0, MAX_INLINE_TASK_TITLE_CHARS - 1).trimEnd()}…`;
}

function resolveInlineTaskTitle(
  raw: string | undefined,
  jobsById: ReadonlyMap<string, { readonly task?: string }>,
  seen: ReadonlySet<string> = new Set()
): string {
  const cleaned = (raw ?? "")
    .replace(ANSI_ESCAPE_PATTERN, "")
    .replace(CONTROL_CHAR_PATTERN, " ")
    .replace(/\s+/g, " ")
    .trim();
  const reviewMatch = cleaned.match(/^Review the result of ([^\s]+) against\b/i);
  if (reviewMatch) {
    const refId = reviewMatch[1]!;
    if (!seen.has(refId)) {
      const referenced = jobsById.get(refId);
      if (referenced?.task) {
        const nextSeen = new Set(seen);
        nextSeen.add(refId);
        const refTitle = resolveInlineTaskTitle(referenced.task, jobsById, nextSeen);
        const maxInner = MAX_INLINE_TASK_TITLE_CHARS - 'Review ""'.length;
        const inner =
          refTitle.length <= maxInner
            ? refTitle
            : `${refTitle.slice(0, maxInner - 1).trimEnd()}…`;
        return `Review "${inner}"`;
      }
    }
  }
  return summarizeInlineTaskTitle(cleaned);
}

function formatPlainSafetyStopReason(raw: string | undefined): string {
  const clean = summarizeInlineTaskTitle(raw);
  if (!raw?.trim()) return "A safety check failed.";
  if (/deterministic telemetry/i.test(clean)) {
    return "A safety test failed on a test server (live servers untouched).";
  }
  if (/AI-gate rejections/i.test(clean)) {
    return `Too many AI checks failed (${clean.replace(/\.$/, "")}).`;
  }
  return clean;
}

/** Builds a concise, plain-English, action-first `/overview` for the business. */
export function createUiOverviewEntries(): readonly WorkStreamEntry[] {
  const enterprises = listEnterprises();
  const definitions = listBusinessFunctionDefinitions();
  const runtimes = listBusinessFunctions();
  const workers = listWorkers();
  const jobs = listJobs();
  const runs = listWorkflowRuns();
  const tasks = listHumanTasks();
  const approvals = listApprovalChains();
  const completedJobs = jobs.filter((job) => job.status === "completed");
  const signedOffJobs = completedJobs.filter(
    (job) => readResultSignOffStanding(job).state === "signed"
  ).length;
  const setAsideJobs = completedJobs.filter(
    (job) => readResultSetAsideStanding(job).state === "set_aside"
  ).length;
  const awaitingSignOffJobs = Math.max(
    0,
    completedJobs.length - signedOffJobs - setAsideJobs
  );
  const activeRuntimes = runtimes.filter((runtime) => runtime.state === "running").length;
  const availableWorkers = workers.filter((worker) => isWorkerAvailableForNewTask(worker)).length;
  const humanWorkers = workers.filter((worker) => worker.kind === "human").length;
  const aiWorkers = workers.filter((worker) => worker.kind === "ai" || !worker.kind).length;
  const ratioLabel = formatHumanToAiRatio(humanWorkers, aiWorkers);
  const workerRatioDetail = ratioLabel
    ? ` (${humanWorkers} human${humanWorkers === 1 ? "" : "s"} · ${aiWorkers} AI · ${ratioLabel})`
    : "";
  const oversightStatuses = listFunctionOversightStatuses();
  const tamperedOversight = oversightStatuses.filter((item) => !item.verified);
  const trippedOversight = oversightStatuses.filter(
    (item) => item.verified && item.state.tripped
  );
  const openHumanTasks = tasks.filter((task) => task.status === "open").length;
  const openHandBacks = listOpenHandBacks().length;
  const handBackSection = formatHandBackWaitingSection();
  const pendingSignOffChanges = formatWaitingSignOffChanges();

  // Build deduplicated lists of tasks waiting to start vs. waiting for sign-off.
  const jobsById = new Map(jobs.map((job) => [job.id, job]));
  const approvalStartItems: Array<{ readonly id: string; readonly title: string }> = [];
  const invalidatedApprovalIds: string[] = [];
  const seenApprovalIds = new Set<string>();
  for (const chain of approvals) {
    if (seenApprovalIds.has(chain.jobId)) continue;
    const job = jobsById.get(chain.jobId);
    if (job && (job.status === "completed" || job.status === "failed")) continue;
    const integrity = inspectApprovalChainIntegrity(chain, job);
    if (!integrity.valid) {
      seenApprovalIds.add(chain.jobId);
      invalidatedApprovalIds.push(chain.jobId);
      continue;
    }
    if (chain.status !== "pending") continue;
    seenApprovalIds.add(chain.jobId);
    approvalStartItems.push({
      id: chain.jobId,
      title: resolveInlineTaskTitle(job?.task, jobsById),
    });
  }
  for (const job of jobs) {
    if (job.status !== "awaiting_approval" || seenApprovalIds.has(job.id)) continue;
    seenApprovalIds.add(job.id);
    approvalStartItems.push({
      id: job.id,
      title: resolveInlineTaskTitle(job.task, jobsById),
    });
  }

  const signOffItems = listJobsWaitingForSignOff().map((job) => ({
    id: job.id,
    title: resolveInlineTaskTitle(job.task, jobsById),
  }));

  if (enterprises.length === 0) {
    return [
      {
        actor: "Arturo",
        label: "Welcome",
        body: [
          "Build and operate an AI-native company from one place.",
          "Each step below is a command you type. Start at the top:",
          "",
          "1  Set up your business",
          "   /setup         Arturo asks about your business and sets it up (or /enterprise)",
          "",
          "2  Add the ongoing areas of work (Arturo calls these Functions)",
          "   /next          Arturo recommends the Functions to create",
          "",
          "3  Put a team behind them (AI Workers, and you for sign-off)",
          "   /staff         Arturo proposes who does the work",
          "",
          "4  Give it work",
          "   /suggest       Arturo proposes the first tasks to do",
          "",
          'In a hurry? Just describe what you want in plain English with',
          '/ask "<what you want done>", and Arturo plans it, routes it to the',
          "right Workers, applies your sign-off rules, and keeps a full history.",
          "Nothing runs until you say so.",
        ].join("\n"),
      },
    ];
  }

  // 1. Action-first triage: put anything needing a human at the very top.
  const attentionLines: string[] = [];
  if (tamperedOversight.length > 0) {
    // Never interpolate untrusted fields (such as auditAssignee/setBy) from a tampered rule.
    const labels = tamperedOversight.map(
      (item) =>
        definitions.find((def) => def.id === item.rule.functionId)?.label ??
        "unknown area"
    );
    const firstLabel = labels[0] ?? "Area";
    attentionLines.push(
      `[SAFETY RULE TAMPERED] ${labels.join(", ")} PAUSED — safety rule FAILED HMAC INTEGRITY (${openHumanTasks} open human task${openHumanTasks === 1 ? "" : "s"}).`,
      "  Step 1: Run /human-tasks and /governance to inspect what changed.",
      `  Step 2: Save a fresh safety rule: /function update "${firstLabel}" --circuit-breaker 3/4/20 --as "<your name>"`
    );
  } else if (trippedOversight.length > 0) {
    const labels = trippedOversight.map(
      (item) =>
        definitions.find((def) => def.id === item.rule.functionId)?.label ??
        item.rule.functionId
    );
    const firstTrip = trippedOversight[0]!;
    const areaDisplay = labels.map((l) => `"${l}"`).join(", ");
    const taskCountNote =
      openHumanTasks > 0
        ? ` (${openHumanTasks} open human task${openHumanTasks === 1 ? "" : "s"})`
        : "";
    attentionLines.push(
      `[STOPPED FOR SAFETY] ${areaDisplay} ${labels.length === 1 ? "was" : "were"} paused${taskCountNote}.`,
      `Why: ${formatPlainSafetyStopReason(firstTrip.state.tripReason)}`,
      "Step 1: Run /human-tasks to read what went wrong.",
      "Step 2: Once fixed, run /resume to turn it back on."
    );
  }

  if (invalidatedApprovalIds.length > 0) {
    if (attentionLines.length > 0) attentionLines.push("");
    attentionLines.push(
      `[ALERT] ${invalidatedApprovalIds.length} approval record${
        invalidatedApprovalIds.length === 1 ? "" : "s"
      } INVALIDATED (${invalidatedApprovalIds.join(", ")}) — run /approvals to inspect.`
    );
  }

  if (approvalStartItems.length > 0) {
    if (attentionLines.length > 0) attentionLines.push("");
    attentionLines.push("Tasks waiting for approval to start:");
    approvalStartItems.slice(0, MAX_INLINE_ATTENTION_TASKS).forEach((item, index) => {
      attentionLines.push(`${index + 1}. ${item.title}`);
    });
    const extraApprovals = approvalStartItems.length - MAX_INLINE_ATTENTION_TASKS;
    if (extraApprovals > 0) {
      attentionLines.push(`+${extraApprovals} more (run /approvals to see all)`);
    }
    const firstId = approvalStartItems[0]!.id;
    attentionLines.push(
      `Run /approve ${firstId} to approve it (or /approvals to inspect).`
    );
  }

  if (signOffItems.length > 0) {
    if (attentionLines.length > 0) attentionLines.push("");
    attentionLines.push("Tasks waiting for sign-off:");
    signOffItems.slice(0, MAX_INLINE_ATTENTION_TASKS).forEach((item, index) => {
      attentionLines.push(`${index + 1}. ${item.title}`);
    });
    const extraSignOffs = signOffItems.length - MAX_INLINE_ATTENTION_TASKS;
    if (extraSignOffs > 0) {
      attentionLines.push(`+${extraSignOffs} more (run /waiting to see all)`);
    }
    attentionLines.push(
      "Run /signoff to read and sign off a finished task."
    );
  }

  if (openHumanTasks > 0 && tamperedOversight.length === 0 && trippedOversight.length === 0) {
    if (attentionLines.length > 0) attentionLines.push("");
    attentionLines.push(
      `${openHumanTasks} human task${openHumanTasks === 1 ? "" : "s"} waiting — run /human-tasks.`
    );
  }
  if (handBackSection) {
    if (attentionLines.length > 0) attentionLines.push("");
    attentionLines.push(handBackSection);
  }
  if (pendingSignOffChanges.length > 0) {
    if (attentionLines.length > 0) attentionLines.push("");
    attentionLines.push(...pendingSignOffChanges);
  }

  // 2. Compact business + work pulse (omit zero-value counters so nothing adds noise).
  const businessLines: string[] = [];
  for (const enterprise of enterprises) {
    const owned = definitions.filter((definition) => definition.enterpriseId === enterprise.id);
    businessLines.push(enterprise.name);
    const mission = enterprise.mission || enterprise.description;
    if (mission) {
      businessLines.push(`Purpose: ${mission}`);
    }
    if (owned.length === 0) {
      businessLines.push("Areas: none set up yet");
    } else {
      const areaStatuses = owned.map((def) => {
        const rt = runtimes.find((r) => r.id === def.runtimeId || r.id === def.id);
        const inFlight = jobs.filter(
          (job) =>
            job.businessFunctionId === def.id &&
            (job.status === "running" || job.status === "queued")
        ).length;
        const staffedCount = listStaffingAssignments(def.id).length;
        const stateLabel =
          rt?.state === "paused"
            ? "paused"
            : inFlight > 0
              ? `working (${inFlight} task${inFlight === 1 ? "" : "s"})`
              : rt?.state === "running"
                ? "ready"
                : staffedCount > 0
                  ? "ready (on demand)"
                  : "unstaffed";
        const priority =
          stateLabel === "paused"
            ? 0
            : stateLabel.startsWith("working")
              ? 1
              : stateLabel === "unstaffed"
                ? 2
                : 3;
        return { label: def.label, stateLabel, priority };
      });
      // Show paused or busy areas first if truncated (> 6 areas).
      const ordered =
        areaStatuses.length > 6
          ? [...areaStatuses].sort((a, b) => a.priority - b.priority)
          : areaStatuses;
      const visible = ordered.slice(0, 6);
      const hiddenCount = ordered.length - visible.length;
      const maxQuotedWidth = Math.max(...visible.map((area) => area.label.length + 2));
      businessLines.push("Areas:");
      visible.forEach((area) => {
        const quoted = `"${area.label}"`;
        const pad = " ".repeat(Math.max(1, maxQuotedWidth - quoted.length + 1));
        businessLines.push(`${quoted}${pad}${area.stateLabel}`);
      });
      if (hiddenCount > 0) {
        businessLines.push(`+${hiddenCount} more (run /functions to see all)`);
      }
    }
  }

  const workParts: string[] = [];
  if (jobs.length > 0) {
    const taskBreakdown: string[] = [];
    if (signedOffJobs > 0) {
      taskBreakdown.push(`${signedOffJobs} signed off`);
    }
    if (awaitingSignOffJobs > 0) {
      taskBreakdown.push(`${awaitingSignOffJobs} awaiting sign-off`);
    }
    if (setAsideJobs > 0) {
      taskBreakdown.push(`${setAsideJobs} set aside`);
    }
    const summary =
      taskBreakdown.length > 0
        ? `${taskBreakdown.join(", ")} (${jobs.length} total)`
        : `0/${jobs.length} tasks finished`;
    workParts.push(summary);
  }
  if (workers.length > 0) {
    workParts.push(`${availableWorkers}/${workers.length} workers ready${workerRatioDetail}`);
  }
  if (runs.length > 0) {
    workParts.push(`${runs.length} workflow${runs.length === 1 ? "" : "s"}`);
  }
  if (openHandBacks > 0) {
    workParts.push(`${openHandBacks} handed back`);
  }
  if (workParts.length > 0) {
    businessLines.push("", `Work   ${workParts.join(" · ")}`);
  }

  // 3. Compact safety summary with automatic plain-text alerts for any exception.
  const safetyLines = formatCompactSafetyOverviewLines();

  // 4. Plain-English next step (only when nothing already filled `Needs you now`).
  const isTeamStaffed = humanWorkers > 0 && aiWorkers > 0;
  const nextStepBody =
    attentionLines.length > 0
      ? undefined
      : definitions.length === 0
        ? `Run /next "${enterprises[0]!.name}" to set up your first areas of work.`
        : !isTeamStaffed
          ? 'Run /staff to build your team, then /suggest to see what they can do.'
          : activeRuntimes === 0
            ? "Your team is ready. Type what you want done in plain English, run /suggest for task ideas, or /timeline to review history."
            : "Everything is running smoothly. Type what you want done in plain English, or run /timeline to see what happened.";

  return [
    ...(attentionLines.length > 0
      ? [
          {
            actor: "Arturo" as const,
            label: "Needs you now",
            body: attentionLines.join("\n"),
          },
        ]
      : []),
    {
      actor: "Arturo",
      label: "Your business",
      body: businessLines.join("\n"),
    },
    {
      actor: "Governance",
      label: "Safety",
      body: safetyLines.join("\n"),
    },
    ...(nextStepBody
      ? [
          {
            actor: "Arturo" as const,
            label: "Next step",
            body: nextStepBody,
          },
        ]
      : []),
  ];
}

/** What's waiting: its own section for handed-back drafts, plus any other waits. */
export function createWhatsWaitingEntries(): readonly WorkStreamEntry[] {
  const section = formatHandBackWaitingSection();
  const signOff = formatSignOffHomeLines();
  const signOffEntry: WorkStreamEntry[] = signOff.length ? [{ actor: "Arturo", label: "Sign-offs", body: signOff.join("\n") }] : [];
  if (!section) {
    return [{
      actor: "Arturo",
      label: "What's waiting",
      body: "Nothing needs a new signer.",
    }, ...signOffEntry];
  }
  return [{
    actor: "Arturo",
    label: "What's waiting",
    body: section,
  }, ...signOffEntry];
}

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
import { listRuntimeEventStore } from "../runtime/runtimeEventStore";
import { listAllOperationalMemory } from "../memory/operationalMemoryStore";
import type { WorkStreamEntry } from "./uiState";
import { formatHandBackCount, formatHandBackWaitingSection, listOpenHandBacks } from "../staffing/handBack";
import { formatSignOffHomeLines } from "../business/signOffHomeLines";
import { listFunctionOversightStatuses } from "../runtime/oversightGovernance";
import { formatLiveGovernancePostureLines } from "./uiGovernanceSummary";
import { formatHumanToAiRatio } from "./uiWorkerEntries";

function percentage(part: number, total: number): string {
  return total === 0 ? "—" : `${Math.round((part / total) * 100)}%`;
}

/** Builds a truthful, investor-friendly view of the current operating system. */
export function createUiOverviewEntries(): readonly WorkStreamEntry[] {
  const enterprises = listEnterprises();
  const definitions = listBusinessFunctionDefinitions();
  const runtimes = listBusinessFunctions();
  const workers = listWorkers();
  const jobs = listJobs();
  const runs = listWorkflowRuns();
  const tasks = listHumanTasks();
  const approvals = listApprovalChains();
  const events = listRuntimeEventStore();
  const memory = listAllOperationalMemory();
  const completedJobs = jobs.filter((job) => job.status === "completed").length;
  const activeRuntimes = runtimes.filter((runtime) => runtime.state === "running").length;
  const waiting = approvals.filter((chain) => chain.status === "pending").length;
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

  return [
    {
      actor: "Arturo",
      label: "Enterprise overview",
      body: [
        `${enterprises.length} enterprise${enterprises.length === 1 ? "" : "s"}  ·  ${definitions.length} ongoing Functions  ·  ${activeRuntimes}/${runtimes.length} Functions running`,
        "",
        ...enterprises.map((enterprise) => {
          const owned = definitions.filter((definition) => definition.enterpriseId === enterprise.id);
          return `${enterprise.name}\n  ${enterprise.mission || enterprise.description || "Mission not yet defined"}\n  ${owned.length} Functions · ${enterprise.status}`;
        }),
      ].join("\n"),
    },
    {
      actor: "Work",
      label: "Execution pulse",
      body: [
        `Tasks completed      ${completedJobs}/${jobs.length} (${percentage(completedJobs, jobs.length)})`,
        `Workflow runs        ${runs.length}`,
        `Workers available    ${availableWorkers}/${workers.length}${workerRatioDetail}`,
        `Human tasks          ${tasks.length}`,
        `Approvals waiting    ${waiting}`,
        ...(listOpenHandBacks().length ? [formatHandBackCount(listOpenHandBacks().length)] : []),
      ].join("\n"),
    },
    {
      actor: "Governance",
      label: "Trust layer",
      body: [
        ...formatLiveGovernancePostureLines(),
        "",
        `${events.length} durable operational events · ${memory.length} retained operational lessons · ${approvals.length} governed decision chain${approvals.length === 1 ? "" : "s"}`,
        "Every action remains inspectable through /events, /timeline, /tasks, /memory, and /governance.",
      ].join("\n"),
    },
    ...(formatHandBackWaitingSection()
      ? [{
          actor: "Arturo" as const,
          label: "What's waiting",
          body: formatHandBackWaitingSection() as string,
        }]
      : []),
    ...((): WorkStreamEntry[] => {
      const signOff = formatSignOffHomeLines();
      return signOff.length ? [{ actor: "Arturo", label: "Sign-offs", body: signOff.join("\n") }] : [];
    })(),
    {
      actor: "Arturo",
      label: "Next move",
      body: tamperedOversight.length > 0
        ? (() => {
            // Never interpolate untrusted fields (such as auditAssignee/setBy) from a tampered rule.
            const labels = tamperedOversight.map(
              (item) =>
                definitions.find((def) => def.id === item.rule.functionId)?.label ??
                "unknown Function"
            );
            const firstLabel = labels[0] ?? "Function";
            return [
              `${tamperedOversight.length} oversight rule${tamperedOversight.length === 1 ? "" : "s"} FAILED HMAC INTEGRITY — ${labels.join(", ")} PAUSED (${openHumanTasks} open Human Task${openHumanTasks === 1 ? "" : "s"}).`,
              `Inspect with /human-tasks and /governance, then re-sign oversight as an authorised human:`,
              `  /function update "${firstLabel}" --circuit-breaker 3/4/20 --as "<your name>"`,
            ].join("\n");
          })()
        : trippedOversight.length > 0
          ? (() => {
              const labels = trippedOversight.map(
                (item) =>
                  definitions.find((def) => def.id === item.rule.functionId)?.label ??
                  item.rule.functionId
              );
              const firstLabel = labels[0] ?? "Function";
              const firstAssignee =
                trippedOversight[0]!.rule.auditAssignee ??
                trippedOversight[0]!.rule.setBy;
              return [
                `${trippedOversight.length} circuit breaker${trippedOversight.length === 1 ? "" : "s"} TRIPPED — ${labels.join(", ")} PAUSED (${openHumanTasks} open Human Task${openHumanTasks === 1 ? "" : "s"}).`,
                `Inspect with /human-tasks and /governance, then reset when resolved:`,
                `  /function update "${firstLabel}" --reset-circuit-breaker --as "${firstAssignee}"`,
              ].join("\n");
            })()
          : waiting > 0
            ? "A human decision is waiting. Use /approvals to inspect the governance gate."
            : definitions.length === 0
              ? `Use /next "${enterprises[0].name}" to design the first Functions.`
              : activeRuntimes === 0
                ? 'Use /staff to staff the Functions, then /suggest to see what they could do, or /function start "<function-name>" to let one run on its own.'
                : "The operating model is live. Enter a plain-English objective or inspect /timeline for execution evidence.",
    },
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

/**
 * Cohesive helpers for the `/signoff`, `/resume`, and `/approve` terminal
 * flows, extracted from `uiCommandHandlers.ts` so sign-off task previews,
 * approver/signer eligibility, and paused-area listing can be maintained and
 * tested independently.
 */

import { listBusinessFunctionDefinitions } from "../business/businessFunctionDefinitionStore";
import { isApprovalCapableMode } from "../control/humanWorkerMode";
import { listWorkers } from "../control/workers";
import { maySignOff } from "../identity/companySignIn";
import { getJob, listJobs, type Job } from "../runtime/jobQueue";
import { listFunctionOversightStatuses } from "../runtime/oversightGovernance";
import { readResultSetAsideStanding } from "../runtime/resultSetAside";
import { readResultSignOffStanding } from "../runtime/resultSignOff";
import { withoutEvidenceBanner } from "../runtime/taskExecutor";
import { designatedApproversForFunction } from "../staffing/functionApprovers";
import { getActiveTerminalAccount } from "./uiUserSession";

const SIGNOFF_PREVIEW_MAX_LINES = 14;
const SIGNOFF_PREVIEW_MAX_CHARS = 1000;
const SIGNOFF_ANSI_PATTERN =
  /\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)|[@-Z\\-_])/g;

export interface ResumablePausedArea {
  readonly functionId: string;
  readonly enterpriseId: string;
  readonly label: string;
  readonly reason: string;
}

/**
 * Returns eligible approval-capable human names for a Job, narrowed to any
 * designated approvers for the Job's Business Function.
 */
export function approverNamesForJob(jobId: string): readonly string[] {
  const capable = listWorkers()
    .filter(
      (worker) =>
        worker.kind === "human" &&
        !worker.system &&
        worker.availability !== "offline" &&
        isApprovalCapableMode(worker.humanMode)
    )
    .map((worker) => worker.displayName ?? worker.name);

  const designated = designatedApproversForFunction(
    getJob(jobId)?.businessFunctionId
  );

  if (designated.length === 0) return capable;

  return capable.filter((name) =>
    designated.some(
      (approver: string) => approver.toLowerCase() === name.toLowerCase()
    )
  );
}

/** Completed Tasks that have not yet been signed off or set aside by a person. */
export function unsignedCompletedTasks(): Job[] {
  return listJobs()
    .filter((job) => {
      if (job.status !== "completed") return false;
      if (readResultSignOffStanding(job).state === "signed") return false;
      if (readResultSetAsideStanding(job).state === "set_aside") return false;
      return true;
    })
    .reverse();
}

/** Eligible human signer names for a Task (or any registered humans if none match yet). */
export function signerNamesForTask(taskId: string): string[] {
  const fromApprovers = approverNamesForJob(taskId);
  if (fromApprovers.length > 0) return [...fromApprovers];
  return listWorkers()
    .filter((worker) => worker.kind === "human")
    .map((worker) => worker.displayName?.trim() || worker.name);
}

/** True when the active terminal session matches the given signer name. */
export function isVerifiedActiveSessionFor(signer: string | undefined): boolean {
  if (!signer?.trim()) return false;
  const account = getActiveTerminalAccount();
  if (!account) return false;
  const target = signer.trim().toLowerCase();
  return (
    account.workerName.trim().toLowerCase() === target ||
    account.displayName.trim().toLowerCase() === target
  );
}

/** Formats a concise, ANSI-stripped plain-English task title for sign-off menus. */
export function shortSignOffTaskTitle(
  taskId: string,
  seen: ReadonlySet<string> = new Set()
): string {
  const job = getJob(taskId);
  const raw = (job?.task ?? taskId)
    .replace(SIGNOFF_ANSI_PATTERN, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!raw) return taskId;
  const reviewMatch = raw.match(/^Review the result of ([^\s]+) against\b/i);
  if (reviewMatch) {
    const refId = reviewMatch[1]!;
    if (!seen.has(refId) && getJob(refId)?.task) {
      const nextSeen = new Set(seen);
      nextSeen.add(refId);
      const refTitle = shortSignOffTaskTitle(refId, nextSeen);
      const maxInner = 68 - 'Review ""'.length;
      const inner =
        refTitle.length <= maxInner
          ? refTitle
          : `${refTitle.slice(0, maxInner - 1).trimEnd()}…`;
      return `Review "${inner}"`;
    }
  }
  return raw.length <= 68 ? raw : `${raw.slice(0, 67).trimEnd()}…`;
}

/** Builds the plain-English preview lines shown before confirming a `/signoff`. */
export function formatSignOffTaskPreviewLines(taskId: string): readonly string[] {
  const job = getJob(taskId);
  if (!job) {
    return [`Task: ${taskId}`];
  }
  const cleanOutput = (withoutEvidenceBanner(job.output) ?? job.output ?? "(no output)")
    .replace(/\r\n/g, "\n")
    .replace(SIGNOFF_ANSI_PATTERN, "")
    .trim();
  const rawLines = cleanOutput.split("\n");
  let preview = rawLines.slice(0, SIGNOFF_PREVIEW_MAX_LINES).join("\n");
  let truncated = rawLines.length > SIGNOFF_PREVIEW_MAX_LINES;
  if (preview.length > SIGNOFF_PREVIEW_MAX_CHARS) {
    preview = `${preview.slice(0, SIGNOFF_PREVIEW_MAX_CHARS).trimEnd()}…`;
    truncated = true;
  }
  const isVerifiedDeterministic = Boolean(job.output?.startsWith("VERIFIED EVIDENCE"));
  const authorLine = isVerifiedDeterministic
    ? `Produced by: ${job.selectedWorker ?? job.worker ?? "Arturo"} (deterministic checklist)`
    : `Written by: ${job.selectedWorker ?? job.worker ?? "AI worker"} (AI model — nobody has checked it yet)`;
  return [
    `Task: ${shortSignOffTaskTitle(job.id)} (${job.id})`,
    authorLine,
    "",
    preview,
    ...(truncated
      ? ["", `(Preview cut short — run /task inspect ${job.id} to read the full result.)`]
      : []),
  ];
}

/** Lists verified tripped areas that can safely be resumed via `/resume`. */
export function listResumablePausedAreas(): ResumablePausedArea[] {
  const definitions = listBusinessFunctionDefinitions();
  return listFunctionOversightStatuses()
    .filter((item) => item.verified && item.state.tripped)
    .map((item) => {
      const def = definitions.find((d) => d.id === item.rule.functionId);
      const rawReason = item.state.tripReason ?? "A safety check failed.";
      const plainReason = /deterministic telemetry/i.test(rawReason)
        ? "A safety test failed on a test server (live servers untouched)."
        : rawReason;
      return {
        functionId: item.rule.functionId,
        enterpriseId: item.rule.enterpriseId,
        label: def?.label ?? item.rule.functionId,
        reason: plainReason,
      };
    });
}

/** Returns registered humans allowed to sign off and resume a paused area. */
export function allowedResumeSignersForEnterprise(
  enterpriseId: string
): readonly string[] {
  return listWorkers()
    .filter((worker) => worker.kind === "human")
    .map((worker) => worker.displayName?.trim() || worker.name)
    .filter((name) => maySignOff(enterpriseId, name));
}

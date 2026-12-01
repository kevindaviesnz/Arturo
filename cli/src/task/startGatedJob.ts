/**
 * Every way of starting work that is not a person's /task goes through here
 * (start-check work list A2, 1 Dec 2026): workflows, delegation, kernel
 * dispatch, a workflow's later steps and revisions, client intake and
 * /workflow-run. It runs the one start check (checkTaskStart in
 * task/taskStartCheck.ts) before anything is written, then queues the Task,
 * and holds it for the business's first go-ahead when the check says so,
 * exactly as createTask does.
 *
 * Only this module, createTask and the job queue itself may call enqueueJob
 * (task/startPaths.test.ts fails CI otherwise).
 *
 * SIDE EFFECT: Writes a Task, and may write an approval chain and hold the Task.
 */

import { createJobApprovalChain } from "../runtime/approvalRuntime";
import { getApprovalChain } from "../runtime/approvalChainStore";
import { enqueueJob, getJob, requestJobApproval, type Job, type JobRoutingMetadata } from "../runtime/jobQueue";
import { checkTaskStart, FIRST_TASK_GO_AHEAD_RULE_ID, type TaskStartInput } from "./taskStartCheck";

export type GatedStartOutcome =
  | { readonly started: true; readonly job: Job; readonly heldForGoAhead: boolean }
  | { readonly started: false; readonly code: string; readonly message: string };

/**
 * Holds a new Task for the business's first go-ahead: a signed approval
 * chain marked as the first Task's, released only by /approve
 * (runtime/approvalGate.ts). A Task that already carries a chain (a review
 * step) keeps it, and that decision is the go-ahead.
 *
 * SIDE EFFECT: May write an approval chain and change the Task's status.
 */
export function holdForFirstGoAhead(job: Job): Job {
  if (!getApprovalChain(job.id)) {
    createJobApprovalChain(job.id, 1, undefined, FIRST_TASK_GO_AHEAD_RULE_ID);
  }
  const current = getJob(job.id) ?? job;
  return current.status === "queued" ? requestJobApproval(job.id) : current;
}

/**
 * Checks, then queues. Nothing is written when the check refuses.
 *
 * SIDE EFFECT: See the module comment.
 */
export function startGatedJob(input: {
  readonly task: string;
  readonly worker: string | undefined;
  readonly routing: JobRoutingMetadata;
  readonly start: TaskStartInput;
}): GatedStartOutcome {
  const decision = checkTaskStart(input.start);
  if (!decision.ok) return { started: false, code: decision.code, message: decision.message };
  const job = enqueueJob(input.task, input.worker, {
    ...input.routing,
    ...(decision.workType ? { workType: decision.workType } : {}),
  });
  if (!decision.holdForGoAhead) return { started: true, job, heldForGoAhead: false };
  return { started: true, job: holdForFirstGoAhead(job), heldForGoAhead: true };
}

/**
 * The same, for a caller that throws on refusal (runtime code paths that
 * already report errors by throwing).
 *
 * SIDE EFFECT: See the module comment.
 */
export function startGatedJobOrThrow(input: Parameters<typeof startGatedJob>[0]): { readonly job: Job; readonly heldForGoAhead: boolean } {
  const outcome = startGatedJob(input);
  if (!outcome.started) throw new Error(outcome.message);
  return outcome;
}

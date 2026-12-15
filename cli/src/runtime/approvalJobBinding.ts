import crypto from "node:crypto";

/**
 * Subset of Job fields that define *what* a human go-ahead authorises.
 *
 * Excludes mutable lifecycle state (status, timestamps, outputs, errors, review
 * tokens) so legitimate queue/execution transitions keep the same hash while
 * any tampering with the work definition invalidates the signed approval.
 */
export type ApprovalBoundJobFields = {
  readonly id: string;
  readonly task: string;
  readonly worker?: string;
  readonly selectedWorker?: string;
  readonly requiredCapabilities?: readonly string[];
  readonly enterpriseId?: string;
  readonly businessFunctionId?: string;
  readonly clientId?: string;
  readonly workId?: string;
  readonly workType?: string;
  readonly webSearchQuery?: string;
  readonly procedureRef?: string;
  readonly inputArtefactRefs?: readonly string[];
  readonly artefactApprovalDependencies?: readonly string[];
  readonly sourceTaskId?: string;
  readonly sourceHumanTaskId?: string;
};

/**
 * Computes a deterministic SHA-256 hex digest over the canonical definition of
 * a Job so signed approval requirements and decisions bind *what* was approved,
 * not only the Job ID.
 *
 * PURE: No side effects.
 */
export function computeApprovalJobContentHash(
  job: ApprovalBoundJobFields
): string {
  const canonical = JSON.stringify({
    purpose: "approval-job-binding",
    version: 1,
    id: job.id,
    task: job.task,
    worker: job.worker ?? null,
    selectedWorker: job.selectedWorker ?? null,
    requiredCapabilities: [...(job.requiredCapabilities ?? [])].sort(),
    enterpriseId: job.enterpriseId ?? null,
    businessFunctionId: job.businessFunctionId ?? null,
    clientId: job.clientId ?? null,
    workId: job.workId ?? null,
    workType: job.workType ?? null,
    webSearchQuery: job.webSearchQuery ?? null,
    procedureRef: job.procedureRef ?? null,
    inputArtefactRefs: [...(job.inputArtefactRefs ?? [])].sort(),
    artefactApprovalDependencies: [
      ...(job.artefactApprovalDependencies ?? []),
    ].sort(),
    sourceTaskId: job.sourceTaskId ?? null,
    sourceHumanTaskId: job.sourceHumanTaskId ?? null,
  });

  return crypto.createHash("sha256").update(canonical).digest("hex");
}

export type ApprovalJobLookup = (
  jobId: string
) => ApprovalBoundJobFields | undefined;

let approvalJobLookup: ApprovalJobLookup | undefined;

/**
 * Registers the live job lookup used when binding approval chains and
 * decisions to a Job's canonical content hash. Lives in this leaf module so
 * `jobQueue.ts` never collides with circular imports through `approvalRuntime.ts`.
 *
 * SIDE EFFECT: Sets module-level lookup callback.
 */
export function registerApprovalJobLookup(lookup: ApprovalJobLookup): void {
  approvalJobLookup = lookup;
}

/**
 * Looks up a live Job's approval-bound fields using the registered lookup.
 *
 * SIDE EFFECT: Calls the registered job lookup callback.
 */
export function lookupApprovalBoundJob(
  jobId: string
): ApprovalBoundJobFields | undefined {
  return approvalJobLookup?.(jobId);
}

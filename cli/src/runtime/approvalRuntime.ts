import { authenticatedUserId } from "../identity/authenticatedContext";
import {
  addApprovalDecision,
  countApprovals,
  createApprovalChain,
  getApprovalChain,
  storeApprovalChain,
  type ApprovalChain,
  type ApprovalDecisionKind,
} from "./approvalChainStore";

import {
  createApprovalDecisionPayload,
  createSignedApprovalDecision,
} from "./approvalDecisionSigning";
import {
  getActivePersonalKeyEnrolledAt,
  getUnlockedPersonalKeyId,
  signPayloadWithPersonalKey,
} from "../identity/personSigningKeys";

import {
  verifyApprovalRequirementsSignature,
  withRequirementsSignature,
} from "./approvalRequirementsSigning";

import {
  computeApprovalJobContentHash,
  lookupApprovalBoundJob,
  registerApprovalJobLookup,
  type ApprovalBoundJobFields,
} from "./approvalJobBinding";
export { registerApprovalJobLookup } from "./approvalJobBinding";

import type {
  ApprovalPolicy,
} from "./approvalPolicy";

import {
  getLocalApprovalSigningSecret,
} from "./runtimeSecrets";

function resolveJobContentHash(jobId: string, explicitHash?: string): string | undefined {
  if (explicitHash !== undefined) return explicitHash;
  const job = lookupApprovalBoundJob(jobId);
  return job ? computeApprovalJobContentHash(job) : undefined;
}

/**
 * Gets the approval signing secret at decision-signing time.
 *
 * @returns Approval signing secret.
 *
 * SIDE EFFECT: Reads process.env.
 */
export function getRuntimeApprovalSigningSecret(): string {
  return getLocalApprovalSigningSecret();
}

/**
 * Creates and stores an approval chain for a job.
 *
 * @param jobId Job id.
 * @param requiredApprovals Required approval count.
 * @param policy Optional approval policy.
 * @returns Stored approval chain.
 *
 * SIDE EFFECT: Mutates approval chain store.
 */
export function createJobApprovalChain(
  jobId: string,
  requiredApprovals: number,
  policy?: ApprovalPolicy,
  governancePolicyId?: string,
  jobContentHash?: string
): ApprovalChain {
  const effectiveJobHash = resolveJobContentHash(jobId, jobContentHash);
  return storeApprovalChain(
    withRequirementsSignature(
      createApprovalChain(
        jobId,
        requiredApprovals,
        policy,
        governancePolicyId,
        effectiveJobHash
      ),
      getRuntimeApprovalSigningSecret()
    )
  );
}

/**
 * Says why a chain must not release its work yet, or undefined if it may.
 *
 * `approveJobInChain` records a decision; it does not decide that the work may
 * run. Those are different questions and the callers were conflating them: both
 * `/approve` and the review link took "the decision was recorded" as "the work
 * is approved", and released it. A chain already rejected by someone else came
 * back from the store unchanged — correctly, the store refuses to add to a
 * settled chain — and the caller queued the Task anyway, recorded the Artefact
 * decision as approved, completed the run step, queued the next Workflow step
 * and announced "The work will run now" directly under "Approval status:
 * rejected". A chain still short of its required approvals released on the
 * first one.
 *
 * The executor does fail closed on a rejected chain, so the Task itself errored
 * rather than running. That is the last line of defence, not the only one, and
 * nothing downstream of it was protected.
 *
 * Both decision surfaces call this before any release effect, so the answer
 * cannot differ between them.
 *
 * PURE: No side effects.
 */
export function refuseApprovalRelease(
  chain: ApprovalChain,
  job?: ApprovalBoundJobFields
): string | undefined {
  const liveJob = job ?? lookupApprovalBoundJob(chain.jobId);
  if (liveJob) {
    const liveHash = computeApprovalJobContentHash(liveJob);
    if (chain.jobContentHash !== undefined && chain.jobContentHash !== liveHash) {
      return `Task ${chain.jobId} changed after approval was requested. Release refused; submit and approve a fresh Task.`;
    }
    const decisionMismatch = chain.decisions.some(
      (decision) =>
        (decision.jobContentHash !== undefined && decision.jobContentHash !== liveHash) ||
        (chain.jobContentHash !== undefined &&
          decision.decision === "approved" &&
          decision.jobContentHash === undefined)
    );
    if (decisionMismatch) {
      return `Task ${chain.jobId} no longer matches what was signed. Release refused; submit and approve a fresh Task.`;
    }
  }

  if (
    chain.requirementsSignature !== undefined &&
    !verifyApprovalRequirementsSignature(
      chain,
      getRuntimeApprovalSigningSecret()
    )
  ) {
    return `Task ${chain.jobId} approval requirements failed integrity verification. Release refused; submit and approve a fresh Task.`;
  }

  if (chain.status === "approved") return undefined;

  if (chain.status === "rejected") {
    return `Task ${chain.jobId} has already been rejected. That decision stands and the work will not run.`;
  }

  const outstanding = Math.max(
    1,
    chain.requiredApprovals
  ) - countApprovals(chain);

  // A policy-governed chain counts named approvers rather than a bare total, so
  // a subtraction would be a guess. Say what is true either way: not yet.
  if (chain.policy || outstanding < 1) {
    return `Task ${chain.jobId} is not fully approved yet. The decision is recorded; the work stays held until the approval policy is satisfied.`;
  }

  return `Task ${chain.jobId} still needs ${outstanding} more approval${
    outstanding === 1 ? "" : "s"
  }. The decision is recorded; the work stays held until then.`;
}

/**
 * Approves a job approval chain.
 *
 * @param jobId Job id.
 * @param worker Approving worker.
 * @param timestamp Decision timestamp.
 * @returns Updated approval chain.
 *
 * SIDE EFFECT:
 * - Reads approval signing secret from process.env.
 * - Mutates approval chain store.
 */
export function approveJobInChain(
  jobId: string,
  worker: string,
  timestamp = Date.now(),
  kind?: ApprovalDecisionKind,
  identity?: { readonly checked: boolean; readonly userId?: string }
): ApprovalChain {
  const chain =
    getApprovalChain(
      jobId
    );

  if (!chain) {
    throw new Error(
      `Approval chain not found: ${jobId}`
    );
  }

  const liveJob = lookupApprovalBoundJob(jobId);
  const liveHash = resolveJobContentHash(jobId);
  if (
    chain.jobContentHash !== undefined &&
    liveHash !== undefined &&
    chain.jobContentHash !== liveHash
  ) {
    throw new Error(
      `Task ${jobId} changed after approval was requested — refusing to record approval on a modified Task.`
    );
  }
  const boundHash = liveHash ?? chain.jobContentHash;
  const personalKeyId = getUnlockedPersonalKeyId(liveJob?.enterpriseId, worker);
  if (
    !personalKeyId &&
    getActivePersonalKeyEnrolledAt(liveJob?.enterpriseId, worker) !== undefined
  ) {
    throw new Error(
      `${worker} has an active personal signing key that is locked. Unlock your personal key before recording an approval.`
    );
  }
  const baseDecision = {
    worker,
    ...(identity?.userId ?? authenticatedUserId() ? { userId: identity?.userId ?? authenticatedUserId() } : {}),
    ...(kind ? { kind } : {}),
    decision: "approved" as const,
    timestamp,
    ...(identity ? { identityChecked: identity.checked } : { identityChecked: false }),
    ...(boundHash !== undefined ? { jobContentHash: boundHash } : {}),
    ...(personalKeyId ? { personalKeyId } : {}),
  };
  const personalSigned = personalKeyId
    ? signPayloadWithPersonalKey(
        liveJob?.enterpriseId,
        worker,
        createApprovalDecisionPayload(baseDecision, jobId)
      )
    : undefined;

  return storeApprovalChain(
    addApprovalDecision(
      chain,
      createSignedApprovalDecision(
        {
          ...baseDecision,
          ...(personalSigned ? { personalKeyId: personalSigned.keyId, personalSignature: personalSigned.signature } : {}),
        },
        jobId,
        getRuntimeApprovalSigningSecret()
      )
    )
  );
}

/**
 * Rejects a job approval chain.
 *
 * @param jobId Job id.
 * @param worker Rejecting worker.
 * @param reason Rejection reason.
 * @param timestamp Decision timestamp.
 * @returns Updated approval chain.
 *
 * SIDE EFFECT:
 * - Reads approval signing secret from process.env.
 * - Mutates approval chain store.
 */
export function rejectJobInChain(
  jobId: string,
  worker: string,
  reason: string,
  timestamp = Date.now(),
  kind?: ApprovalDecisionKind,
  identity?: { readonly checked: boolean; readonly userId?: string }
): ApprovalChain {
  const chain =
    getApprovalChain(
      jobId
    );

  if (!chain) {
    throw new Error(
      `Approval chain not found: ${jobId}`
    );
  }

  const liveHash = resolveJobContentHash(jobId);
  const boundHash = liveHash ?? chain.jobContentHash;

  return storeApprovalChain(
    addApprovalDecision(
      chain,
      createSignedApprovalDecision(
        {
          worker,
          ...(identity?.userId ?? authenticatedUserId() ? { userId: identity?.userId ?? authenticatedUserId() } : {}),
          ...(kind ? { kind } : {}),
          decision: "rejected",
          reason,
          timestamp,
          ...(identity ? { identityChecked: identity.checked } : { identityChecked: false }),
          ...(boundHash !== undefined ? { jobContentHash: boundHash } : {}),
        },
        jobId,
        getRuntimeApprovalSigningSecret()
      )
    )
  );
}

/**
 * Gets approval chain status.
 *
 * @param jobId Job id.
 * @returns Approval status or undefined.
 *
 * SIDE EFFECT: Reads approval chain store.
 */
export function getApprovalStatus(
  jobId: string
):
  | ApprovalChain["status"]
  | undefined {
  return getApprovalChain(
    jobId
  )?.status;
}

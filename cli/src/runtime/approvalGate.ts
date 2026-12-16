import type {
  Job,
} from "./jobQueue";

import type {
  ApprovalChain,
} from "./approvalChainStore";

import {
  countApprovals,
  hasRejection,
  resolveApprovalChainStatus,
} from "./approvalChainStore";

import {
  createApprovalDecisionPayload,
  verifyApprovalDecisionSignature,
} from "./approvalDecisionSigning";
import {
  getActivePersonalKeyEnrolledAt,
  verifyPersonalKeySignature,
} from "../identity/personSigningKeys";

import {
  verifyApprovalRequirementsSignature,
} from "./approvalRequirementsSigning";

import {
  computeApprovalJobContentHash,
} from "./approvalJobBinding";

import {
  getLocalApprovalSigningSecret,
} from "./runtimeSecrets";

export type ApprovalGateState =
  | "not_required"
  | "awaiting_approval"
  | "approved"
  | "rejected";

type ApprovalChainDecision =
  ApprovalChain["decisions"][number];

type SignedApprovalChainDecision =
  ApprovalChainDecision & {
    readonly signature: string;
  };

/**
 * Checks whether an approval decision has a usable signature.
 *
 * @param decision Approval chain decision.
 * @returns True when the decision has a string signature.
 *
 * PURE: No side effects.
 */
export function hasApprovalDecisionSignature(
  decision: ApprovalChainDecision
): decision is SignedApprovalChainDecision {
  return (
    typeof (
      decision as {
        readonly signature?: unknown;
      }
    ).signature === "string"
  );
}

/**
 * Verifies integrity of all signed approval decisions.
 *
 * @param chain Approval chain.
 * @returns True when all signatures are valid.
 *
 * SIDE EFFECT: Reads APPROVAL_SIGNING_SECRET from process.env.
 */
export function verifyApprovalChainIntegrity(
  chain: ApprovalChain,
  enterpriseId?: string
): boolean {
  const secret =
    getLocalApprovalSigningSecret();

  return chain.decisions.every(
    (decision) => {
      if (
        !hasApprovalDecisionSignature(
          decision
        )
      ) {
        return false;
      }

      if (
        !verifyApprovalDecisionSignature(
          decision,
          chain.jobId,
          secret
        )
      ) {
        return false;
      }

      // If co-signed with a personal Ed25519 key (or carrying partial personal
      // signature fields), verify the personal signature fail-closed and bind
      // both personName and enterpriseId.
      if (decision.personalKeyId !== undefined || decision.personalSignature !== undefined) {
        if (!decision.personalKeyId || !decision.personalSignature) {
          return false;
        }
        const check = verifyPersonalKeySignature(
          decision.personalKeyId,
          createApprovalDecisionPayload(decision, chain.jobId),
          decision.personalSignature,
          decision.worker,
          enterpriseId
        );
        if (!check.ok) {
          return false;
        }
      } else if (enterpriseId && decision.decision === "approved") {
        // Downgrade defense: once a person has an active personal signing key
        // enrolled for this business, an approval recorded at or after their
        // enrolment cannot omit the personal Ed25519 co-signature.
        const enrolledAt = getActivePersonalKeyEnrolledAt(enterpriseId, decision.worker);
        if (enrolledAt !== undefined && decision.timestamp >= enrolledAt) {
          return false;
        }
      }

      return true;
    }
  );
}

export type ApprovalChainDisplayIntegrity =
  | { readonly valid: true }
  | { readonly valid: false; readonly reason: string };

/**
 * Re-verifies a stored approval chain against the live Task definition and
 * signing controls for operator status views (`/approvals`, `/approval-status`,
 * `/task inspect`) so post-approval tampering is never displayed as "Approved".
 *
 * SIDE EFFECT: Reads APPROVAL_SIGNING_SECRET from process.env when verifying
 * signed chains.
 */
export function inspectApprovalChainIntegrity(
  chain: ApprovalChain,
  job?: Job
): ApprovalChainDisplayIntegrity {
  if (job) {
    const currentJobHash = computeApprovalJobContentHash(job);
    if (
      chain.jobContentHash !== undefined &&
      chain.jobContentHash !== currentJobHash
    ) {
      return {
        valid: false,
        reason: "Task changed after approval was requested (content hash mismatch).",
      };
    }
    const decisionHashInvalid = chain.decisions.some(
      (decision) =>
        (decision.jobContentHash !== undefined &&
          decision.jobContentHash !== currentJobHash) ||
        (chain.jobContentHash !== undefined &&
          decision.decision === "approved" &&
          decision.jobContentHash === undefined)
    );
    if (decisionHashInvalid) {
      return {
        valid: false,
        reason: "Task no longer matches what was signed.",
      };
    }
  }

  if (
    chain.requirementsSignature !== undefined &&
    !verifyApprovalRequirementsSignature(
      chain,
      getLocalApprovalSigningSecret()
    )
  ) {
    return {
      valid: false,
      reason: "Approval requirements failed HMAC integrity verification.",
    };
  }

  const hasSignedRecord =
    chain.requirementsSignature !== undefined ||
    chain.decisions.some((decision) => hasApprovalDecisionSignature(decision));
  if (
    chain.decisions.length > 0 &&
    hasSignedRecord &&
    !verifyApprovalChainIntegrity(chain, job?.enterpriseId)
  ) {
    return {
      valid: false,
      reason: "Approval decision signature failed integrity verification.",
    };
  }

  return { valid: true };
}

/**
 * Resolves approval state for a job.
 *
 * @param job Job being evaluated.
 * @param chain Optional approval chain.
 * @returns Approval gate state.
 *
 * SIDE EFFECT: May verify approval decision signatures using process.env.
 */
export function resolveApprovalGate(
  job: Job,
  chain?: ApprovalChain,
  policyRequiresApproval = false
): ApprovalGateState {
  const requiresApproval =
    policyRequiresApproval ||
    (
      job.requiredCapabilities ??
      []
    ).includes(
      "human-review"
    );

  if (!requiresApproval) {
    return "not_required";
  }

  if (!chain) {
    return "awaiting_approval";
  }

  if (
    !verifyApprovalChainIntegrity(
      chain,
      job.enterpriseId
    )
  ) {
    return "rejected";
  }

  // A stored "rejected" status is honoured directly: trusting it can only
  // deny work, which is the fail-closed direction.
  if (
    chain.status ===
      "rejected" ||
    hasRejection(chain)
  ) {
    return "rejected";
  }

  // The approval *requirements* (how many approvals, which policy) must also be
  // authentic. Without this, an attacker with store write who holds one genuine
  // approval could lower requiredApprovals (3 -> 1) or rewrite the policy to make
  // that single approval sufficient. A missing/invalid requirements signature is
  // fail-closed: it never grants approval.
  if (
    !verifyApprovalRequirementsSignature(
      chain,
      getLocalApprovalSigningSecret()
    )
  ) {
    return "awaiting_approval";
  }

  // Re-verify that the Job definition still matches the canonical content hash
  // bound inside the signed requirements and signed decisions. An attacker who
  // rewrites the job row in SQLite without the signing key cannot reuse an
  // existing approval to execute substituted work.
  const currentJobHash = computeApprovalJobContentHash(job);
  if (
    chain.jobContentHash !== undefined &&
    chain.jobContentHash !== currentJobHash
  ) {
    return "rejected";
  }
  const decisionHashInvalid = chain.decisions.some(
    (decision) =>
      (decision.jobContentHash !== undefined &&
        decision.jobContentHash !== currentJobHash) ||
      (chain.jobContentHash !== undefined &&
        decision.decision === "approved" &&
        decision.jobContentHash === undefined)
  );
  if (decisionHashInvalid) {
    return "rejected";
  }

  // Approval, by contrast, is never taken from the unsigned `status` field.
  // It is recomputed from the signature-verified decisions above, and only
  // granted when at least one authentic approval decision exists.
  const verifiedStatus =
    resolveApprovalChainStatus(
      chain
    );

  if (
    verifiedStatus ===
      "approved" &&
    countApprovals(chain) >= 1
  ) {
    return "approved";
  }

  return "awaiting_approval";
}

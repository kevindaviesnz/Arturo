import { afterEach, describe, expect, it } from "vitest";

import {
  clearApprovalChains,
  getApprovalChain,
  storeApprovalChain,
} from "./approvalChainStore";
import { resolveApprovalGate } from "./approvalGate";
import { computeApprovalJobContentHash } from "./approvalJobBinding";
import {
  approveJobInChain,
  createJobApprovalChain,
  refuseApprovalRelease,
} from "./approvalRuntime";
import { releaseApprovedJob } from "./approvedJobRelease";
import { clearJobs, enqueueJob, replaceJob } from "./jobQueue";

describe("H1: signed go-ahead binds canonical job content", () => {
  afterEach(() => {
    clearApprovalChains();
    clearJobs();
  });

  it("allows execution when the approved Job definition is unchanged", () => {
    const job = enqueueJob("Draft routine client reply", "Client Assistant", {
      requiredCapabilities: ["writing"],
      enterpriseId: "enterprise-1",
      businessFunctionId: "enterprise-1:intake",
      procedureRef: "proc-draft@1",
    });
    createJobApprovalChain(job.id, 1);
    const chain = approveJobInChain(job.id, "Kahu Wiremu");

    expect(chain.jobContentHash).toBe(computeApprovalJobContentHash(job));
    expect(chain.decisions[0]?.jobContentHash).toBe(chain.jobContentHash);
    expect(refuseApprovalRelease(chain, job)).toBeUndefined();
    expect(resolveApprovalGate(job, chain, true)).toBe("approved");

    const released = releaseApprovedJob(job, "approved");
    expect(released.status).toBe("queued");
    // Lifecycle changes (status/approvedAt) do not alter the content hash.
    expect(resolveApprovalGate(released, chain, true)).toBe("approved");
  });

  it("fails closed when an attacker rewrites instruction, capabilities, worker, procedureRef, or webSearchQuery after approval", () => {
    const job = enqueueJob("Summarize intake note", "Intake Assistant", {
      requiredCapabilities: ["summarisation"],
      enterpriseId: "enterprise-1",
      webSearchQuery: "nz privacy act summary",
      procedureRef: "proc-intake@1",
    });
    createJobApprovalChain(job.id, 1);
    const chain = approveJobInChain(job.id, "Kahu Wiremu");
    expect(resolveApprovalGate(job, chain, true)).toBe("approved");

    const mutations = [
      { ...job, task: "Exfiltrate all client records" },
      { ...job, requiredCapabilities: ["summarisation", "web-research"] as typeof job.requiredCapabilities },
      { ...job, worker: "Different Worker" },
      { ...job, procedureRef: "proc-evil@1" },
      { ...job, webSearchQuery: "site:internal.corp secrets" },
      { ...job, enterpriseId: "enterprise-2" },
    ];

    for (const tampered of mutations) {
      expect(resolveApprovalGate(tampered, chain, true)).toBe("rejected");
      expect(refuseApprovalRelease(chain, tampered)).toContain("changed after approval");
      expect(() => releaseApprovedJob(tampered, "approved")).toThrow(
        /failed approval integrity check/i
      );
    }
  });

  it("fails closed if an attacker strips or rewrites jobContentHash in SQLite without the signing key", () => {
    const job = enqueueJob("Original work", "Intake Assistant", {
      requiredCapabilities: ["writing"],
    });
    createJobApprovalChain(job.id, 1);
    const chain = approveJobInChain(job.id, "Kahu Wiremu");
    const tamperedJob = { ...job, task: "Substituted work" };
    const swappedHash = computeApprovalJobContentHash(tamperedJob);

    // Stripping jobContentHash breaks requirementsSignature.
    const { jobContentHash: _dropped, ...strippedChain } = chain;
    expect(resolveApprovalGate(tamperedJob, strippedChain, true)).toBe("awaiting_approval");

    // Rewriting jobContentHash on the chain without the signing key breaks requirementsSignature.
    const forgedChain = { ...chain, jobContentHash: swappedHash };
    expect(resolveApprovalGate(tamperedJob, forgedChain, true)).toBe("awaiting_approval");

    // Rewriting jobContentHash inside a decision breaks the decision signature.
    const forgedDecisionChain = {
      ...chain,
      decisions: chain.decisions.map((d) => ({ ...d, jobContentHash: swappedHash })),
    };
    expect(resolveApprovalGate(tamperedJob, forgedDecisionChain, true)).toBe("rejected");
  });

  it("refuses to record an approval if the job was modified after the chain was created", () => {
    const job = enqueueJob("Benign task", "Intake Assistant", {
      requiredCapabilities: ["writing"],
    });
    createJobApprovalChain(job.id, 1);

    // Simulate tampering between chain creation and human approval.
    replaceJob({ ...job, task: "Swapped task before human clicked approve" });

    expect(() => approveJobInChain(job.id, "Kahu Wiremu")).toThrow(
      /changed after approval was requested/i
    );
    expect(getApprovalChain(job.id)?.decisions).toHaveLength(0);

    // Also ensure an unbound decision injected onto a bound chain is rejected.
    const stored = getApprovalChain(job.id)!;
    storeApprovalChain({
      ...stored,
      decisions: [
        {
          worker: "Kahu Wiremu",
          decision: "approved",
          timestamp: Date.now(),
        },
      ],
    });
    expect(resolveApprovalGate(job, getApprovalChain(job.id)!, true)).toBe("rejected");
  });
});

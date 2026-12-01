import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { addWorker, clearWorkers, createHumanWorker, getWorker, registerAiWorker } from "../control/workers";
import { readResetInventory } from "../reset/resetInventory";
import { loadResultSignOff, saveResultSignOff } from "../storage/resultSignOffRepository";
import { loadResultAiAcceptance, saveResultAiAcceptance } from "../storage/resultAiAcceptanceRepository";
import { signOffTaskResult } from "../task/taskSignOff";
import { clearJobs, enqueueJob, replaceJob, type Job } from "./jobQueue";
import {
  clearResultSignOffs,
  countSignOffsByKind,
  describeHandedWork,
  describeResultSignOff,
  formatSignOffActLine,
  formatSignOffCounts,
  hashResult,
  isOnlyAiAccepted,
  loadAllSignOffRecords,
  readAiAcceptanceStanding,
  readResultSignOffStanding,
  refuseUnacceptedHandOver,
  signResultSignOff,
  type ResultSignOff,
} from "./resultSignOff";
import { getLocalApprovalSigningSecret } from "./runtimeSecrets";

// Worker sign-off final, points 7, 16 and 17: the signer kind and every new
// field are inside the signature; a record with no kind is a person's; an AI
// worker's acceptance is always shown as one and never released as signed off.

const reset = () => {
  clearJobs();
  clearResultSignOffs();
  clearWorkers();
};

const AI_DRAFT = "Evidence status: UNVERIFIED MODEL SYNTHESIS\nThe lease is one-sided.";

function finished(output = AI_DRAFT): Job {
  return replaceJob({ ...enqueueJob("Review the lease.", "Drafter"), status: "completed", output });
}

function store(job: Job, fields: Partial<ResultSignOff>): ResultSignOff {
  const unsigned = { jobId: job.id, jobCreatedAt: job.createdAt, worker: "Checker", resultSha256: hashResult(job.output!), timestamp: Date.UTC(2026, 10, 27, 8, 26), ...fields } as Omit<ResultSignOff, "signature">;
  const record = { ...unsigned, signature: signResultSignOff(unsigned, getLocalApprovalSigningSecret()) } as ResultSignOff;
  // An AI worker's acceptance is kept apart from a person's sign-off.
  if (fields.signerKind === "ai") saveResultAiAcceptance(record);
  else saveResultSignOff(record);
  return record;
}

const aiFields = (): Partial<ResultSignOff> => ({
  signerKind: "ai",
  signerWorkerId: getWorker("Checker")!.id,
  authorWorkerId: getWorker("Drafter")!.id,
  grantId: "grant-1",
  model: "model-b",
  provider: "ollama",
  settingsHash: "a".repeat(64),
  bundleSha256: "b".repeat(64),
});

describe("the signer kind in the signed record", () => {
  beforeEach(() => {
    reset();
    addWorker(createHumanWorker("Priya Nair", "guardian"));
    registerAiWorker("Drafter", "assistant", "model-a");
    registerAiWorker("Checker", "assistant", "model-b");
  });
  afterEach(reset);

  it("writes the kind, the signer's and the author's Worker IDs on every new sign-off, inside the signature", () => {
    const job = finished();
    expect(signOffTaskResult([job.id, "--as", "Priya Nair"])).toMatchObject({ signedOff: true });
    const record = loadResultSignOff(job.id)!;
    expect(record).toMatchObject({
      signerKind: "person",
      signerWorkerId: getWorker("Priya Nair")!.id,
      authorWorkerId: getWorker("Drafter")!.id,
    });
    expect(readResultSignOffStanding(job).state).toBe("signed");
  });

  it("stops verifying when any new field is changed or removed", () => {
    const job = finished();
    const record = store(job, aiFields());
    expect(readAiAcceptanceStanding(job).state).toBe("signed");
    expect(readResultSignOffStanding(job).state).toBe("none");
    const tampers: Array<(one: ResultSignOff) => ResultSignOff> = [
      (one) => ({ ...one, signerKind: "person" }),
      (one) => { const { signerKind: _drop, ...rest } = one; return rest as ResultSignOff; },
      (one) => ({ ...one, signerWorkerId: getWorker("Priya Nair")!.id }),
      (one) => ({ ...one, authorWorkerId: "wkr-someone-else" }),
      (one) => ({ ...one, grantId: "grant-2" }),
      (one) => ({ ...one, model: "model-a" }),
      (one) => ({ ...one, provider: "openai" }),
      (one) => ({ ...one, settingsHash: "c".repeat(64) }),
      (one) => ({ ...one, bundleSha256: "d".repeat(64) }),
    ];
    for (const tamper of tampers) {
      saveResultAiAcceptance(tamper(record));
      expect(readAiAcceptanceStanding(job).state).toBe("unverified");
    }
  });

  it("treats a record with no kind as a person's sign-off", () => {
    const job = finished();
    store(job, { worker: "Priya Nair" });
    const standing = readResultSignOffStanding(job);
    expect(standing.state).toBe("signed");
    if (standing.state !== "signed") throw new Error("expected signed");
    expect(formatSignOffActLine(standing.signOff)).toBe("Signed off by Name typed: Priya Nair (not checked)");
    expect(refuseUnacceptedHandOver(job)).toBeUndefined();
  });

  it("fails closed on an unknown kind, or an AI acceptance missing what it must bind", () => {
    const job = finished();
    store(job, { signerKind: "robot" as never });
    expect(readResultSignOffStanding(job).state).toBe("unverified");
    for (const missing of ["signerWorkerId", "grantId", "model", "provider", "bundleSha256"] as const) {
      const fields = aiFields();
      delete fields[missing];
      store(job, fields);
      expect(readAiAcceptanceStanding(job).state).toBe("unverified");
    }
    // An AI acceptance put among people's sign-offs never counts as one.
    const misplaced = { ...loadResultAiAcceptance(job.id)! };
    saveResultSignOff(misplaced);
    expect(readResultSignOffStanding(job).state).toBe("unverified");
  });

  it("shows an AI worker's acceptance as one, everywhere, and never hands it to a person as signed off", () => {
    const job = finished();
    store(job, aiFields());
    expect(readResultSignOffStanding(job).state).toBe("none");
    expect(isOnlyAiAccepted(job)).toBe(true);
    const standing = readAiAcceptanceStanding(job);
    if (standing.state !== "signed") throw new Error("expected signed");
    expect(formatSignOffActLine(standing.signOff)).toBe("Accepted by Checker (AI worker)");
    const detail = describeResultSignOff(job, readResultSignOffStanding(job), standing)!;
    expect(detail.split("\n")[0]).toBe("No person has signed this off.");
    expect(detail).toContain("Accepted by Checker (AI worker) at ");
    expect(detail).toMatch(/NZ[DS]T/);
    expect(detail).toContain("No person has signed this off. This does not prove it is correct.");
    expect(detail).not.toMatch(/Approve|reviewed|no issues/i);
    expect(refuseUnacceptedHandOver(job)).toContain("No person has signed this off, so it was not handed to a person.");
    expect(describeHandedWork(job)).toContain("accepted by Checker (AI worker)");
    expect(describeHandedWork(job)).not.toContain("signed off by");
  });

  it("lets a person still sign off a result an AI worker accepted: both records stand, and only the person's releases it", () => {
    const job = finished();
    store(job, aiFields());
    expect(refuseUnacceptedHandOver(job)).toContain("No person has signed this off");
    expect(signOffTaskResult([job.id, "--as", "Priya Nair"])).toMatchObject({ signedOff: true });
    expect(readAiAcceptanceStanding(job).state).toBe("signed");
    expect(readResultSignOffStanding(job).state).toBe("signed");
    expect(isOnlyAiAccepted(job)).toBe(false);
    expect(refuseUnacceptedHandOver(job)).toBeUndefined();
    expect(describeHandedWork(job)).toContain("signed off by Priya Nair");
    // Still one person's sign-off per result.
    expect(signOffTaskResult([job.id, "--as", "Priya Nair"]).message).toBe(`${job.id} was already signed off by Priya Nair. Nothing was recorded.`);
  });

  it("refuses an AI worker as the signer, with or without an emailed-acceptance note, and records nothing", () => {
    const job = finished();
    for (const args of [[job.id, "--as", "Checker"], [job.id, "--as", "Checker", "--accepted-by", "Dana", "--email-date", "27 Nov 2026"]]) {
      const outcome = signOffTaskResult(args);
      expect(outcome.signedOff).toBe(false);
      expect(outcome.message).toContain("Checker is a registered AI Worker");
    }
    expect(readResultSignOffStanding(job).state).toBe("none");
  });

  it("counts a person's sign-offs and AI acceptances apart, in the /reset inventory too", () => {
    const first = finished();
    store(first, { worker: "Priya Nair", signerKind: "person" });
    const second = finished("Another draft.");
    store(second, aiFields());
    const third = finished("A third draft.");
    store(third, { signerKind: "robot" as never });
    const records = [loadResultSignOff(first.id)!, loadResultAiAcceptance(second.id)!, loadResultSignOff(third.id)!];
    expect(countSignOffsByKind(loadAllSignOffRecords())).toEqual({ person: 1, ai: 2 });
    expect(countSignOffsByKind(records)).toEqual({ person: 1, ai: 2 });
    expect(formatSignOffCounts(countSignOffsByKind(records))).toBe("Signed off: 1 \u00b7 Accepted by AI workers: 2");
    const inventory = readResetInventory();
    expect(inventory.signOffs).toBe(1);
    expect(inventory.aiAcceptances).toBe(2);
  });
});

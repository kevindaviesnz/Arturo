import { getWorker } from "../control/workers";
import type { Job } from "../runtime/jobQueue";
import { hashResult, signResultSignOff, type ResultSignOff } from "../runtime/resultSignOff";
import { getLocalApprovalSigningSecret } from "../runtime/runtimeSecrets";
import { saveResultAiAcceptance } from "../storage/resultAiAcceptanceRepository";
import { saveResultSignOff } from "../storage/resultSignOffRepository";

/** Test only: stores a signed person sign-off. SIDE EFFECT: Writes the runtime database. */
export function storePersonSignOff(job: Job, person: string): ResultSignOff {
  const unsigned = { jobId: job.id, jobCreatedAt: job.createdAt, worker: person, signerKind: "person" as const, resultSha256: hashResult(job.output!), timestamp: Date.now() };
  const record = { ...unsigned, signature: signResultSignOff(unsigned, getLocalApprovalSigningSecret()) };
  saveResultSignOff(record);
  return record;
}

/** Test only: stores a signed, complete AI acceptance. SIDE EFFECT: Writes the runtime database. */
export function storeAiAcceptance(job: Job, signer: string, model = "model-b"): ResultSignOff {
  const unsigned = {
    jobId: job.id, jobCreatedAt: job.createdAt, worker: signer, signerKind: "ai" as const,
    signerWorkerId: getWorker(signer)?.id ?? "wkr-test", grantId: "grant-test", model, provider: "ollama",
    settingsHash: "a".repeat(64), bundleSha256: "b".repeat(64), resultSha256: hashResult(job.output!), timestamp: Date.now(),
  };
  const record = { ...unsigned, signature: signResultSignOff(unsigned, getLocalApprovalSigningSecret()) };
  saveResultAiAcceptance(record);
  return record;
}

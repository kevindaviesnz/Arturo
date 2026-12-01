import { getWorkerById } from "../control/workers";
import type { Job } from "../runtime/jobQueue";
import { listProviderSends, runOf } from "../runtime/providerSendLog";
import { resolveTaskAuthor } from "../runtime/taskAuthor";

/**
 * Which model wrote a Task's current result, from the provider send log
 * (worker sign-off final, point 5).
 *
 * Every model call a Task makes is logged before it is sent, now with the
 * model it went to. The sends of the run that wrote the current result are
 * the ones that count. Fails closed: a send with no model recorded (logged
 * before models were), or an AI-written result with no sends at all, is
 * "unknown", and an AI worker's acceptance of it is refused.
 *
 * SIDE EFFECT: Reads the send log, the author record and the Worker registry.
 */

export type ModelUse = { readonly provider: string; readonly model: string };

export type ResultModels =
  | { readonly state: "known"; readonly uses: readonly ModelUse[] }
  | { readonly state: "unknown"; readonly reason: string };

type ProvenanceJob = Pick<Job, "id" | "createdAt" | "startedAt" | "output" | "worker" | "selectedWorker">;

/** Whether a person wrote this result (a registered person Worker). Unclear is not a person. SIDE EFFECT: Reads records. */
export function authoredByPerson(job: ProvenanceJob): boolean {
  const author = resolveTaskAuthor(job);
  return author.state === "known" && getWorkerById(author.workerId)?.kind === "human";
}

/** SIDE EFFECT: See the module comment. */
export function resultModels(job: ProvenanceJob): ResultModels {
  const run = runOf(job, "task");
  const sends = listProviderSends(job.id).filter((send) => send.jobCreatedAt === job.createdAt && send.purpose === "task" && send.run === run);
  if (!sends.length) {
    if (authoredByPerson(job)) return { state: "known", uses: [] };
    return { state: "unknown", reason: "Arturo has no record of which model wrote this result" };
  }
  const uses: ModelUse[] = [];
  for (const send of sends) {
    if (!send.model) return { state: "unknown", reason: "Arturo did not record which model wrote this result" };
    if (!uses.some((one) => one.provider === send.provider && one.model === send.model)) uses.push({ provider: send.provider, model: send.model });
  }
  return { state: "known", uses };
}

// Known limitation (THREAT_MODEL.md item 29): exact names only, so two sizes
// of one family (llama3.1:8b and llama3.1:70b) count as different models.
const sameModel = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Why an AI signer using `signerModel` may not accept this result: it is the
 * same model that wrote it (any provider), or which model wrote it is not
 * known. The same provider with a different model is allowed (point 5).
 *
 * SIDE EFFECT: See the module comment.
 */
export function refuseSameModel(job: ProvenanceJob, signerModel: string | undefined): { readonly code: "same_model" | "model_unknown"; readonly message: string } | undefined {
  if (!signerModel?.trim()) return { code: "model_unknown", message: "Arturo can't tell which model this AI worker would answer with, so it can't accept this result. Nothing was recorded." };
  const models = resultModels(job);
  if (models.state === "unknown") return { code: "model_unknown", message: `${models.reason}, so an AI worker can't accept it. A person must sign it off. Nothing was recorded.` };
  const clash = models.uses.find((use) => sameModel(use.model, signerModel));
  if (clash) {
    return { code: "same_model", message: `This result was written with ${clash.model}, the same model this AI worker uses. An AI worker can't accept work its own model wrote. Nothing was recorded.` };
  }
  return undefined;
}

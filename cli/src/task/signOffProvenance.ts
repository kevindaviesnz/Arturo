import { getWorkerById } from "../control/workers";
import { resolveModelIdentity, sameModelIdentity } from "../llm/modelIdentity";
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

/**
 * Why an AI signer using `signerModel` may not accept this result: it is the
 * same model that wrote it (same provider and family), or which model wrote it
 * is not known, or the signer's or writer's identity cannot be resolved (fail
 * closed: treated as the same model). A different family from the same
 * provider is allowed.
 *
 * SIDE EFFECT: See the module comment; may read model profiles.
 */
export function refuseSameModel(
  job: ProvenanceJob,
  signerModel: string | undefined,
  signerProvider?: string
): { readonly code: "same_model" | "model_unknown"; readonly message: string } | undefined {
  if (!signerModel?.trim()) return { code: "model_unknown", message: "Arturo can't tell which model this AI worker would answer with, so it can't accept this result. Nothing was recorded." };
  const models = resultModels(job);
  if (models.state === "unknown") return { code: "model_unknown", message: `${models.reason}, so an AI worker can't accept it. A person must sign it off. Nothing was recorded.` };
  if (models.uses.length === 0) return undefined;
  const signer = resolveModelIdentity({ model: signerModel, ...(signerProvider ? { provider: signerProvider } : {}) });
  const clash = models.uses.find((use) => {
    const written = resolveModelIdentity({ model: use.model, provider: use.provider });
    if (!signer || !written) return true;
    return sameModelIdentity(signer, written);
  });
  if (clash) {
    const written = resolveModelIdentity({ model: clash.model, provider: clash.provider });
    const label = written ? `${written.family} (${written.provider})` : clash.model;
    const reason = !signer || !written
      ? `Arturo can't tell whether this AI worker's model is the one that wrote this result (${clash.model}), so it can't accept it. A person must sign it off. Nothing was recorded.`
      : `This result was written with ${label}, the same model family this AI worker uses. An AI worker can't accept work its own model wrote. Nothing was recorded.`;
    return { code: "same_model", message: reason };
  }
  return undefined;
}

import { getWorker, listWorkers, type Worker } from "../control/workers";
import { isApprovalCapableMode } from "../control/humanWorkerMode";
import { maySignOff } from "../identity/companySignIn";
import type { Job } from "../runtime/jobQueue";
import { isAuthor, resolveTaskAuthor } from "../runtime/taskAuthor";
import { designatedApproversForFunction, mayDecideForFunction } from "../staffing/functionApprovers";

export type OwnWorkRefusal = { readonly message: string; readonly code: "own_work" | "author_unclear" };

type SignerRef = Pick<Worker<any, any>, "name" | "displayName" | "id">;

/**
 * The people who could sign this result off instead, for the line under a
 * refusal: approval-capable, available, with the sign-off right at this
 * business, accountable for the Function where a plan says who is, and not
 * the author. Never includes an AI worker.
 *
 * SIDE EFFECT: Reads the Worker registry and sign-in records.
 */
export function whoElseCanSignOff(job: Pick<Job, "enterpriseId" | "businessFunctionId">, exclude: (worker: SignerRef) => boolean): string[] {
  const designated = designatedApproversForFunction(job.businessFunctionId);
  return listWorkers()
    .filter((worker) => worker.kind === "human" && worker.availability !== "offline" && isApprovalCapableMode(worker.humanMode))
    .filter((worker) => !exclude(worker))
    .map((worker) => ({ worker, shown: worker.displayName ?? worker.name }))
    .filter(({ worker, shown }) => maySignOff(job.enterpriseId, shown) && (mayDecideForFunction(designated, shown) || mayDecideForFunction(designated, worker.name)))
    .map(({ shown }) => shown);
}

function whoCanLines(names: readonly string[]): string[] {
  if (names.length === 0) {
    return ["Nobody else here can sign it off yet. The owner can give someone the right with /staff later."];
  }
  return ["Who can sign it off:", ...names.map((name, index) => `  ${index + 1}. ${name}`)];
}

/**
 * Refuses a sign-off by the worker who did the work, or when Arturo can't
 * tell who did it (worker sign-off final, Story 3). The same for a person and
 * an AI worker, whatever name `--as` gave, and even when the author is the
 * only one who could otherwise sign. Checked before anything is written.
 *
 * SIDE EFFECT: Reads the Task author record, the Worker registry and sign-in records.
 */
export function refuseOwnWork(
  job: Pick<Job, "id" | "createdAt" | "output" | "worker" | "selectedWorker" | "enterpriseId" | "businessFunctionId">,
  signerRegistryName: string,
  signerShownName: string
): OwnWorkRefusal | undefined {
  const author = resolveTaskAuthor(job);
  const signer: SignerRef = getWorker(signerRegistryName) ?? { name: signerRegistryName, displayName: signerShownName };
  if (author.state === "unclear") {
    return {
      code: "author_unclear",
      message: [
        `Arturo can't tell who did the work on ${job.id}: ${author.reason}. Nobody can sign it off until that is clear, because nobody may sign off their own work. Nothing was recorded.`,
      ].join("\n"),
    };
  }
  if (!isAuthor(author, signer)) return undefined;
  const name = signerShownName;
  return {
    code: "own_work",
    message: [
      `${name} did this work, so ${name} can't sign it off. Nothing was recorded.`,
      ...whoCanLines(whoElseCanSignOff(job, (worker) => isAuthor(author, worker))),
    ].join("\n"),
  };
}

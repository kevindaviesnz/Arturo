import { AI_ACCEPTANCE_MAX_AI_ACTS } from "../runtime/chainLimits";
import { getJob, type Job } from "../runtime/jobQueue";
import { passOnChecking, routeStepOf } from "../runtime/passOnRules";
import { loadPassOnDelivery } from "../storage/passOnRepository";
import { readAiAcceptanceStanding, readResultSignOffStanding } from "../runtime/resultSignOff";
import { authoredByPerson } from "./signOffProvenance";

/**
 * The cap on AI acts in a row (worker sign-off final, point 6).
 *
 * An AI act is a result an AI worker wrote, or an acceptance by an AI worker
 * (an AI acceptance, or a pass-on check an AI worker made). Counted over the
 * built-on graph: the result a Task follows on from, the route step it was
 * built on, and the result a check was made of. Only a person's verified
 * sign-off resets the count. Missing provenance (a source that can't be
 * found, an unclear author, a loop, a chain too deep to follow) counts as
 * too many, so the acceptance is refused (fail closed).
 *
 * An AI worker's acceptance is refused if it would make more than
 * MAX_AI_ACTS_IN_ROW acts in a row, or if anything the result is built on was
 * accepted only by an AI worker: that needs a person first.
 *
 * SIDE EFFECT: Reads Tasks, deliveries, sign-offs and authors.
 */

export const MAX_AI_ACTS_IN_ROW = AI_ACCEPTANCE_MAX_AI_ACTS;
const MAX_DEPTH = 50;
const TOO_MANY = Number.POSITIVE_INFINITY;

/** The Tasks a result was built on. SIDE EFFECT: Reads Tasks and deliveries. */
export function builtOnTaskIds(job: Pick<Job, "id" | "sourceTaskId">): string[] {
  const ids = [job.sourceTaskId, routeStepOf(job.id)?.sourceTaskId, passOnChecking(job.id)?.sourceTaskId]
    .filter((id): id is string => Boolean(id));
  return [...new Set(ids)];
}

/** Whether a finished AI check of this result was kept with it. SIDE EFFECT: Reads deliveries and Tasks. */
function hasAiCheck(job: Job): boolean {
  const delivery = loadPassOnDelivery(job.id);
  if (!delivery || delivery.routeStart || !delivery.nextTaskId) return false;
  const check = getJob(delivery.nextTaskId);
  return Boolean(check && check.status === "completed" && check.output && !authoredByPerson(check));
}

/**
 * AI acts in a row ending at this result (its own writing, acceptance and
 * checks included), counting back until a person's verified sign-off.
 *
 * SIDE EFFECT: See the module comment.
 */
export function aiActsInRow(job: Job, seen: ReadonlySet<string> = new Set(), depth = 0): number {
  if (seen.has(job.id) || depth > MAX_DEPTH) return TOO_MANY;
  const next = new Set(seen).add(job.id);
  let before = 0;
  for (const id of builtOnTaskIds(job)) {
    const source = getJob(id);
    if (!source) return TOO_MANY;
    if (readResultSignOffStanding(source).state === "signed") continue;
    before = Math.max(before, aiActsInRow(source, next, depth + 1));
  }
  const own = (authoredByPerson(job) ? 0 : 1)
    + (readAiAcceptanceStanding(job).state === "signed" ? 1 : 0)
    + (hasAiCheck(job) ? 1 : 0);
  return before + own;
}

/** The first Task this result is built on that only an AI worker has accepted. SIDE EFFECT: Reads records. */
function builtOnAiAccepted(job: Job, seen: Set<string> = new Set()): string | undefined {
  for (const id of builtOnTaskIds(job)) {
    if (seen.has(id)) continue;
    seen.add(id);
    const source = getJob(id);
    if (!source) continue; // a missing source is caught by the count
    if (readResultSignOffStanding(source).state === "signed") continue;
    if (readAiAcceptanceStanding(source).state === "signed") return source.id;
    const deeper = builtOnAiAccepted(source, seen);
    if (deeper) return deeper;
  }
  return undefined;
}

/**
 * Why an AI worker may not accept this result under the chain rules, or
 * undefined when it may.
 *
 * SIDE EFFECT: See the module comment.
 */
export function refuseAiChain(job: Job): { readonly code: "ai_chain_cap" | "built_on_ai_accepted"; readonly message: string } | undefined {
  const onAi = builtOnAiAccepted(job);
  if (onAi) {
    return {
      code: "built_on_ai_accepted",
      message: `This result is built on ${onAi}, which only an AI worker has accepted. A person must sign off ${onAi} or this result. Nothing was recorded.`,
    };
  }
  const acts = aiActsInRow(job);
  if (acts + 1 > MAX_AI_ACTS_IN_ROW) {
    return {
      code: "ai_chain_cap",
      message: Number.isFinite(acts)
        ? `An AI worker accepting this would make ${acts + 1} AI steps in a row with no person between them. At most ${MAX_AI_ACTS_IN_ROW} are allowed, so a person must sign it off. Nothing was recorded.`
        : "Arturo can't trace everything this result was built on, so it counts as too many AI steps in a row. A person must sign it off. Nothing was recorded.",
    };
  }
  return undefined;
}

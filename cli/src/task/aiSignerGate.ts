import { getWorkerById, type Worker } from "../control/workers";
import { BOT_NOT_A_PERSON, isBotOperator, isBotOperatorName } from "../identity/botOperatorIdentity";
import type { Job } from "../runtime/jobQueue";
import { AI_WORKER_LABEL } from "../runtime/resultSignOff";
import { isAuthor, resolveTaskAuthor } from "../runtime/taskAuthor";
import { getPracticeSetting } from "../work/practiceSetting";
import { lockRequestOf, refuseWorkUnderLocks } from "../work/workLocks";
import { matterTypeLabel } from "../work/workRecord";
import { getWork } from "../work/workStore";
import { SIGN_OFF_BUNDLE_MAX_CHARS } from "../runtime/chainLimits";
import { getAiSignOffGrant, getSignOffRuleStanding } from "../business/signOffRules";
import { refuseAiChain } from "./aiChainCap";
import { terminalOnlyReason } from "../business/terminalOnlyMark";
import { whoElseCanSignOff } from "./ownWork";
import { assembleSignOffBundle, type SignOffBundle } from "./signOffBundle";
import { refuseSameModel } from "./signOffProvenance";

/**
 * The hard gate for an AI signer (worker sign-off final, section 1 point 1,
 * Grace's five points; section 5).
 *
 * If an AI worker may not do the work, it may not accept it. This is a
 * separate gate: the existing `refuseWorkUnderLocks(..., when: "signoff")`
 * call in `signOffTaskResult` is unchanged, so nothing is loosened for a
 * person. This gate applies only to a signer who is not a person, and asks
 * the same question Arturo asks when an AI worker starts work:
 * `refuseWorkUnderLocks` with `when: "start"` and the Task's creation time, so
 * a type locked after the Task began refuses too. That call covers the
 * fail-closed chain, cancelled work, Function marks (locked, people-only),
 * typed work, fixed-locked and owner-locked types, and "no AI".
 *
 * On top of that it refuses when the signer's kind can't be read (treated as
 * AI), and when there is no current, verified, owner-signed grant for that AI
 * worker. It is keyed on the signer's stable Worker ID and kind, never on a
 * name typed with `--as`, and it is evaluated afresh at acceptance time.
 *
 * It also refuses work with the "sign off at the terminal only" mark
 * (business/terminalOnlyMark.ts): a person must sign that off, always.
 *
 * SIDE EFFECT: Reads the Worker registry, work records, Function marks and
 * the practice setting.
 */

export type AiSignerRefusal = {
  readonly code:
    | "ai_signer_kind_unknown"
    | "bot_signer"
    | "person_must_sign"
    | "terminal_only"
    | "ai_signer_no_grant"
    | "same_model"
    | "model_unknown"
    | "unread_source"
    | "ai_chain_cap"
    | "built_on_ai_accepted"
    | "bundle_too_big";
  readonly message: string;
};

/** An owner-signed grant letting one AI worker accept results; built in build step 6. */
export type AiSignOffGrant = { readonly grantId: string };

export type AiSignOffGrantLookup = (input: {
  readonly enterpriseId?: string;
  readonly functionId?: string;
  readonly workerId: string;
}) => AiSignOffGrant | undefined;

/** A lookup that finds no grant (tests). */
export const NO_AI_SIGN_OFF_GRANTS: AiSignOffGrantLookup = () => undefined;

/** The owner's signed grants (business/signOffRules.ts). SIDE EFFECT: Reads grants. */
export const STORED_AI_SIGN_OFF_GRANTS: AiSignOffGrantLookup = ({ functionId, workerId }) => {
  const grant = getAiSignOffGrant({ functionId, workerId });
  return grant ? { grantId: grant.grantId } : undefined;
};

type GateJob = Job;

/** Whether a Worker is a person. Anything else, or nothing, is not (fail closed). PURE. */
export function isPersonWorker(worker: Pick<Worker<any, any>, "kind" | "name"> | undefined): boolean {
  // The bot operator is never a person, even a copy an older run registered
  // as one (fences work list B6).
  return worker?.kind === "human" && !isBotOperator(worker);
}

/** "Wills work", "this work". SIDE EFFECT: Reads the work record. */
function describeWork(job: GateJob): string {
  if (!job.workId) return "this work";
  const standing = getWork(job.workId);
  if (standing.state !== "verified" || !standing.work.matterType) return "this work";
  const custom = getPracticeSetting(standing.work.enterpriseId).customMatterTypes;
  return `${matterTypeLabel(standing.work.matterType, custom)} work`;
}

function whoCan(job: GateJob): string[] {
  const author = resolveTaskAuthor(job);
  const names = whoElseCanSignOff(job, (worker) => author.state === "known" && isAuthor(author, worker));
  return names.length
    ? ["Who can sign it off:", ...names.map((name, index) => `  ${index + 1}. ${name}`)]
    : ["Nobody here can sign it off yet. The owner can give a person the right with /staff later."];
}

/**
 * Why this signer may not accept this result as an AI worker, or undefined
 * when the signer is a person (this gate does not apply) or every AI check
 * passes.
 *
 * SIDE EFFECT: See the module comment.
 */
export function refuseAiSigner(input: {
  readonly job: GateJob;
  readonly signerWorkerId: string | undefined;
  readonly signerName: string;
  readonly locks?: typeof refuseWorkUnderLocks;
  readonly grantFor?: AiSignOffGrantLookup;
  /** The model the AI signer would answer with; defaults to its registered model. */
  readonly signerModel?: string;
  /** The shared bundle it would be given; assembled here when not supplied. */
  readonly bundle?: SignOffBundle;
}): AiSignerRefusal | undefined {
  const signer = input.signerWorkerId ? getWorkerById(input.signerWorkerId) : undefined;
  // The bot operator signs nothing, as a person or as an AI worker, whatever
  // ID or name it comes with (fences work list B6).
  if (isBotOperator(signer) || isBotOperatorName(input.signerName)) {
    return { code: "bot_signer", message: [BOT_NOT_A_PERSON, ...whoCan(input.job)].join("\n") };
  }
  if (signer && isPersonWorker(signer)) return undefined;
  const name = signer ? signer.displayName ?? signer.name : input.signerName;

  // Unknown or missing kind (no stable ID, an ID no longer registered, or a
  // kind that is neither person nor AI) is treated as AI, and refused.
  if (!signer || signer.kind !== "ai") {
    return {
      code: "ai_signer_kind_unknown",
      message: [
        `Arturo can't tell what kind of worker ${name} is, so ${name} is treated as an AI worker and can't sign this off. Nothing was recorded.`,
        ...whoCan(input.job),
      ].join("\n"),
    };
  }

  const locks = input.locks ?? refuseWorkUnderLocks;
  const locked = locks({
    workId: input.job.workId,
    enterpriseId: input.job.enterpriseId,
    functionId: input.job.businessFunctionId,
    when: "start",
    taskCreatedAt: input.job.createdAt,
    request: lockRequestOf(input.job),
  });
  if (locked) {
    return {
      code: "person_must_sign",
      message: [
        `A person must sign off ${describeWork(input.job)}. ${name} ${AI_WORKER_LABEL} is an AI worker, so nothing was recorded.`,
        `Why: ${locked}`,
        ...whoCan(input.job),
      ].join("\n"),
    };
  }

  // Marked "sign off at the terminal only": always a person (point 2).
  const terminalOnly = terminalOnlyReason(input.job);
  if (terminalOnly) {
    return {
      code: "terminal_only",
      message: [
        `A person must sign off ${describeWork(input.job)}. ${name} ${AI_WORKER_LABEL} is an AI worker, so nothing was recorded.`,
        `Why: ${terminalOnly}`,
        ...whoCan(input.job),
      ].join("\n"),
    };
  }

  // The Function's rule: only a person until it is answered "a person or an
  // AI worker" (and any loosening's wait has passed). Point 4 and 8.
  if (getSignOffRuleStanding(input.job.businessFunctionId).effective !== "person-or-ai") {
    return {
      code: "person_must_sign",
      message: [
        `A person must sign off ${describeWork(input.job)} here. ${name} ${AI_WORKER_LABEL} is an AI worker, so nothing was recorded.`,
        ...whoCan(input.job),
      ].join("\n"),
    };
  }

  const grant = (input.grantFor ?? STORED_AI_SIGN_OFF_GRANTS)({
    enterpriseId: input.job.enterpriseId,
    functionId: input.job.businessFunctionId,
    workerId: signer.id!,
  });
  if (!grant) {
    return {
      code: "ai_signer_no_grant",
      message: [
        `The owner has not given ${name} ${AI_WORKER_LABEL} the right to accept results for this Function, so nothing was recorded.`,
        ...whoCan(input.job),
      ].join("\n"),
    };
  }

  // Not the model that wrote it (point 5).
  const sameModel = refuseSameModel(input.job, input.signerModel ?? signer.model);
  if (sameModel) return { code: sameModel.code, message: [sameModel.message, ...whoCan(input.job)].join("\n") };

  // Every source must be readable by the signer (point 11).
  const bundle = input.bundle ?? assembleSignOffBundle(input.job);
  if (bundle.unread.length) {
    return {
      code: "unread_source",
      message: [
        `${name} ${AI_WORKER_LABEL} can't read everything this result was made from, so it can't accept it. A person must sign it off. Nothing was recorded.`,
        ...bundle.unread.map((one) => `  Can't read: ${one}`),
        ...whoCan(input.job),
      ].join("\n"),
    };
  }

  // The cap on AI acts in a row over the built-on graph (point 6).
  const chain = refuseAiChain(input.job);
  if (chain) return { code: chain.code, message: [chain.message, ...whoCan(input.job)].join("\n") };

  // Never shortened: too big is refused (point 18).
  if (bundle.text.length > SIGN_OFF_BUNDLE_MAX_CHARS) {
    return {
      code: "bundle_too_big",
      message: [
        `Everything ${name} ${AI_WORKER_LABEL} would need to read is too long for it to read in one go, and Arturo does not shorten it. A person must sign it off. Nothing was recorded.`,
        ...whoCan(input.job),
      ].join("\n"),
    };
  }
  return undefined;
}

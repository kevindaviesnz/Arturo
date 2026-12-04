import { passOnChecking } from "../runtime/passOnRules";
import { continueRouteAfterSignOff, recordCheckSeenAtSignOff, signOffAlongside } from "../runtime/resultPassOn";
import { resolveApprovalCommandIdentity } from "../repl/approvalCommands";
import { getJob } from "../runtime/jobQueue";
import {
  AI_WORKER_LABEL,
  formatSignerName,
  NO_PERSON_SIGNED,
  readAiAcceptanceStanding,
  readResultSignOffStanding,
  recordResultSignOff,
  refuseResultSignOff,
} from "../runtime/resultSignOff";
import { exportSignedOffTaskOutput } from "../runtime/signedOffExport";
import { getWorker, getWorkerById } from "../control/workers";
import { getAiSignOffGrant } from "../business/signOffRules";
import { formatNzTime } from "../core/nzTime";
import { resolveTaskAuthor } from "../runtime/taskAuthor";
import { broadcastEvent } from "../runtime/runtimeEventPublisher";
import { deliverHandOff } from "../runtime/handOff";
import { readResultSetAsideStanding } from "../runtime/resultSetAside";
import { refuseSignOffOrder } from "../runtime/signOffOrder";
import { lockRequestOf, refuseWorkUnderLocks } from "../work/workLocks";
import { claimNextAction, finishNextAction, recordNextAction } from "../runtime/nextActions";
import { runtimeDb } from "../storage/runtimeDatabase";
import type { Job } from "../runtime/jobQueue";
import {
  designatedApproversForFunction,
  mayDecideForFunction,
} from "../staffing/functionApprovers";
import { isOwner, maySignOff } from "../identity/companySignIn";
import { checkTypedIdentity, formatIdentityName } from "../identity/identityCheck";
import { handBackForJob, refuseHandBackSignOff } from "../staffing/handBack";
import {
  formatEmailAcceptanceLine,
  recordEmailAcceptance,
  refuseEmailAcceptance,
  type EmailAcceptanceInput,
} from "../staffing/emailAcceptance";
import { revokeOffTerminalLinksForJob } from "../offterminal/offTerminalLinks";
import { BOT_SESSION_SIGN_OFF_REFUSAL, isBotSessionActive } from "../bot/botSession";
import { refuseOwnWork } from "./ownWork";
import { isPersonWorker, refuseAiSigner } from "./aiSignerGate";
import { assembleSignOffBundle, type SignOffBundle } from "./signOffBundle";

export type TaskSignOffOutcome = {
  readonly signedOff: boolean;
  readonly message: string;
  /** A fixed refusal code, where one is set (sign-off order: runtime/signOffOrder.ts). */
  readonly code?: string;
};

const USAGE = 'Usage: /task signoff <task-id> --as "<your name>" [--accepted-by "<name>"] [--email-date "<date>"] [--email-subject "<subject>"] [--email-from "<sender>"]';

const NOTE_FLAGS = new Set(["--accepted-by", "--email-date", "--email-subject", "--email-from"]);

function parseEmailAcceptanceArgs(args: readonly string[]): {
  readonly rest: string[];
  readonly note?: {
    readonly freelancerName?: string;
    readonly emailDate?: string;
    readonly emailSubject?: string;
    readonly emailSender?: string;
  };
} {
  const rest: string[] = [];
  const note: {
    freelancerName?: string;
    emailDate?: string;
    emailSubject?: string;
    emailSender?: string;
  } = {};
  for (let index = 0; index < args.length; index += 1) {
    const option = args[index]!;
    if (!NOTE_FLAGS.has(option)) {
      rest.push(option);
      continue;
    }
    const value = args[index + 1]?.trim();
    if (!value || value.startsWith("--")) {
      return { rest: [...args] };
    }
    index += 1;
    if (option === "--accepted-by") note.freelancerName = value;
    if (option === "--email-date") note.emailDate = value;
    if (option === "--email-subject") note.emailSubject = value;
    if (option === "--email-from") note.emailSender = value;
  }
  if (!note.freelancerName && !note.emailDate && !note.emailSubject && !note.emailSender) {
    return { rest };
  }
  return { rest, note };
}

/**
 * Records that a named person has read a finished result and accepts it.
 *
 * Who may sign is decided by maySignOff (identity/companySignIn.ts): they
 * must be a registered, approval-capable Human, and with sign-in on they
 * also need a verified grant from the owner. Identity resolution still
 * checks the person's mode first, so a Human in "task" mode is refused
 * with that more specific reason before the grant is considered. Where a
 * staffing plan made someone accountable for the Function, only them.
 * Every refusal happens before anything is written.
 *
 * SIDE EFFECT: May write a signed sign-off and broadcast a runtime event.
 */
export function signOffTaskResult(
  args: readonly string[],
  options: { readonly aiAcceptance?: AiAcceptanceAnswer; readonly password?: string; readonly alreadyChecked?: boolean } = {}
): TaskSignOffOutcome {
  const refused = (message: string, code?: string): TaskSignOffOutcome => ({
    signedOff: false,
    message,
    ...(code ? { code } : {}),
  });

  // Bot mode records no sign-off of any kind, whatever --approve or --as
  // says. Checked first, before anything is resolved or written.
  if (isBotSessionActive()) {
    broadcastEvent("job.result_sign_off_refused", "warn", "Sign-off refused: bot mode records no sign-off");
    return refused(BOT_SESSION_SIGN_OFF_REFUSAL, "bot_mode");
  }

  // An AI worker's acceptance, after its single model call answered accept
  // (task/aiAcceptance.ts). Every refusal runs again here, before anything
  // is written, and the record goes through the same recordResultSignOff.
  if (options.aiAcceptance) {
    return recordAiAcceptance(args[0] ?? "", options.aiAcceptance);
  }

  let identity;
  try {
    identity = resolveApprovalCommandIdentity(args);
  } catch (error: unknown) {
    return refused(error instanceof Error ? error.message : String(error));
  }

  const parsed = parseEmailAcceptanceArgs(identity.remainingArgs);
  const [taskId, ...unexpected] = parsed.rest;
  if (!taskId || taskId.startsWith("--") || unexpected.length > 0) {
    return refused(USAGE);
  }

  const job = getJob(taskId);
  const refusal = refuseResultSignOff(job, taskId);
  if (!job || refusal) {
    return refused(refusal ?? USAGE);
  }

  // A check made because a result was passed on is kept with that result,
  // which is the work; it is never signed off on its own.
  const checking = passOnChecking(job.id);
  if (checking) {
    return refused(
      `${taskId} is a check of ${checking.sourceTaskId}, kept with it. Sign off ${checking.sourceTaskId} instead. Nothing was recorded.`
    );
  }

  // Who is signing, by kind. Only a person's sign-off can be recorded until
  // the owner can grant an AI worker the right (worker sign-off final, build
  // step 6). An AI worker, or a Worker whose kind can't be read, is refused
  // here and on the off-terminal path and with an emailed-acceptance note,
  // all of which come through this function (point 17). Fail closed.
  const signerWorker = getWorker(identity.registryName);
  if (!isPersonWorker(signerWorker)) {
    // The hard gate first (task/aiSignerGate.ts): keyed on the stable Worker
    // ID and kind, re-evaluated now, and refusing wherever an AI worker would
    // be refused. Until AI grants exist it always refuses.
    const gate = refuseAiSigner({ job, signerWorkerId: signerWorker?.id, signerName: identity.workerName });
    if (gate) {
      broadcastEvent("job.result_sign_off_refused", "warn", `Sign-off of Task ${taskId} refused: ${gate.code}`);
      return refused(gate.message, gate.code);
    }
    const name = identity.workerName;
    const message = signerWorker?.kind === "ai"
      ? `${name} ${AI_WORKER_LABEL} is an AI worker. An AI worker can't accept a result here: no AI worker has been given that right. Nothing was recorded.`
      : `Arturo can't tell whether ${name} is a person, so ${name} can't sign this off. Nothing was recorded.`;
    broadcastEvent("job.result_sign_off_refused", "warn", `Sign-off of Task ${taskId} refused: ${name} is not a person`);
    return refused(message, "signer_not_person");
  }
  if (!signerWorker) return refused(USAGE);

  // Nobody signs off their own work, and an author Arturo can't tell apart
  // fails closed (worker sign-off final, Story 3). Keyed on the stable Worker
  // ID as well as the name, so --as cannot get round it.
  const ownWork = refuseOwnWork(job, identity.registryName, identity.workerName);
  if (ownWork) {
    broadcastEvent(
      "job.result_sign_off_refused",
      "warn",
      `Sign-off of Task ${taskId} refused: ${ownWork.code === "own_work" ? `${identity.workerName} did the work` : "who did the work is unclear"}`
    );
    return refused(ownWork.message, ownWork.code);
  }
  const author = resolveTaskAuthor(job);

  // The person's sign-off right, checked again here so a grant taken away
  // (or never given) cannot be bypassed by an approval-capable mode alone.
  if (!maySignOff(job.enterpriseId, identity.workerName)) {
    broadcastEvent(
      "job.result_sign_off_refused",
      "warn",
      `Sign-off of Task ${taskId} refused: ${identity.workerName} may not sign off work`
    );
    return refused(
      `${identity.workerName} may not sign off work at this business, so this sign-off was not recorded.`,
      "cannot_sign_off"
    );
  }

  const identityCheck = checkTypedIdentity({
    enterpriseId: job.enterpriseId,
    name: identity.workerName,
    ...(options.password !== undefined ? { password: options.password } : {}),
    ...(options.alreadyChecked ? { alreadyChecked: true } : {}),
  });
  if ("refused" in identityCheck) {
    broadcastEvent("job.result_sign_off_refused", "warn", `Sign-off of Task ${taskId} refused: identity not checked`);
    return refused(identityCheck.refused, identityCheck.code);
  }

  const handedBack = refuseHandBackSignOff(taskId, identity.workerName);
  if (handedBack) {
    broadcastEvent(
      "job.result_sign_off_refused",
      "warn",
      `Sign-off of Task ${taskId} refused: handed-back draft`
    );
    return refused(handedBack, "hand_back");
  }

  const designated = designatedApproversForFunction(job.businessFunctionId);
  const handBack = handBackForJob(taskId);
  const namedForHandBack = Boolean(
    handBack && (
      (handBack.newSigner && handBack.newSigner.trim().toLowerCase() === identity.workerName.trim().toLowerCase()) ||
      (job.enterpriseId && isOwner(job.enterpriseId, identity.workerName))
    )
  );
  if (!namedForHandBack && !mayDecideForFunction(designated, identity.workerName)) {
    broadcastEvent(
      "job.result_sign_off_refused",
      "warn",
      `Sign-off of Task ${taskId} refused: ${identity.workerName} is not the accountable approver`
    );
    return refused(
      [
        `${identity.workerName} is not accountable for this Function, so this sign-off was not recorded.`,
        `The staffing plan you applied made ${designated.join(" or ")} accountable for it.`,
        `  /task signoff ${taskId} --as "${designated[0]}"`,
      ].join("\n")
    );
  }

  const setAside = readResultSetAsideStanding(job);
  if (setAside.state === "set_aside") {
    return refused(
      `${setAside.setAside.worker} set ${taskId} aside: "${setAside.setAside.reason}". A result that was set aside cannot then be signed off; ask for the work again. Nothing was recorded.`
    );
  }

  // B10: a result can't be signed off before the results it was built from.
  const outOfOrder = refuseSignOffOrder(job);
  if (outOfOrder) {
    return refused(outOfOrder.message, outOfOrder.code);
  }

  // Named work is checked again at sign-off: a result on work that is now
  // locked, or has "no AI" on, is not accepted (work/workLocks.ts).
  const locked = refuseWorkUnderLocks({ workId: job.workId, enterpriseId: job.enterpriseId, functionId: job.businessFunctionId, when: "signoff", request: lockRequestOf(job) });
  if (locked) {
    return refused(`${locked} Nothing was recorded.`);
  }

  // One person's sign-off per result. An AI worker's acceptance is a
  // separate record and does not stop a person signing it off: only a
  // person's sign-off releases work (worker sign-off final, point 17).
  const standing = readResultSignOffStanding(job);
  if (standing.state === "signed") {
    return refused(
      `${taskId} was already signed off by ${standing.signOff.worker}. Nothing was recorded.`
    );
  }

  let acceptanceInput: EmailAcceptanceInput | undefined;
  if (parsed.note) {
    if (!job.enterpriseId) {
      return refused("This Task has no business, so a freelancer note cannot be attached. Nothing was recorded.");
    }
    acceptanceInput = {
      enterpriseId: job.enterpriseId,
      jobId: job.id,
      recordedBy: identity.workerName,
      freelancerName: parsed.note.freelancerName ?? "",
      emailDate: parsed.note.emailDate ?? "",
      ...(parsed.note.emailSubject ? { emailSubject: parsed.note.emailSubject } : {}),
      ...(parsed.note.emailSender ? { emailSender: parsed.note.emailSender } : {}),
    };
    const noteRefused = refuseEmailAcceptance(acceptanceInput, job);
    if (noteRefused) return refused(noteRefused);
  }

  // The sign-off and the step that follows it are written together (C2).
  const signedAt = Date.now();
  let acceptanceLine: string | undefined;
  runtimeDb.transaction(() => {
    recordResultSignOff(job, identity.workerName, signedAt, signOffAlongside(job), {
      kind: "person",
      ...(signerWorker.id ? { workerId: signerWorker.id } : {}),
      ...(author.state === "known" ? { authorWorkerId: author.workerId } : {}),
      // The same bundle an AI signer would be given, bound by its hash
      // (worker sign-off final, point 18). Read it with /task bundle.
      bundleSha256: assembleSignOffBundle(job).sha256,
      identityChecked: identityCheck.checked,
      ...(identityCheck.userId ? { userId: identityCheck.userId } : {}),
    });
    revokeOffTerminalLinksForJob(job.id, signedAt);
    recordNextAction("after-sign-off", job.id, signedAt, identity.workerName);
    if (acceptanceInput) {
      const recorded = recordEmailAcceptance({ ...acceptanceInput, now: signedAt }, job);
      if ("refused" in recorded) throw new Error(recorded.refused);
      acceptanceLine = formatEmailAcceptanceLine(recorded, identity.workerName, identityCheck.checked);
    }
  })();
  broadcastEvent(
    "job.result_signed_off",
    "success",
    `Result of Task ${taskId} signed off by ${identity.workerName}`
  );

  // What any check of it said is kept with the sign-off.
  recordCheckSeenAtSignOff(job, identity.workerName);

  // Export a human-signed-off package into ~/Arturo signed-off/ so decoupled
  // outbound bridges (e.g. Gmail Draft/Send) only ever act on signed-off work.
  const signedOffExport = exportSignedOffTaskOutput({
    job,
    signedOffBy: identity.workerName,
    signedAt,
  });
  if (signedOffExport.exported) {
    broadcastEvent(
      "job.signed_off.exported",
      "info",
      `Saved signed-off copy for ${job.id} to ${signedOffExport.filePath}`
    );
  }

  const claim = claimNextAction("after-sign-off", job.id);
  const { routeLine, handOff } = claim === "taken"
    ? { routeLine: undefined, handOff: { handed: false } as ReturnType<typeof deliverHandOff> }
    : runAfterSignOff(job, identity.workerName);
  if (claim === "claimed") finishNextAction("after-sign-off", job.id);

  return {
    signedOff: true,
    message: [
      `Signed off: ${taskId}`,
      acceptanceLine ?? `Signed off by: ${formatIdentityName(identity.workerName, identityCheck.checked)}`,
      "This records that they read the result and accept it as it stands now. It does not prove the result is correct.",
      ...(signedOffExport.exported ? [`Signed-off copy saved to ${signedOffExport.filePath}`] : []),
      ...(routeLine ? ["", routeLine] : []),
      ...(handOff.message ? ["", handOff.message] : []),
    ].join("\n"),
  };
}

/**
 * What follows a sign-off: a route that waited for it, and a hand-off to a
 * person. Run once when the sign-off is made, and again at start-up if Arturo
 * stopped before it finished (runtime/nextActions.ts). Each keeps its own
 * one-time claim, so a replay never makes a step twice.
 *
 * SIDE EFFECT: May create a Task or a person's task, and broadcasts events.
 */
export function runAfterSignOff(job: Job, signedOffBy: string): { readonly routeLine?: string; readonly handOff: ReturnType<typeof deliverHandOff> } {
  // A route that waited for this sign-off goes on now; the sign-off stands whatever happens.
  let routeLine: string | undefined;
  try {
    const route = continueRouteAfterSignOff(job);
    if (route && "sent" in route) routeLine = `It goes on along its route: ${route.sent} is working from it now.`;
    else if (route && "stopped" in route) routeLine = `Its route did not go on: ${route.stopped}`;
  } catch (error: unknown) {
    routeLine = `Its route did not go on: ${error instanceof Error ? error.message : String(error)}`;
  }

  // The sign-off is recorded first and stands whatever happens next.
  const handOff = deliverHandOff(job, signedOffBy);
  if (handOff.handed) {
    broadcastEvent(
      "human_task.created",
      "info",
      `Human task created: ${handOff.humanTaskId} (hand-off of ${job.id} to ${handOff.to})`
    );
  }
  return { routeLine, handOff };
}


/**
 * What an AI worker's single model call answered, with what it ran under.
 * Only an "accept" answer is ever passed here.
 */
export type AiAcceptanceAnswer = {
  readonly signerWorkerId: string;
  readonly model: string;
  readonly provider: string;
  readonly settingsHash: string;
  /** The SHA-256 of the bundle the model was given. */
  readonly bundleSha256: string;
};

/**
 * Why this AI worker may not accept this result now, or undefined when it
 * may. Run before the model call and again after it, inside
 * signOffTaskResult, so nothing that changed meanwhile is missed.
 *
 * SIDE EFFECT: Reads records (see refuseAiSigner).
 */
export function refuseAiAcceptance(
  job: Job,
  signerWorkerId: string,
  signerModel: string,
  bundle: SignOffBundle
): { readonly message: string; readonly code: string } | undefined {
  const signer = getWorkerById(signerWorkerId);
  if (!signer || signer.kind !== "ai") {
    return { message: "Only a registered AI worker can accept a result this way. Nothing was recorded.", code: "ai_signer_kind_unknown" };
  }
  const checking = passOnChecking(job.id);
  if (checking) return { message: `${job.id} is a check of ${checking.sourceTaskId}, kept with it. Nothing was recorded.`, code: "check_not_signable" };
  const person = readResultSignOffStanding(job);
  if (person.state === "signed") return { message: `${job.id} was already signed off by ${person.signOff.worker}. Nothing was recorded.`, code: "already_signed" };
  const accepted = readAiAcceptanceStanding(job);
  if (accepted.state === "signed") return { message: `${job.id} was already accepted by ${formatSignerName(accepted.signOff)}. Nothing was recorded.`, code: "already_accepted" };
  if (accepted.state === "unverified") return { message: `An AI acceptance is stored for ${job.id} but does not verify. A person must sign it off. Nothing was recorded.`, code: "acceptance_unverified" };
  const setAside = readResultSetAsideStanding(job);
  if (setAside.state === "set_aside") return { message: `${setAside.setAside.worker} set ${job.id} aside. Nothing was recorded.`, code: "set_aside" };
  const ownWork = refuseOwnWork(job, signer.name, signer.displayName ?? signer.name);
  if (ownWork) return ownWork;
  const outOfOrder = refuseSignOffOrder(job);
  if (outOfOrder) return { message: outOfOrder.message, code: outOfOrder.code ?? "order" };
  const locked = refuseWorkUnderLocks({ workId: job.workId, enterpriseId: job.enterpriseId, functionId: job.businessFunctionId, when: "signoff", request: lockRequestOf(job) });
  if (locked) return { message: `${locked} Nothing was recorded.`, code: "locked" };
  const gate = refuseAiSigner({ job, signerWorkerId, signerName: signer.name, signerModel, bundle });
  if (gate) return gate;
  return undefined;
}

/** SIDE EFFECT: May write a signed AI acceptance and broadcast an event. */
function recordAiAcceptance(taskId: string, answer: AiAcceptanceAnswer): TaskSignOffOutcome {
  const refused = (message: string, code?: string): TaskSignOffOutcome => ({ signedOff: false, message, ...(code ? { code } : {}) });
  const job = getJob(taskId);
  const refusal = refuseResultSignOff(job, taskId);
  if (!job || refusal) return refused(refusal ?? "There is no such Task. Nothing was recorded.");
  const bundle = assembleSignOffBundle(job);
  if (bundle.sha256 !== answer.bundleSha256) {
    return refused(`${taskId} changed while the AI worker was reading it, so its answer does not count. Nothing was recorded.`, "bundle_changed");
  }
  const again = refuseAiAcceptance(job, answer.signerWorkerId, answer.model, bundle);
  if (again) {
    broadcastEvent("job.result_sign_off_refused", "warn", `AI acceptance of Task ${taskId} refused after the model answered: ${again.code}`);
    return refused(again.message, again.code);
  }
  const signer = getWorkerById(answer.signerWorkerId)!;
  const grant = getAiSignOffGrant({ functionId: job.businessFunctionId, workerId: answer.signerWorkerId });
  const author = resolveTaskAuthor(job);
  if (!grant || author.state !== "known") return refused("The AI worker's grant or the author could not be confirmed. Nothing was recorded.", "ai_signer_no_grant");
  const acceptedAt = Date.now();
  runtimeDb.transaction(() => {
    recordResultSignOff(job, signer.name, acceptedAt, signOffAlongside(job), {
      kind: "ai",
      workerId: answer.signerWorkerId,
      authorWorkerId: author.workerId,
      grantId: grant.grantId,
      model: answer.model,
      provider: answer.provider,
      settingsHash: answer.settingsHash,
      bundleSha256: answer.bundleSha256,
    });
  })();
  // An AI acceptance releases nothing: no route goes on and nothing is
  // handed to a person as signed off (point 17).
  broadcastEvent("job.result_ai_accepted", "info", `Result of Task ${taskId} accepted by ${signer.name} ${AI_WORKER_LABEL}. No person has signed it off.`);
  return {
    signedOff: true,
    message: [
      `Accepted by ${signer.name} ${AI_WORKER_LABEL}.`,
      formatNzTime(acceptedAt),
      NO_PERSON_SIGNED,
    ].join("\n"),
    code: "ai_accepted",
  };
}

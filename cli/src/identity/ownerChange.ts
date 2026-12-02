/**
 * A change of owner, the only way to make someone else a business's owner
 * (identity fence, THREAT_MODEL item 4). It is a loosening, by the agreed
 * pattern:
 *
 *   - request: the current owner signs in at the terminal and names the new
 *     owner, with a typed reason and an email address for the notice. The
 *     notice must be accepted before anything is written;
 *   - the 12-hour wait (OWNER_CHANGE_LOOSENING_HOURS), during which anyone
 *     who can sign off may cancel it;
 *   - complete: after the wait, the new owner takes it over by name. Only
 *     then does applyOwnerChange (companySignIn.ts) switch the owner.
 *
 * Every step is first written, and read back, as a file outside the data
 * folder (beside the /reset records), so the record survives /reset. If that
 * file can't be written, nothing is changed. The working copy in the
 * database is signed; one that does not verify blocks every step (fail
 * closed). No flag or environment variable turns any of this off.
 *
 * Residual limit (item 1): whoever can write the data folder and read the
 * signing key can still forge the owner. This closes the tool path.
 *
 * SIDE EFFECT: Reads and writes the runtime database and files outside the data folder; may send a notice.
 */

import path from "node:path";

import { formatNzTime, formatNzTimeThenDay } from "../core/nzTime";
import { getWorker } from "../control/workers";
import { getEnterprise } from "../enterprise/enterpriseStore";
import { sendClaimOnceMail } from "../offterminal/claimOnceEmail";
import { resolveResetPaths } from "../reset/resetPaths";
import { OWNER_CHANGE_LOOSENING_HOURS } from "../runtime/chainLimits";
import { broadcastEvent } from "../runtime/runtimeEventPublisher";
import { clearPersistedOwnerChanges, loadOwnerChangeRow, saveOwnerChangeRow } from "../storage/ownerChangeRepository";
import { runtimeDb } from "../storage/runtimeDatabase";
import { isBotOperator } from "./botOperatorIdentity";
import { applyOwnerChange, emailProblem, findPersonAt, maySignOff, ownerOnSignInRecord, passwordProblem, refuseUnlessOwner, setPasswordAtOwnerHandover, type Account } from "./companySignIn";
import {
  OWNER_NOTHING_CHANGED,
  refuseOutsideRecordFolder,
  signIdentityPayload,
  validateOwnWordsReason,
  verifyIdentitySignature,
  writeOutsideIdentityRecord,
} from "./ownerAuditRecord";
import { getOwnerRecovery, issueOwnerRecoveryCode, recoveryCodeShownOnce } from "./ownerRecoveryCode";
import { isApprovalCapableMode } from "../control/humanWorkerMode";

class RefusalRollback extends Error {
  constructor(readonly refusal: Refusal) {
    super(refusal.refused);
  }
}

export type OwnerChangeState = "waiting" | "cancelled" | "done";

export type OwnerChange = {
  readonly enterpriseId: string;
  readonly from: string;
  readonly fromUserId: string;
  readonly to: string;
  readonly reason: string;
  readonly notifyTo: string;
  readonly requestedAt: number;
  readonly effectiveAt: number;
  readonly state: OwnerChangeState;
  readonly closedBy?: string;
  readonly closedAt?: number;
  readonly version: number;
  readonly signature: string;
};

export type OwnerChangeStanding =
  | { readonly state: "none" }
  | { readonly state: "unverified" }
  | { readonly state: "verified"; readonly change: OwnerChange };

type Refusal = { readonly refused: string };
type Outcome = { readonly message: string };

const NOTHING = OWNER_NOTHING_CHANGED;

/** The wait in milliseconds. PURE. */
export function ownerChangeWaitMs(): number {
  return OWNER_CHANGE_LOOSENING_HOURS * 60 * 60 * 1000;
}

/** PURE apart from reading the signing secret. */
function sign(fields: Omit<OwnerChange, "signature">): string {
  return signIdentityPayload("owner-change", {
    enterpriseId: fields.enterpriseId, from: fields.from, fromUserId: fields.fromUserId, to: fields.to,
    reason: fields.reason, notifyTo: fields.notifyTo, requestedAt: fields.requestedAt, effectiveAt: fields.effectiveAt,
    state: fields.state, closedBy: fields.closedBy ?? null, closedAt: fields.closedAt ?? null, version: fields.version,
  });
}

/** The business's latest change of owner, verified. SIDE EFFECT: Reads the database and the signing secret. */
export function getOwnerChange(enterpriseId: string): OwnerChangeStanding {
  const text = loadOwnerChangeRow(enterpriseId);
  if (text === undefined) return { state: "none" };
  try {
    const change = JSON.parse(text) as OwnerChange;
    const { signature, ...rest } = change;
    if (change.enterpriseId === enterpriseId && verifyIdentitySignature(sign(rest), signature)) return { state: "verified", change };
  } catch {
    // Unreadable: fails closed below.
  }
  return { state: "unverified" };
}

/** Where the records that outlive /reset go. SIDE EFFECT: Reads the environment. */
export function ownerChangeRecordDirectory(): string {
  return path.join(resolveResetPaths().outsideDirectory, "owner changes");
}

/** Why the record folder can't be used, or undefined. SIDE EFFECT: Reads the environment and the file system. */
function refuseRecordFolder(): string | undefined {
  return refuseOutsideRecordFolder(ownerChangeRecordDirectory(), "a change of owner");
}

/**
 * Writes one step's record outside the data folder and reads it back. The
 * caller changes nothing if this refuses.
 *
 * SIDE EFFECT: Writes one file.
 */
function writeOwnerChangeRecord(step: "requested" | "cancelled" | "done", change: Omit<OwnerChange, "signature">, at: number): Refusal | undefined {
  const record = {
    kind: "arturo-owner-change-record", version: 1, step,
    business: getEnterprise(change.enterpriseId)?.name ?? change.enterpriseId, enterpriseId: change.enterpriseId,
    from: change.from, to: change.to, reason: change.reason, notifyTo: change.notifyTo,
    requestedAtNz: formatNzTime(change.requestedAt), effectiveAtNz: formatNzTime(change.effectiveAt),
    ...(change.closedBy ? { by: change.closedBy } : {}), atNz: formatNzTime(at), at,
  };
  return writeOutsideIdentityRecord({
    directory: ownerChangeRecordDirectory(),
    subject: "a change of owner",
    step,
    enterpriseId: change.enterpriseId,
    record,
    at,
  });
}

/** SIDE EFFECT: Writes the signed working copy and an Event. */
function saveChange(fields: Omit<OwnerChange, "signature">, eventText: string): OwnerChange {
  const signed = { ...fields, signature: sign(fields) };
  saveOwnerChangeRow(fields.enterpriseId, JSON.stringify(signed));
  broadcastEvent("identity.owner-change", "warn", eventText);
  return signed;
}

/** PURE. */
function reasonProblem(reason: string): string | undefined {
  return validateOwnWordsReason(reason);
}

/** Whether a person can be an owner. SIDE EFFECT: Reads Worker state. */
function cannotOwn(name: string): boolean {
  const worker = getWorker(name);
  return isBotOperator(worker ?? { kind: undefined, name }) || !isApprovalCapableMode(worker?.humanMode);
}

/**
 * Starts a change of owner. Only the owner on the sign-in record, signed in.
 * Every check, the notice and the record outside the data folder come before
 * the working copy is written.
 *
 * SIDE EFFECT: Sends a notice; writes a file, the signed working copy and an Event.
 */
export async function requestOwnerChange(input: {
  readonly enterpriseId: string;
  readonly actor: Account | undefined;
  readonly to: string;
  readonly reason: string;
  readonly notifyTo: string;
  readonly now?: number;
}): Promise<Outcome | Refusal> {
  const enterprise = getEnterprise(input.enterpriseId);
  if (!enterprise) return { refused: `That business was not found. ${NOTHING}` };
  const current = ownerOnSignInRecord(enterprise.id);
  if (!current) return { refused: `${enterprise.name} has no owner who can sign in yet. The owner sets a password with /owner-password first. ${NOTHING}` };
  if (refuseUnlessOwner(input.actor, enterprise.id, "change the owner", "refused") || input.actor!.userId !== current.userId) {
    return { refused: `Only the owner of ${enterprise.name}, signed in, can hand it to someone else. ${NOTHING}` };
  }
  const problem = reasonProblem(input.reason) ?? emailProblem(input.notifyTo);
  if (problem) return { refused: `${problem} ${NOTHING}` };
  const to = findPersonAt(enterprise.id, input.to);
  if (!to) return { refused: `Nobody called ${input.to.trim() || "that"} works at ${enterprise.name}. Add them as a person who can sign off first. ${NOTHING}` };
  if (to === current.worker) return { refused: `${to} is already the owner. ${NOTHING}` };
  if (cannotOwn(to)) return { refused: `${to} cannot sign off work, so they cannot be the owner. ${NOTHING}` };
  const now = input.now ?? Date.now();
  const standing = getOwnerChange(enterprise.id);
  if (standing.state === "unverified") return { refused: `The last change of owner could not be checked, so no new one can start. ${NOTHING}` };
  if (standing.state === "verified" && standing.change.state === "waiting") return { refused: `A change of owner is already waiting (to ${standing.change.to}). Cancel it first. ${NOTHING}` };
  const recovery = getOwnerRecovery(enterprise.id);
  if (recovery.state === "unverified") return { refused: `The last password recovery could not be checked, so a change of owner cannot start. ${NOTHING}` };
  if (recovery.state === "verified" && recovery.recovery.state === "waiting") return { refused: `A password recovery is already waiting. Cancel it first. ${NOTHING}` };
  const folderProblem = refuseRecordFolder();
  if (folderProblem) return { refused: folderProblem };
  const effectiveAt = now + ownerChangeWaitMs();
  const toName = getWorker(to)?.displayName ?? to;
  const when = `${toName} can take over as owner from ${formatNzTimeThenDay(effectiveAt)} unless someone cancels.`;
  const sent = await sendClaimOnceMail({
    to: input.notifyTo.trim(),
    subject: `${enterprise.name}: ${current.name} asked to make ${toName} the owner`,
    text: `${current.name} asked to make ${toName} the owner of ${enterprise.name}. Reason: ${input.reason.trim()}\n\n${when} Until then ${current.name} stays the owner. Anyone who can sign off may cancel it at the Arturo computer with /owner-change cancel.`,
  });
  if (sent !== "accepted") return { refused: `The notice could not be sent, so ${NOTHING.toLowerCase()}` };
  const fields: Omit<OwnerChange, "signature"> = {
    enterpriseId: enterprise.id, from: current.worker, fromUserId: current.userId, to, reason: input.reason.trim(), notifyTo: input.notifyTo.trim(),
    requestedAt: now, effectiveAt, state: "waiting", version: (standing.state === "verified" ? standing.change.version : 0) + 1,
  };
  const written = writeOwnerChangeRecord("requested", fields, now);
  if (written) return written;
  saveChange(fields, `${current.name} asked to make ${toName} the owner of ${enterprise.name}. ${when} Reason: ${fields.reason}`);
  return { message: `${when} Until then you stay the owner. A notice went to ${fields.notifyTo}.` };
}

/** Cancels a waiting change of owner. Anyone who can sign off. SIDE EFFECT: Writes a file, the working copy and an Event. */
export function cancelOwnerChange(input: { readonly enterpriseId: string; readonly as: string; readonly now?: number }): Outcome | Refusal {
  const enterprise = getEnterprise(input.enterpriseId);
  if (!enterprise) return { refused: "That business was not found." };
  const as = findPersonAt(enterprise.id, input.as);
  if (!as || !maySignOff(enterprise.id, as)) return { refused: "Only someone who can sign off may cancel a change of owner." };
  const standing = getOwnerChange(enterprise.id);
  if (standing.state === "unverified") return { refused: "The change of owner could not be checked. Nothing was changed." };
  if (standing.state !== "verified" || standing.change.state !== "waiting") return { refused: "No change of owner is waiting." };
  const now = input.now ?? Date.now();
  const { signature: _signature, ...rest } = standing.change;
  const fields = { ...rest, state: "cancelled" as const, closedBy: as, closedAt: now, version: rest.version + 1 };
  const written = writeOwnerChangeRecord("cancelled", fields, now);
  if (written) return written;
  saveChange(fields, `${as} cancelled the change of owner of ${enterprise.name} to ${rest.to}.`);
  return { message: `The change of owner was cancelled. ${getWorker(rest.from)?.displayName ?? rest.from} stays the owner.` };
}

/**
 * Completes a change of owner after the wait: the new owner takes it over by
 * name. The current owner must still be the one who asked.
 *
 * SIDE EFFECT: Writes a file, changes the owner (applyOwnerChange), writes the working copy and an Event.
 */
export function completeOwnerChange(input: { readonly enterpriseId: string; readonly as: string; readonly password: string; readonly now?: number }): Outcome | Refusal {
  const enterprise = getEnterprise(input.enterpriseId);
  if (!enterprise) return { refused: `That business was not found. ${NOTHING}` };
  const standing = getOwnerChange(enterprise.id);
  if (standing.state === "unverified") return { refused: `The change of owner could not be checked, so it can't be completed. ${NOTHING}` };
  if (standing.state !== "verified" || standing.change.state !== "waiting") return { refused: `No change of owner is waiting. ${NOTHING}` };
  const change = standing.change;
  const now = input.now ?? Date.now();
  if (now < change.effectiveAt) return { refused: `The change of owner can't be completed until ${formatNzTimeThenDay(change.effectiveAt)}. ${NOTHING}` };
  const as = findPersonAt(enterprise.id, input.as);
  if (as !== change.to) return { refused: `Only ${getWorker(change.to)?.displayName ?? change.to}, the person named as the new owner, can take it over. ${NOTHING}` };
  const current = ownerOnSignInRecord(enterprise.id);
  if (!current || current.worker !== change.from || current.userId !== change.fromUserId) return { refused: `The owner has changed since this was asked, so it no longer applies. ${NOTHING}` };
  if (cannotOwn(change.to)) return { refused: `${change.to} cannot sign off work, so they cannot be the owner. ${NOTHING}` };
  const passwordIssue = passwordProblem(input.password);
  if (passwordIssue) return { refused: `${passwordIssue} ${NOTHING}` };
  const { signature: _signature, ...rest } = change;
  const fields = { ...rest, state: "done" as const, closedBy: as, closedAt: now, version: rest.version + 1 };
  const written = writeOwnerChangeRecord("done", fields, now);
  if (written) return written;
  let appliedOwner = "";
  try {
    runtimeDb.transaction(() => {
      const applied = applyOwnerChange({ enterpriseId: enterprise.id, from: change.from, to: change.to, reason: change.reason, at: now });
      if ("refused" in applied) throw new RefusalRollback(applied);
      const passwordSet = setPasswordAtOwnerHandover({ enterpriseId: enterprise.id, person: change.to, password: input.password, ...(input.now !== undefined ? { now } : {}) });
      if ("refused" in passwordSet) throw new RefusalRollback(passwordSet);
      const signed = { ...fields, signature: sign(fields) };
      saveOwnerChangeRow(fields.enterpriseId, JSON.stringify(signed));
      appliedOwner = applied.owner;
    })();
  } catch (error) {
    if (error instanceof RefusalRollback) return error.refusal;
    throw error;
  }
  broadcastEvent("identity.owner-change", "warn", `${appliedOwner} is now the owner of ${enterprise.name}, in place of ${getWorker(change.from)?.displayName ?? change.from}. Reason: ${change.reason}`);
  const newOwner = ownerOnSignInRecord(enterprise.id);
  const issued = newOwner
    ? issueOwnerRecoveryCode({
        enterpriseId: enterprise.id,
        ownerWorker: newOwner.worker,
        ownerUserId: newOwner.userId,
        reason: "handover",
        by: newOwner.worker,
        now,
      })
    : undefined;
  const codeLine = issued && !("refused" in issued) ? `

${recoveryCodeShownOnce(issued.code)}` : "";
  return { message: `${appliedOwner} is now the owner of ${enterprise.name} and has set their password. ${getWorker(change.from)?.displayName ?? change.from} stays on as a member and keeps any right to sign off.${codeLine}` };
}

/** One line for /owner-change status. SIDE EFFECT: Reads the record. */
export function describeOwnerChange(enterpriseId: string, now = Date.now()): string {
  const owner = ownerOnSignInRecord(enterpriseId);
  const ownerLine = owner ? `The owner is ${owner.name}.` : "No owner can sign in yet: the owner sets a password with /owner-password.";
  const standing = getOwnerChange(enterpriseId);
  if (standing.state === "unverified") return `${ownerLine} The last change of owner could not be checked, so none can start or complete.`;
  if (standing.state === "none" || standing.change.state !== "waiting") return ownerLine;
  const to = getWorker(standing.change.to)?.displayName ?? standing.change.to;
  return standing.change.effectiveAt > now
    ? `${ownerLine} A change of owner to ${to} is waiting: ${to} can take over from ${formatNzTimeThenDay(standing.change.effectiveAt)} unless someone cancels.`
    : `${ownerLine} A change of owner to ${to} is ready: ${to} takes over with /owner-change complete --as "${to}" and sets their own password.`;
}

/** SIDE EFFECT: Deletes every working copy (tests and /reset). The records outside the data folder stay. */
export function clearOwnerChanges(): void {
  clearPersistedOwnerChanges();
}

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

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { formatNzTime, formatNzTimeThenDay } from "../core/nzTime";
import { getWorker } from "../control/workers";
import { getEnterprise } from "../enterprise/enterpriseStore";
import { sendClaimOnceMail } from "../offterminal/claimOnceEmail";
import { resetStamp, resolveResetPaths, refuseOutsideDirectory } from "../reset/resetPaths";
import { OWNER_CHANGE_LOOSENING_HOURS, WEB_SEARCH_REASON_MAX_CHARS } from "../runtime/chainLimits";
import { broadcastEvent } from "../runtime/runtimeEventPublisher";
import { getLocalApprovalSigningSecret } from "../runtime/runtimeSecrets";
import { writePrivateFileAtomic } from "../storage/atomicFile";
import { clearPersistedOwnerChanges, loadOwnerChangeRow, saveOwnerChangeRow } from "../storage/ownerChangeRepository";
import { isBotOperator } from "./botOperatorIdentity";
import { applyOwnerChange, emailProblem, findPersonAt, maySignOff, ownerOnSignInRecord, passwordProblem, refuseUnlessOwner, setPasswordAtOwnerHandover, type Account } from "./companySignIn";
import { isApprovalCapableMode } from "../control/humanWorkerMode";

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

const YES_ONLY = new Set(["y", "yes", "ok", "okay"]);
const NOTHING = "Nothing was changed.";

/** The wait in milliseconds. PURE. */
export function ownerChangeWaitMs(): number {
  return OWNER_CHANGE_LOOSENING_HOURS * 60 * 60 * 1000;
}

/** PURE apart from reading the signing secret. */
function sign(fields: Omit<OwnerChange, "signature">): string {
  const payload = JSON.stringify({
    purpose: "owner-change",
    enterpriseId: fields.enterpriseId, from: fields.from, fromUserId: fields.fromUserId, to: fields.to,
    reason: fields.reason, notifyTo: fields.notifyTo, requestedAt: fields.requestedAt, effectiveAt: fields.effectiveAt,
    state: fields.state, closedBy: fields.closedBy ?? null, closedAt: fields.closedAt ?? null, version: fields.version,
  });
  return crypto.createHmac("sha256", getLocalApprovalSigningSecret()).update(payload).digest("hex");
}

/** The business's latest change of owner, verified. SIDE EFFECT: Reads the database and the signing secret. */
export function getOwnerChange(enterpriseId: string): OwnerChangeStanding {
  const text = loadOwnerChangeRow(enterpriseId);
  if (text === undefined) return { state: "none" };
  try {
    const change = JSON.parse(text) as OwnerChange;
    const { signature, ...rest } = change;
    const expected = Buffer.from(sign(rest));
    const actual = Buffer.from(String(signature ?? ""));
    if (change.enterpriseId === enterpriseId && expected.length === actual.length && crypto.timingSafeEqual(expected, actual)) return { state: "verified", change };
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
  const paths = resolveResetPaths();
  const outside = refuseOutsideDirectory(ownerChangeRecordDirectory(), paths.dataDirectory, paths.databaseFile);
  return outside ? `${outside} The record of a change of owner must outlive /reset. ${NOTHING}` : undefined;
}

/**
 * Writes one step's record outside the data folder and reads it back. The
 * caller changes nothing if this refuses.
 *
 * SIDE EFFECT: Writes one file.
 */
function writeOwnerChangeRecord(step: "requested" | "cancelled" | "done", change: Omit<OwnerChange, "signature">, at: number): Refusal | undefined {
  const folderProblem = refuseRecordFolder();
  if (folderProblem) return { refused: folderProblem };
  const record = {
    kind: "arturo-owner-change-record", version: 1, step,
    business: getEnterprise(change.enterpriseId)?.name ?? change.enterpriseId, enterpriseId: change.enterpriseId,
    from: change.from, to: change.to, reason: change.reason, notifyTo: change.notifyTo,
    requestedAtNz: formatNzTime(change.requestedAt), effectiveAtNz: formatNzTime(change.effectiveAt),
    ...(change.closedBy ? { by: change.closedBy } : {}), atNz: formatNzTime(at), at,
  };
  const filePath = path.join(ownerChangeRecordDirectory(), `${resetStamp(at)} ${step} ${change.enterpriseId} ${crypto.randomBytes(3).toString("hex")}.json`);
  const text = `${JSON.stringify(record, null, 2)}\n`;
  try {
    writePrivateFileAtomic(filePath, text);
    if (fs.readFileSync(filePath, "utf8") !== text) return { refused: `The record of the change of owner did not read back as written. ${NOTHING}` };
  } catch (error) {
    return { refused: `The record of the change of owner could not be written (${error instanceof Error ? error.message : String(error)}). ${NOTHING}` };
  }
  return undefined;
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
  const trimmed = reason.trim();
  if (!trimmed || YES_ONLY.has(trimmed.toLowerCase())) return "Say why, in your own words, not only yes.";
  if (trimmed.length > WEB_SEARCH_REASON_MAX_CHARS) return `Keep the reason under ${WEB_SEARCH_REASON_MAX_CHARS} characters.`;
  return undefined;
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
  const applied = applyOwnerChange({ enterpriseId: enterprise.id, from: change.from, to: change.to, reason: change.reason, at: now });
  if ("refused" in applied) return applied;
  const passwordSet = setPasswordAtOwnerHandover({ enterpriseId: enterprise.id, person: change.to, password: input.password, ...(input.now !== undefined ? { now } : {}) });
  if ("refused" in passwordSet) return passwordSet;
  saveChange(fields, `${applied.owner} is now the owner of ${enterprise.name}, in place of ${getWorker(change.from)?.displayName ?? change.from}. Reason: ${change.reason}`);
  return { message: `${applied.owner} is now the owner of ${enterprise.name} and has set their password. ${getWorker(change.from)?.displayName ?? change.from} stays on as a member and keeps any right to sign off.` };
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

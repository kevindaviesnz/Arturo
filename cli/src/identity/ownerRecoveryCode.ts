/**
 * The owner's one-time recovery code (THREAT_MODEL item 36): the one place
 * a secret stands in for the owner's sign-in, so an owner locked out of
 * their own business is not forced back to the fenced identity tool or to
 * deleting the data folder.
 *
 * The code resets the same owner's password only, and can never name a new
 * owner. A recovery takes every owner-change safeguard: a typed reason, a
 * notice to the owner's email on record (never a typed address) that must
 * be accepted, the 12-hour wait, cancel by anyone who can sign off, and a
 * record kept outside the data folder. Recovery is refused if no owner
 * email is on record, or if that email has not been on record for the
 * 12-hour wait. After 5 wrong codes, recovery is locked for 24 hours
 * (fixed constants), with a log entry and a notice. Only a salted scrypt
 * hash of the code is stored. The clear code is never written to logs,
 * Events, the /reset copy, or a signed payload. /reset revokes the code.
 * Bot mode cannot start or complete a recovery. The owner's existing
 * sign-in keeps working during the wait, so they can cancel.
 *
 * Residual limits (item 1, item 36): whoever can write the data folder and
 * read the signing key can still forge the owner; an owner who misses the
 * notice for 12 hours; and if the owner then loses the code too, the
 * business stays locked.
 *
 * SIDE EFFECT: Reads and writes the runtime database and files outside the
 * data folder; may send a notice; may append to the authority log.
 */

import crypto from "node:crypto";
import path from "node:path";
import { promisify } from "node:util";

import { isBotSessionActive } from "../bot/botSession";
import { formatNzTime, formatNzTimeThenDay } from "../core/nzTime";
import { getWorker } from "../control/workers";
import { getEnterprise } from "../enterprise/enterpriseStore";
import { sendClaimOnceMail } from "../offterminal/claimOnceEmail";
import { resolveResetPaths } from "../reset/resetPaths";
import {
  OWNER_CHANGE_LOOSENING_HOURS,
  OWNER_RECOVERY_LOCKOUT_HOURS,
  OWNER_RECOVERY_MAX_GUESSES,
} from "../runtime/chainLimits";
import { broadcastEvent } from "../runtime/runtimeEventPublisher";
import {
  clearPersistedOwnerRecovery,
  loadOwnerEmailRow,
  loadOwnerRecoveryCodeRow,
  loadOwnerRecoveryRow,
  saveOwnerEmailRow,
  saveOwnerRecoveryCodeRow,
  saveOwnerRecoveryRow,
} from "../storage/ownerRecoveryRepository";
import {
  emailProblem,
  findPersonAt,
  logAuthorityChange,
  maySignOff,
  ownerOnSignInRecord,
  passwordProblem,
  refuseUnlessOwner,
  setPasswordAtOwnerHandover,
  type Account,
} from "./companySignIn";
import {
  OWNER_NOTHING_CHANGED,
  refuseOutsideRecordFolder,
  signIdentityPayload,
  validateOwnWordsReason,
  verifyIdentitySignature,
  writeOutsideIdentityRecord,
} from "./ownerAuditRecord";
import { registerOwnerRecoveryIssueHook, registerOwnerRecoveryRevokeHook } from "./ownerRecoveryHooks";
import { runtimeDb } from "../storage/runtimeDatabase";

const scryptAsync = promisify(crypto.scrypt);

class RefusalRollback extends Error {
  constructor(readonly refusal: Refusal) {
    super(refusal.refused);
  }
}

type Refusal = { readonly refused: string };
type Outcome = { readonly message: string };

const NOTHING = OWNER_NOTHING_CHANGED;
const ALPHABET = "ABCDEFGHJKMNPQRSTVWXYZ23456789";

export type OwnerRecoveryState = "waiting" | "cancelled" | "done";

export type OwnerRecovery = {
  readonly enterpriseId: string;
  readonly ownerWorker: string;
  readonly ownerUserId: string;
  readonly reason: string;
  readonly notifyTo: string;
  readonly requestedAt: number;
  readonly effectiveAt: number;
  readonly state: OwnerRecoveryState;
  readonly closedBy?: string;
  readonly closedAt?: number;
  readonly version: number;
  readonly signature: string;
};

export type OwnerRecoveryStanding =
  | { readonly state: "none" }
  | { readonly state: "unverified" }
  | { readonly state: "verified"; readonly recovery: OwnerRecovery };

export type OwnerEmail = {
  readonly enterpriseId: string;
  readonly address: string;
  readonly recordedAt: number;
  readonly previousAddress?: string;
  readonly version: number;
  readonly signature: string;
};

export type OwnerEmailStanding =
  | { readonly state: "none" }
  | { readonly state: "unverified" }
  | { readonly state: "verified"; readonly email: OwnerEmail };

type RecoveryCodeRecord = {
  readonly enterpriseId: string;
  readonly ownerWorker: string;
  readonly ownerUserId: string;
  readonly salt: string;
  readonly hash: string;
  readonly issuedAt: number;
  readonly revokedAt?: number;
  readonly revokedReason?: string;
  readonly guessCount: number;
  readonly lastWrongAt?: number;
  readonly lockedUntil?: number;
  readonly version: number;
  readonly signature: string;
};

type CodeStanding =
  | { readonly state: "none" }
  | { readonly state: "unverified" }
  | { readonly state: "verified"; readonly record: RecoveryCodeRecord };

/** The wait before a recovery can be completed, in milliseconds. PURE. */
export function ownerRecoveryWaitMs(): number {
  return OWNER_CHANGE_LOOSENING_HOURS * 60 * 60 * 1000;
}

/** The lockout after too many wrong codes, in milliseconds. PURE. */
export function ownerRecoveryLockoutMs(): number {
  return OWNER_RECOVERY_LOCKOUT_HOURS * 60 * 60 * 1000;
}

/** A new recovery code: four groups of five letters and digits that are hard to mix up. PURE apart from randomness. */
export function newRecoveryCode(): string {
  let letters = "";
  for (let i = 0; i < 20; i += 1) {
    letters += ALPHABET[crypto.randomInt(0, ALPHABET.length)]!;
  }
  return letters.match(/.{5}/g)!.join("-");
}

/** Normalises a typed code so spaces and dashes do not matter. PURE. */
export function normalisedRecoveryCode(code: string): string {
  return code.replace(/[\s-]/g, "").toUpperCase();
}

function signCode(fields: Omit<RecoveryCodeRecord, "signature">): string {
  return signIdentityPayload("owner-recovery-code", {
    enterpriseId: fields.enterpriseId,
    ownerWorker: fields.ownerWorker,
    ownerUserId: fields.ownerUserId,
    salt: fields.salt,
    hash: fields.hash,
    issuedAt: fields.issuedAt,
    revokedAt: fields.revokedAt ?? null,
    revokedReason: fields.revokedReason ?? null,
    guessCount: fields.guessCount,
    lastWrongAt: fields.lastWrongAt ?? null,
    lockedUntil: fields.lockedUntil ?? null,
    version: fields.version,
  });
}

function signRecovery(fields: Omit<OwnerRecovery, "signature">): string {
  return signIdentityPayload("owner-recovery", {
    enterpriseId: fields.enterpriseId,
    ownerWorker: fields.ownerWorker,
    ownerUserId: fields.ownerUserId,
    reason: fields.reason,
    notifyTo: fields.notifyTo,
    requestedAt: fields.requestedAt,
    effectiveAt: fields.effectiveAt,
    state: fields.state,
    closedBy: fields.closedBy ?? null,
    closedAt: fields.closedAt ?? null,
    version: fields.version,
  });
}

function signEmail(fields: Omit<OwnerEmail, "signature">): string {
  return signIdentityPayload("owner-email", {
    enterpriseId: fields.enterpriseId,
    address: fields.address,
    recordedAt: fields.recordedAt,
    previousAddress: fields.previousAddress ?? null,
    version: fields.version,
  });
}

function hashCode(code: string, salt: string): string {
  return crypto.scryptSync(normalisedRecoveryCode(code), salt, 64).toString("hex");
}

async function hashCodeAsync(code: string, salt: string): Promise<string> {
  const derived = (await scryptAsync(normalisedRecoveryCode(code), salt, 64)) as Buffer;
  return derived.toString("hex");
}

function hashesMatch(storedHex: string, actualHex: string): boolean {
  const expected = Buffer.from(storedHex, "hex");
  const actual = Buffer.from(actualHex, "hex");
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

function getCode(enterpriseId: string): CodeStanding {
  const text = loadOwnerRecoveryCodeRow(enterpriseId);
  if (text === undefined) return { state: "none" };
  try {
    const record = JSON.parse(text) as RecoveryCodeRecord;
    const { signature, ...rest } = record;
    if (record.enterpriseId === enterpriseId && verifyIdentitySignature(signCode(rest), signature)) return { state: "verified", record };
  } catch {
    // Unreadable: fails closed below.
  }
  return { state: "unverified" };
}

function saveCode(fields: Omit<RecoveryCodeRecord, "signature">): RecoveryCodeRecord {
  const signed = { ...fields, signature: signCode(fields) };
  saveOwnerRecoveryCodeRow(fields.enterpriseId, JSON.stringify(signed));
  return signed;
}

/** The business's latest recovery, verified. SIDE EFFECT: Reads the database and the signing secret. */
export function getOwnerRecovery(enterpriseId: string): OwnerRecoveryStanding {
  const text = loadOwnerRecoveryRow(enterpriseId);
  if (text === undefined) return { state: "none" };
  try {
    const recovery = JSON.parse(text) as OwnerRecovery;
    const { signature, ...rest } = recovery;
    if (recovery.enterpriseId === enterpriseId && verifyIdentitySignature(signRecovery(rest), signature)) return { state: "verified", recovery };
  } catch {
    // Unreadable: fails closed below.
  }
  return { state: "unverified" };
}

/** The owner's email on record, verified. SIDE EFFECT: Reads the database and the signing secret. */
export function getOwnerEmail(enterpriseId: string): OwnerEmailStanding {
  const text = loadOwnerEmailRow(enterpriseId);
  if (text === undefined) return { state: "none" };
  try {
    const email = JSON.parse(text) as OwnerEmail;
    const { signature, ...rest } = email;
    if (email.enterpriseId === enterpriseId && verifyIdentitySignature(signEmail(rest), signature)) return { state: "verified", email };
  } catch {
    // Unreadable: fails closed below.
  }
  return { state: "unverified" };
}

/** Whether the email on record can be used for a recovery notice. SIDE EFFECT: Reads the record. */
export function ownerEmailUsableForRecovery(enterpriseId: string, now = Date.now()): { readonly address: string } | Refusal {
  const standing = getOwnerEmail(enterpriseId);
  if (standing.state === "unverified") return { refused: "The owner's email on record could not be checked, so recovery is refused." };
  if (standing.state === "none") return { refused: "Recovery is refused: there is no owner email on record. Set one with /owner-change email." };
  if (now < standing.email.recordedAt + ownerRecoveryWaitMs()) {
    return { refused: `Recovery is refused until ${formatNzTimeThenDay(standing.email.recordedAt + ownerRecoveryWaitMs())}, when the owner's email has been on record long enough.` };
  }
  return { address: standing.email.address };
}

/** Where the records that outlive /reset go. SIDE EFFECT: Reads the environment. */
export function ownerRecoveryRecordDirectory(): string {
  return path.join(resolveResetPaths().outsideDirectory, "owner recovery");
}

function refuseRecordFolder(): string | undefined {
  return refuseOutsideRecordFolder(ownerRecoveryRecordDirectory(), "a recovery");
}

type RecordStep = "issued" | "rotated" | "revoked" | "requested" | "cancelled" | "done" | "locked" | "email-set" | "email-changed";

function writeRecoveryRecord(step: RecordStep, fields: Record<string, unknown>, at: number): Refusal | undefined {
  const enterpriseId = String(fields.enterpriseId ?? "");
  const record = {
    kind: "arturo-owner-recovery-record",
    version: 1,
    step,
    business: getEnterprise(enterpriseId)?.name ?? enterpriseId,
    ...fields,
    atNz: formatNzTime(at),
    at,
  };
  return writeOutsideIdentityRecord({
    directory: ownerRecoveryRecordDirectory(),
    subject: "a recovery",
    step,
    enterpriseId,
    record,
    at,
  });
}

function reasonProblem(reason: string): string | undefined {
  return validateOwnWordsReason(reason);
}

function botRefusal(): Refusal | undefined {
  if (isBotSessionActive()) return { refused: `Bot mode cannot start or complete a recovery. ${NOTHING}` };
  return undefined;
}

function liveCode(standing: CodeStanding): RecoveryCodeRecord | undefined {
  if (standing.state !== "verified") return undefined;
  if (standing.record.revokedAt !== undefined) return undefined;
  return standing.record;
}

function authority(enterpriseId: string, what: string, person: string, by: string, at: number, byUserId?: string): void {
  logAuthorityChange({ enterpriseId, what, person, by, ...(byUserId ? { byUserId } : {}), at });
}

/**
 * Issues a new recovery code for the current owner, shown once to the
 * caller. Any earlier live code is revoked. Stores only a salted scrypt hash.
 *
 * SIDE EFFECT: Writes a signed record, an outside file and the authority log.
 */
export function issueOwnerRecoveryCode(input: {
  readonly enterpriseId: string;
  readonly ownerWorker: string;
  readonly ownerUserId: string;
  readonly reason: "issued" | "rotated" | "used" | "handover";
  readonly by?: string;
  readonly now?: number;
}): { readonly code: string } | Refusal {
  const enterprise = getEnterprise(input.enterpriseId);
  if (!enterprise) return { refused: `That business was not found. ${NOTHING}` };
  const folderProblem = refuseRecordFolder();
  if (folderProblem) return { refused: folderProblem };
  const now = input.now ?? Date.now();
  const standing = getCode(enterprise.id);
  if (standing.state === "unverified") return { refused: `The last recovery code could not be checked, so a new one cannot be issued. ${NOTHING}` };
  const code = newRecoveryCode();
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = hashCode(code, salt);
  const step: RecordStep = input.reason === "rotated" || liveCode(standing) ? "rotated" : "issued";
  const written = writeRecoveryRecord(step, {
    enterpriseId: enterprise.id,
    ownerWorker: input.ownerWorker,
    reason: input.reason,
    issuedAtNz: formatNzTime(now),
  }, now);
  if (written) return written;
  const previous = standing.state === "verified" ? standing.record : undefined;
  saveCode({
    enterpriseId: enterprise.id,
    ownerWorker: input.ownerWorker,
    ownerUserId: input.ownerUserId,
    salt,
    hash,
    issuedAt: now,
    guessCount: 0,
    version: (previous?.version ?? 0) + 1,
  });
  const what = input.reason === "rotated"
    ? "recovery code was rotated"
    : input.reason === "used"
      ? "recovery code was issued after a recovery"
      : input.reason === "handover"
        ? "recovery code was issued at the change of owner"
        : "recovery code was issued";
  authority(enterprise.id, what, input.ownerWorker, input.by ?? input.ownerWorker, now, input.ownerUserId);
  broadcastEvent("identity.owner-recovery", "warn", `${input.ownerWorker} was issued a recovery code for ${enterprise.name}. The code is shown once and is not stored in the clear.`);
  return { code };
}

/**
 * Revokes a live recovery code (a change of owner, /reset, rotation, or a
 * used code). Refuses before mutating the database if the outside audit
 * record cannot be written.
 *
 * SIDE EFFECT: May write a signed record, an outside file and the authority log.
 */
export function revokeOwnerRecoveryCode(input: {
  readonly enterpriseId: string;
  readonly reason: "owner-change" | "reset" | "rotated" | "used";
  readonly by?: string;
  readonly now?: number;
}): Refusal | undefined {
  const standing = getCode(input.enterpriseId);
  const live = liveCode(standing);
  if (!live) return undefined;
  const now = input.now ?? Date.now();
  const { signature: _signature, ...rest } = live;
  const written = writeRecoveryRecord("revoked", {
    enterpriseId: input.enterpriseId,
    ownerWorker: live.ownerWorker,
    reason: input.reason,
  }, now);
  if (written) return written;
  saveCode({ ...rest, revokedAt: now, revokedReason: input.reason, version: rest.version + 1 });
  authority(input.enterpriseId, `recovery code was revoked (${input.reason})`, live.ownerWorker, input.by ?? live.ownerWorker, now, live.ownerUserId);
  const business = getEnterprise(input.enterpriseId)?.name ?? input.enterpriseId;
  broadcastEvent("identity.owner-recovery", "warn", `The recovery code for ${business} was revoked (${input.reason}).`);
  return undefined;
}

/** Used by a change of owner so the old owner's code cannot be used. SIDE EFFECT: May revoke the live code. */
export function revokeOwnerRecoveryOnOwnerChange(enterpriseId: string, by: string, at: number): Refusal | undefined {
  return revokeOwnerRecoveryCode({ enterpriseId, reason: "owner-change", by, now: at });
}

function lockedUntil(record: RecoveryCodeRecord, now: number): number | undefined {
  if (record.lockedUntil !== undefined && now < record.lockedUntil) return record.lockedUntil;
  return undefined;
}

/**
 * Checks a typed recovery code without consuming it. Wrong guesses are
 * counted in the signed record; five of them start a 24-hour lockout.
 * The clear code is never logged.
 *
 * SIDE EFFECT: May update the signed record, the authority log, an outside file, and send a notice.
 */
export async function checkOwnerRecoveryCode(input: {
  readonly enterpriseId: string;
  readonly code: string;
  readonly now?: number;
}): Promise<{ readonly ok: true } | Refusal> {
  const enterprise = getEnterprise(input.enterpriseId);
  if (!enterprise) return { refused: "That business was not found." };
  const standing = getCode(enterprise.id);
  if (standing.state === "unverified") return { refused: "The recovery code could not be checked, so recovery is refused." };
  const live = liveCode(standing);
  if (!live) return { refused: "There is no recovery code for this business. The owner issues one while signed in, with /owner-change rotate-recovery." };
  const now = input.now ?? Date.now();
  const until = lockedUntil(live, now);
  if (until !== undefined) {
    authority(enterprise.id, "recovery guess while locked", live.ownerWorker, live.ownerWorker, now, live.ownerUserId);
    return { refused: `Recovery is locked until ${formatNzTimeThenDay(until)} after too many wrong codes.` };
  }
  const salt = live.salt;
  const actual = await hashCodeAsync(input.code, salt);
  if (hashesMatch(live.hash, actual)) return { ok: true };

  const guessCount = live.guessCount + 1;
  const hitLockout = guessCount >= OWNER_RECOVERY_MAX_GUESSES;
  const nextLockedUntil = hitLockout ? now + ownerRecoveryLockoutMs() : live.lockedUntil;
  const { signature: _signature, ...rest } = live;
  saveCode({ ...rest, guessCount, lastWrongAt: now, lockedUntil: nextLockedUntil, version: rest.version + 1 });
  authority(enterprise.id, hitLockout ? `recovery locked after ${OWNER_RECOVERY_MAX_GUESSES} wrong codes` : "recovery code was guessed wrongly", live.ownerWorker, live.ownerWorker, now, live.ownerUserId);
  if (hitLockout) {
    const lockedWritten = writeRecoveryRecord("locked", { enterpriseId: enterprise.id, ownerWorker: live.ownerWorker, guessCount, lockedUntilNz: formatNzTime(nextLockedUntil ?? now) }, now);
    if (lockedWritten) {
      authority(enterprise.id, `recovery lockout outside record could not be written: ${lockedWritten.refused}`, live.ownerWorker, live.ownerWorker, now, live.ownerUserId);
      broadcastEvent("identity.owner-recovery", "warn", `Recovery lockout for ${enterprise.name} is active, but its outside audit record could not be written: ${lockedWritten.refused}`);
    }
    broadcastEvent("identity.owner-recovery", "warn", `Recovery for ${enterprise.name} is locked for ${OWNER_RECOVERY_LOCKOUT_HOURS} hours after too many wrong codes.`);
    const email = getOwnerEmail(enterprise.id);
    if (email.state === "verified") {
      await sendClaimOnceMail({
        to: email.email.address,
        subject: `${enterprise.name}: recovery is locked after wrong codes`,
        text: `Someone typed a wrong recovery code for ${enterprise.name} ${OWNER_RECOVERY_MAX_GUESSES} times. Recovery is locked until ${formatNzTimeThenDay(nextLockedUntil ?? now)}. If this was not you, cancel any waiting recovery at the Arturo computer with /owner-change recover-cancel.`,
      });
    }
    return { refused: `That recovery code is not right. Recovery is locked until ${formatNzTimeThenDay(nextLockedUntil ?? now)} after ${OWNER_RECOVERY_MAX_GUESSES} wrong codes.` };
  }
  return { refused: "That recovery code is not right." };
}

/**
 * Records the owner's email at setup, or when none is on record yet. This
 * is not a change of an existing address, so no notice is sent. The address
 * cannot be used for recovery until it has been on record for 12 hours.
 *
 * SIDE EFFECT: Writes a signed record, an outside file and the authority log.
 */
export function recordOwnerEmail(input: {
  readonly enterpriseId: string;
  readonly address: string;
  readonly now?: number;
}): { readonly address: string } | Refusal {
  const enterprise = getEnterprise(input.enterpriseId);
  if (!enterprise) return { refused: `That business was not found. ${NOTHING}` };
  const problem = emailProblem(input.address);
  if (problem) return { refused: `${problem} ${NOTHING}` };
  const standing = getOwnerEmail(enterprise.id);
  if (standing.state === "unverified") return { refused: `The owner's email on record could not be checked. ${NOTHING}` };
  if (standing.state === "verified") return { refused: `An owner email is already on record. Change it with /owner-change email. ${NOTHING}` };
  const folderProblem = refuseRecordFolder();
  if (folderProblem) return { refused: folderProblem };
  const now = input.now ?? Date.now();
  const address = input.address.trim();
  const fields: Omit<OwnerEmail, "signature"> = { enterpriseId: enterprise.id, address, recordedAt: now, version: 1 };
  const written = writeRecoveryRecord("email-set", { enterpriseId: enterprise.id, address, recordedAtNz: formatNzTime(now) }, now);
  if (written) return written;
  saveOwnerEmailRow(enterprise.id, JSON.stringify({ ...fields, signature: signEmail(fields) }));
  const owner = ownerOnSignInRecord(enterprise.id);
  authority(enterprise.id, "owner email was recorded", owner?.worker ?? "the owner", owner?.worker ?? "the owner", now, owner?.userId);
  return { address };
}

/**
 * Changes the owner's email, or records the first one after setup. A change
 * is an owner action: the signed-in owner, and a notice to the old address
 * that must be accepted, before anything is written. The new address cannot
 * be used for recovery until it has been on record for 12 hours.
 *
 * SIDE EFFECT: May send a notice; writes a signed record, an outside file and the authority log.
 */
export async function changeOwnerEmail(input: {
  readonly enterpriseId: string;
  readonly actor: Account | undefined;
  readonly address: string;
  readonly now?: number;
}): Promise<Outcome | Refusal> {
  const enterprise = getEnterprise(input.enterpriseId);
  if (!enterprise) return { refused: `That business was not found. ${NOTHING}` };
  const current = ownerOnSignInRecord(enterprise.id);
  if (!current) return { refused: `${enterprise.name} has no owner who can sign in yet. The owner sets a password with /owner-password first. ${NOTHING}` };
  if (refuseUnlessOwner(input.actor, enterprise.id, "change the owner's email", "refused") || input.actor!.userId !== current.userId) {
    return { refused: `Only the owner of ${enterprise.name}, signed in, can change the owner's email. ${NOTHING}` };
  }
  const problem = emailProblem(input.address);
  if (problem) return { refused: `${problem} ${NOTHING}` };
  const standing = getOwnerEmail(enterprise.id);
  if (standing.state === "unverified") return { refused: `The owner's email on record could not be checked. ${NOTHING}` };
  const address = input.address.trim();
  if (standing.state === "none") {
    const recorded = recordOwnerEmail({ enterpriseId: enterprise.id, address, now: input.now });
    if ("refused" in recorded) return recorded;
    return { message: `${recorded.address} is now the owner's email on record. Recovery notices will go only to this address, once it has been on record for ${OWNER_CHANGE_LOOSENING_HOURS} hours.` };
  }
  if (standing.email.address.toLowerCase() === address.toLowerCase()) return { refused: `${address} is already the owner's email on record. ${NOTHING}` };
  const folderProblem = refuseRecordFolder();
  if (folderProblem) return { refused: folderProblem };
  const now = input.now ?? Date.now();
  const sent = await sendClaimOnceMail({
    to: standing.email.address,
    subject: `${enterprise.name}: ${current.name} asked to change the owner's email`,
    text: `${current.name} asked to change the owner's email for ${enterprise.name} from ${standing.email.address} to a new address. Recovery notices will go only to the new address once it has been on record for ${OWNER_CHANGE_LOOSENING_HOURS} hours. If this was not you, sign in at the Arturo computer and set the address back with /owner-change email.`,
  });
  if (sent !== "accepted") return { refused: `The notice could not be sent, so ${NOTHING.toLowerCase()}` };
  const fields: Omit<OwnerEmail, "signature"> = {
    enterpriseId: enterprise.id,
    address,
    recordedAt: now,
    previousAddress: standing.email.address,
    version: standing.email.version + 1,
  };
  const written = writeRecoveryRecord("email-changed", {
    enterpriseId: enterprise.id,
    address,
    previousAddress: standing.email.address,
    recordedAtNz: formatNzTime(now),
  }, now);
  if (written) return written;
  saveOwnerEmailRow(enterprise.id, JSON.stringify({ ...fields, signature: signEmail(fields) }));
  authority(enterprise.id, "owner email was changed", current.worker, current.worker, now, current.userId);
  broadcastEvent("identity.owner-recovery", "warn", `${current.name} changed the owner's email for ${enterprise.name}. The new address cannot be used for recovery until ${formatNzTimeThenDay(now + ownerRecoveryWaitMs())}.`);
  return { message: `The owner's email is now ${address}. A notice went to ${standing.email.address}. Recovery notices will go only to the new address from ${formatNzTimeThenDay(now + ownerRecoveryWaitMs())}.` };
}

/**
 * Starts a recovery of the same owner's password. The code is checked, then
 * a notice is sent to the email on record (never a typed address) and must
 * be accepted before anything is written. Starting does not use the code up.
 *
 * SIDE EFFECT: May count a wrong guess; sends a notice; writes a file, the signed working copy and an Event.
 */
export async function requestOwnerRecovery(input: {
  readonly enterpriseId: string;
  readonly reason: string;
  readonly code: string;
  readonly now?: number;
}): Promise<Outcome | Refusal> {
  const bot = botRefusal();
  if (bot) return bot;
  const enterprise = getEnterprise(input.enterpriseId);
  if (!enterprise) return { refused: `That business was not found. ${NOTHING}` };
  const problem = reasonProblem(input.reason);
  if (problem) return { refused: `${problem} ${NOTHING}` };
  const current = ownerOnSignInRecord(enterprise.id);
  if (!current) return { refused: `${enterprise.name} has no owner who can sign in yet, so there is nothing to recover. ${NOTHING}` };
  const usable = ownerEmailUsableForRecovery(enterprise.id, input.now ?? Date.now());
  if ("refused" in usable) return { refused: `${usable.refused} ${NOTHING}` };
  const { getOwnerChange } = await import("./ownerChange");
  const change = getOwnerChange(enterprise.id);
  if (change.state === "unverified") return { refused: `The last change of owner could not be checked, so a recovery cannot start. ${NOTHING}` };
  if (change.state === "verified" && change.change.state === "waiting") return { refused: `A change of owner is already waiting. Cancel it first. ${NOTHING}` };
  const standing = getOwnerRecovery(enterprise.id);
  if (standing.state === "unverified") return { refused: `The last recovery could not be checked, so no new one can start. ${NOTHING}` };
  if (standing.state === "verified" && standing.recovery.state === "waiting") return { refused: `A recovery is already waiting. Cancel it first. ${NOTHING}` };
  const folderProblem = refuseRecordFolder();
  if (folderProblem) return { refused: folderProblem };
  const now = input.now ?? Date.now();
  const checked = await checkOwnerRecoveryCode({ enterpriseId: enterprise.id, code: input.code, now });
  if ("refused" in checked) return { refused: `${checked.refused} ${NOTHING}` };
  const effectiveAt = now + ownerRecoveryWaitMs();
  const when = `The password can be reset from ${formatNzTimeThenDay(effectiveAt)} unless someone cancels.`;
  const sent = await sendClaimOnceMail({
    to: usable.address,
    subject: `${enterprise.name}: a password recovery was started for ${current.name}`,
    text: `A recovery of the owner password for ${enterprise.name} was started. Reason: ${input.reason.trim()}\n\n${when} Until then the existing sign-in keeps working, so ${current.name} can cancel it. Anyone who can sign off may cancel it at the Arturo computer with /owner-change recover-cancel. The owner stays the same: a recovery can never name a new owner.`,
  });
  if (sent !== "accepted") return { refused: `The notice could not be sent, so ${NOTHING.toLowerCase()}` };
  const fields: Omit<OwnerRecovery, "signature"> = {
    enterpriseId: enterprise.id,
    ownerWorker: current.worker,
    ownerUserId: current.userId,
    reason: input.reason.trim(),
    notifyTo: usable.address,
    requestedAt: now,
    effectiveAt,
    state: "waiting",
    version: (standing.state === "verified" ? standing.recovery.version : 0) + 1,
  };
  const written = writeRecoveryRecord("requested", {
    enterpriseId: enterprise.id,
    ownerWorker: current.worker,
    reason: fields.reason,
    notifyTo: fields.notifyTo,
    requestedAtNz: formatNzTime(now),
    effectiveAtNz: formatNzTime(effectiveAt),
  }, now);
  if (written) return written;
  saveOwnerRecoveryRow(enterprise.id, JSON.stringify({ ...fields, signature: signRecovery(fields) }));
  authority(enterprise.id, "password recovery was started", current.worker, current.worker, now, current.userId);
  broadcastEvent("identity.owner-recovery", "warn", `A recovery of the owner password for ${enterprise.name} was started. ${when} Reason: ${fields.reason}`);
  return { message: `${when} Until then the existing sign-in keeps working. A notice went to the owner's email on record.` };
}

/** Cancels a waiting recovery. Anyone who can sign off. SIDE EFFECT: Writes a file, the working copy and an Event. */
export function cancelOwnerRecovery(input: { readonly enterpriseId: string; readonly as: string; readonly now?: number }): Outcome | Refusal {
  const enterprise = getEnterprise(input.enterpriseId);
  if (!enterprise) return { refused: "That business was not found." };
  const as = findPersonAt(enterprise.id, input.as);
  if (!as || !maySignOff(enterprise.id, as)) return { refused: "Only someone who can sign off may cancel a recovery." };
  const standing = getOwnerRecovery(enterprise.id);
  if (standing.state === "unverified") return { refused: "The recovery could not be checked. Nothing was changed." };
  if (standing.state !== "verified" || standing.recovery.state !== "waiting") return { refused: "No recovery is waiting." };
  const now = input.now ?? Date.now();
  const { signature: _signature, ...rest } = standing.recovery;
  const fields = { ...rest, state: "cancelled" as const, closedBy: as, closedAt: now, version: rest.version + 1 };
  const written = writeRecoveryRecord("cancelled", {
    enterpriseId: enterprise.id,
    ownerWorker: rest.ownerWorker,
    reason: rest.reason,
    notifyTo: rest.notifyTo,
    by: as,
  }, now);
  if (written) return written;
  saveOwnerRecoveryRow(enterprise.id, JSON.stringify({ ...fields, signature: signRecovery(fields) }));
  authority(enterprise.id, "password recovery was cancelled", rest.ownerWorker, as, now);
  broadcastEvent("identity.owner-recovery", "warn", `${as} cancelled the owner password recovery for ${enterprise.name}.`);
  return { message: `The recovery was cancelled. ${getWorker(rest.ownerWorker)?.displayName ?? rest.ownerWorker} stays the owner, and the recovery code can still be used.` };
}

/**
 * Completes a recovery after the wait: the same owner's password is reset.
 * The code is required again (starting did not use it up). A new code is
 * then issued and shown once.
 *
 * SIDE EFFECT: Writes a file, changes the password, uses the old code up, issues a new one.
 */
export async function completeOwnerRecovery(input: {
  readonly enterpriseId: string;
  readonly code: string;
  readonly password: string;
  readonly now?: number;
}): Promise<Outcome | Refusal> {
  const bot = botRefusal();
  if (bot) return bot;
  const enterprise = getEnterprise(input.enterpriseId);
  if (!enterprise) return { refused: `That business was not found. ${NOTHING}` };
  const standing = getOwnerRecovery(enterprise.id);
  if (standing.state === "unverified") return { refused: `The recovery could not be checked, so it can't be completed. ${NOTHING}` };
  if (standing.state !== "verified" || standing.recovery.state !== "waiting") return { refused: `No recovery is waiting. ${NOTHING}` };
  const recovery = standing.recovery;
  const now = input.now ?? Date.now();
  if (now < recovery.effectiveAt) return { refused: `The recovery can't be completed until ${formatNzTimeThenDay(recovery.effectiveAt)}. ${NOTHING}` };
  const current = ownerOnSignInRecord(enterprise.id);
  if (!current || current.worker !== recovery.ownerWorker || current.userId !== recovery.ownerUserId) {
    return { refused: `The owner has changed since this was asked, so it no longer applies. ${NOTHING}` };
  }
  const passwordIssue = passwordProblem(input.password);
  if (passwordIssue) return { refused: `${passwordIssue} ${NOTHING}` };
  const folderProblem = refuseRecordFolder();
  if (folderProblem) return { refused: folderProblem };
  const checked = await checkOwnerRecoveryCode({ enterpriseId: enterprise.id, code: input.code, now });
  if ("refused" in checked) return { refused: `${checked.refused} ${NOTHING}` };
  const codeStanding = getCode(enterprise.id);
  if (codeStanding.state === "unverified") return { refused: `The last recovery code could not be checked, so a new one cannot be issued. ${NOTHING}` };
  const previousCode = codeStanding.state === "verified" ? codeStanding.record : undefined;
  const newCode = newRecoveryCode();
  const newSalt = crypto.randomBytes(16).toString("hex");
  const newHash = await hashCodeAsync(newCode, newSalt);
  const { signature: _signature, ...rest } = recovery;
  const fields = { ...rest, state: "done" as const, closedBy: current.worker, closedAt: now, version: rest.version + 1 };
  const writtenDone = writeRecoveryRecord("done", {
    enterpriseId: enterprise.id,
    ownerWorker: current.worker,
    reason: recovery.reason,
    notifyTo: recovery.notifyTo,
  }, now);
  if (writtenDone) return writtenDone;
  const writtenIssued = writeRecoveryRecord(previousCode && previousCode.revokedAt === undefined ? "rotated" : "issued", {
    enterpriseId: enterprise.id,
    ownerWorker: current.worker,
    reason: "used",
    issuedAtNz: formatNzTime(now),
  }, now);
  if (writtenIssued) return writtenIssued;

  try {
    runtimeDb.transaction(() => {
      const passwordSet = setPasswordAtOwnerHandover({ enterpriseId: enterprise.id, person: current.worker, password: input.password, now, what: "chose a password after recovery" });
      if ("refused" in passwordSet) throw new RefusalRollback(passwordSet);
      saveCode({
        enterpriseId: enterprise.id,
        ownerWorker: current.worker,
        ownerUserId: current.userId,
        salt: newSalt,
        hash: newHash,
        issuedAt: now,
        guessCount: 0,
        version: (previousCode?.version ?? 0) + 1,
      });
      saveOwnerRecoveryRow(enterprise.id, JSON.stringify({ ...fields, signature: signRecovery(fields) }));
      if (previousCode && previousCode.revokedAt === undefined) {
        authority(enterprise.id, "recovery code was revoked (used)", current.worker, current.worker, now, current.userId);
      }
      authority(enterprise.id, "recovery code was issued after a recovery", current.worker, current.worker, now, current.userId);
      authority(enterprise.id, "password recovery was completed", current.worker, current.worker, now, current.userId);
    })();
  } catch (error) {
    if (error instanceof RefusalRollback) return error.refusal;
    throw error;
  }

  broadcastEvent("identity.owner-recovery", "warn", `The owner password for ${enterprise.name} was reset after a recovery. A new recovery code was issued and is shown once.`);
  return {
    message: [
      `The owner password for ${current.name} has been reset. Every session has ended.`,
      "Write this new recovery code down and keep it offline. Arturo will not show it again, and it is not stored in the clear:",
      newCode,
    ].join("\n"),
  };
}

/**
 * The signed-in owner rotates the recovery code at once (a tightening).
 * The old code is revoked immediately only once the new code and its
 * outside audit record are ready, and the new code is shown once.
 *
 * SIDE EFFECT: Revokes the old code and issues a new one atomically.
 */
export function rotateOwnerRecoveryCode(input: {
  readonly enterpriseId: string;
  readonly actor: Account | undefined;
  readonly now?: number;
}): Outcome | Refusal {
  const enterprise = getEnterprise(input.enterpriseId);
  if (!enterprise) return { refused: `That business was not found. ${NOTHING}` };
  const current = ownerOnSignInRecord(enterprise.id);
  if (!current) return { refused: `${enterprise.name} has no owner who can sign in yet. The owner sets a password with /owner-password first. ${NOTHING}` };
  if (refuseUnlessOwner(input.actor, enterprise.id, "rotate the recovery code", "refused") || input.actor!.userId !== current.userId) {
    return { refused: `Only the owner of ${enterprise.name}, signed in, can rotate the recovery code. ${NOTHING}` };
  }
  const folderProblem = refuseRecordFolder();
  if (folderProblem) return { refused: folderProblem };
  const now = input.now ?? Date.now();
  const standing = getCode(enterprise.id);
  if (standing.state === "unverified") return { refused: `The last recovery code could not be checked, so it cannot be rotated. ${NOTHING}` };
  const previous = standing.state === "verified" ? standing.record : undefined;
  const hadLive = Boolean(liveCode(standing));
  const code = newRecoveryCode();
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = hashCode(code, salt);
  const written = writeRecoveryRecord("rotated", {
    enterpriseId: enterprise.id,
    ownerWorker: current.worker,
    reason: "rotated",
    issuedAtNz: formatNzTime(now),
  }, now);
  if (written) return written;
  runtimeDb.transaction(() => {
    saveCode({
      enterpriseId: enterprise.id,
      ownerWorker: current.worker,
      ownerUserId: current.userId,
      salt,
      hash,
      issuedAt: now,
      guessCount: 0,
      version: (previous?.version ?? 0) + 1,
    });
    if (hadLive) {
      authority(enterprise.id, "recovery code was revoked (rotated)", current.worker, current.worker, now, current.userId);
    }
    authority(enterprise.id, "recovery code was rotated", current.worker, current.worker, now, current.userId);
  })();
  broadcastEvent("identity.owner-recovery", "warn", `${current.worker} was issued a recovery code for ${enterprise.name}. The code is shown once and is not stored in the clear.`);
  return {
    message: [
      "The old recovery code, if there was one, no longer works.",
      "Write this new recovery code down and keep it offline. Arturo will not show it again, and it is not stored in the clear:",
      code,
    ].join("\n"),
  };
}

/** One line for /owner-change status, covering recovery and the email on record. SIDE EFFECT: Reads the records. */
export function describeOwnerRecovery(enterpriseId: string, now = Date.now()): string {
  const email = getOwnerEmail(enterpriseId);
  const emailLine = email.state === "unverified"
    ? "The owner's email on record could not be checked, so recovery is refused."
    : email.state === "none"
      ? "There is no owner email on record, so a forgotten password cannot be recovered. Set one with /owner-change email."
      : now < email.email.recordedAt + ownerRecoveryWaitMs()
        ? `The owner's email on record is ${email.email.address}. Recovery is refused until ${formatNzTimeThenDay(email.email.recordedAt + ownerRecoveryWaitMs())}, when it has been on record long enough.`
        : `The owner's email on record is ${email.email.address}.`;
  const code = getCode(enterpriseId);
  const live = liveCode(code);
  const locked = live ? lockedUntil(live, now) : undefined;
  const codeLine = code.state === "unverified"
    ? "The recovery code could not be checked."
    : live
      ? locked
        ? `Recovery is locked until ${formatNzTimeThenDay(locked)} after too many wrong codes.`
        : "A recovery code is on record (only a hash is stored)."
      : "No recovery code is on record. The owner issues one while signed in, with /owner-change rotate-recovery.";
  const standing = getOwnerRecovery(enterpriseId);
  if (standing.state === "unverified") return `${emailLine} ${codeLine} The last recovery could not be checked, so none can start or complete.`;
  if (standing.state === "none" || standing.recovery.state !== "waiting") return `${emailLine} ${codeLine}`;
  return standing.recovery.effectiveAt > now
    ? `${emailLine} ${codeLine} A password recovery is waiting: it can be completed from ${formatNzTimeThenDay(standing.recovery.effectiveAt)} unless someone cancels.`
    : `${emailLine} ${codeLine} A password recovery is ready: complete it with /owner-change recover-complete and a new password.`;
}

/**
 * Issues a recovery code when the owner's first password is set, if none is
 * live. Returns the code to show once, or undefined if one was already live.
 *
 * SIDE EFFECT: May issue a code.
 */
export function issueOwnerRecoveryCodeIfNeeded(input: {
  readonly enterpriseId: string;
  readonly now?: number;
}): { readonly code: string } | Refusal | undefined {
  const current = ownerOnSignInRecord(input.enterpriseId);
  if (!current) return undefined;
  const standing = getCode(input.enterpriseId);
  if (standing.state === "unverified") return { refused: "The last recovery code could not be checked, so a new one cannot be issued." };
  if (liveCode(standing)) return undefined;
  return issueOwnerRecoveryCode({
    enterpriseId: input.enterpriseId,
    ownerWorker: current.worker,
    ownerUserId: current.userId,
    reason: "issued",
    by: current.worker,
    now: input.now,
  });
}

/** The line that shows a newly issued recovery code once. PURE. */
export function recoveryCodeShownOnce(code: string): string {
  return [
    "Write this recovery code down and keep it offline. Arturo will not show it again, and it is not stored in the clear. A forgotten owner password can be reset only with this code, through /owner-change recover, after a notice to the owner's email on record and a 12-hour wait.",
    code,
  ].join("\n");
}

/** SIDE EFFECT: Deletes every working copy (tests and /reset). Live codes are revoked first. The records outside the data folder stay. */
export function clearOwnerRecovery(now = Date.now()): void {
  let rows: { enterpriseId: string }[] = [];
  try {
    rows = runtimeDb.prepare("SELECT enterprise_id AS enterpriseId FROM owner_recovery_codes").all() as { enterpriseId: string }[];
  } catch {
    // The table may not exist in a very early test.
  }
  for (const row of rows) {
    try {
      revokeOwnerRecoveryCode({ enterpriseId: row.enterpriseId, reason: "reset", now });
    } catch {
      // Still clear below.
    }
  }
  clearPersistedOwnerRecovery();
}

registerOwnerRecoveryRevokeHook(revokeOwnerRecoveryOnOwnerChange);
registerOwnerRecoveryIssueHook(issueOwnerRecoveryCodeIfNeeded);

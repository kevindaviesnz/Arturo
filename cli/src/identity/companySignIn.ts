/**
 * Signing in to the company page, so more than one person can use it.
 *
 * Until now the page trusted whoever was at the computer: every decision
 * named a person picked from a list ("Sign off as John Smith", "You are"),
 * and that name went into signed records although nobody proved it. Once a
 * business turns sign-in on, the page answers only someone signed in as one
 * of its people, and every decision is made as that person and no other
 * (company/companyAccess.ts).
 *
 * People, roles and sessions reuse what the review server already had
 * (organisationIdentity.ts): a User per person, a membership in the business
 * with a role (owner, admin, member, reviewer), the User bound to the
 * person's Human Worker, and hashed session tokens. Added here:
 *
 *   - turning sign-in on for a business, by its owner, once, signed;
 *   - invite codes the owner issues (no email needed), used once, within
 *     three days, to choose a password. A lost password is a new code from
 *     the owner: there is no self-service recovery;
 *   - passwords, hashed with scrypt, and limits on wrong guesses;
 *   - the right to sign off work, which only the owner gives or takes away,
 *     each change signed (SignOffGrant). With sign-in on, a person signs off
 *     on the page only with a grant whose signature verifies, so changing a
 *     person's mode in the data directory is not enough;
 *   - every change of who holds authority (sign-in, invites, roles,
 *     suspensions, sign-off rights) appended to a signed, hash-chained log
 *     (authority_changes), so an edit or a removal in the middle shows.
 *
 * Signatures use the local approval signing key, so someone who can read the
 * data directory and that key can forge them (THREAT_MODEL.md item 1).
 *
 * The owner fence (THREAT_MODEL.md item 4): nothing here resets the owner's
 * password from outside, or makes anyone the owner, except the first owner
 * when sign-in is turned on and a completed /owner-change (ownerChange.ts,
 * through applyOwnerChange). An invite for an owner who has a password, a
 * role change to or from owner, and turning sign-in on for anyone but an
 * owner already on record are refused. No flag or setting turns this off.
 */

import crypto from "node:crypto";

import { peopleOf } from "../clients/clientCommands";
import { endDraftsForInvolving } from "../staffing/draftsFor";
import { formatRoleChangeHandBackConfirm, openHandBacksForLostRight, waitingDraftsForPerson } from "../staffing/handBack";
import { recordStaffChangeEvent } from "../staffing/staffChanges";
import { isApprovalCapableMode } from "../control/humanWorkerMode";
import { addWorker, getWorker, setHumanWorkerSignOff } from "../control/workers";
import { isBotOperator } from "./botOperatorIdentity";
import { getEnterprise } from "../enterprise/enterpriseStore";
import { getLocalApprovalSigningSecret } from "../runtime/runtimeSecrets";
import { runtimeDb } from "../storage/runtimeDatabase";
import {
  appendAuthorityChange,
  clearPersistedSignIn,
  consumeSignInInvite,
  insertCompanySignIn,
  loadAuthorityChanges,
  loadCompanySignIns,
  loadSignInInvite,
  loadSignInPassword,
  loadSignOffGrant,
  replaceCompanySignIn,
  replaceSignInInvite,
  saveSignInPassword,
  saveSignOffGrant,
} from "../storage/signInRepository";
import {
  assignWorkerOwnership,
  authenticateUserSession,
  getUser,
  getWorkerOwnership,
  issueUserSession,
  listEnterpriseMemberships,
  provisionUser,
  revokeUserSession,
  setEnterpriseMembership,
  type EnterpriseMembership,
} from "./organisationIdentity";
import { revokeOffTerminalLinksForPerson } from "../offterminal/offTerminalLinks";
import { clearPersistedGoAheadRights, loadGoAheadRight, saveGoAheadRight } from "../storage/goAheadRightRepository";
import { runOwnerRecoveryIssueIfNeeded, runOwnerRecoveryRevokeOnOwnerChange } from "./ownerRecoveryHooks";

export type Role = EnterpriseMembership["role"];

export type CompanySignIn = { readonly enterpriseId: string; readonly ownerWorker: string; readonly ownerUserId: string; readonly at: number; readonly signature: string };
export type SignInPassword = { readonly userId: string; readonly salt: string; readonly hash: string; readonly setAt: number };
export type SignInInvite = { readonly userId: string; readonly enterpriseId: string; readonly workerName: string; readonly issuedBy: string; readonly issuedAt: number; readonly expiresAt: number };
export type SignOffGrant = {
  readonly enterpriseId: string;
  readonly workerName: string;
  readonly granted: boolean;
  readonly by: string;
  readonly byUserId?: string;
  readonly at: number;
  readonly note?: string;
  readonly signature: string;
};
/**
 * A person's right to give go-aheads, kept apart from the sign-off right
 * (worker sign-off final, story 2; section 8 question 1). With no record,
 * the right follows the sign-off right, as before this split.
 */
export type GoAheadRight = {
  readonly enterpriseId: string;
  readonly workerName: string;
  /** The person's stable worker ID when the record was made; a mismatch fails closed. */
  readonly workerId?: string;
  readonly granted: boolean;
  readonly by: string;
  readonly byUserId?: string;
  readonly at: number;
  readonly signature: string;
};
export type AuthorityChange = {
  readonly enterpriseId: string;
  readonly what: string;
  readonly person: string;
  readonly by: string;
  readonly byUserId?: string;
  readonly at: number;
  readonly prevSha256: string;
  readonly signature: string;
};

/** Someone signed in, as Arturo knows them. */
export type Account = {
  readonly userId: string;
  readonly workerName: string;
  readonly displayName: string;
  /** Their businesses with sign-in on, where their membership is active, and their role in each. */
  readonly roles: ReadonlyMap<string, Role>;
};

/** Who is acting: a signed-in person, or the trusted host at the terminal (undefined). */
export type Actor = Account | undefined;

export const INVITE_LIFETIME_MS = 3 * 24 * 60 * 60 * 1000;
export const SESSION_LIFETIME_MS = 12 * 60 * 60 * 1000;
export const MIN_PASSWORD = 10;
const MAX_PASSWORD = 200;
const GUESS_WINDOW_MS = 15 * 60 * 1000;
const GUESS_LIMIT = 8;
const ISSUER = "arturo-company";

type Refusal = { readonly refused: string };

/** SIDE EFFECT: Reads the signing secret. */
function sign(purpose: string, payload: Record<string, unknown>): string {
  return crypto.createHmac("sha256", getLocalApprovalSigningSecret()).update(JSON.stringify({ purpose, ...payload })).digest("hex");
}

/** SIDE EFFECT: Reads the signing secret. */
function verify(purpose: string, payload: Record<string, unknown>, signature: string): boolean {
  const expected = Buffer.from(sign(purpose, payload));
  const actual = Buffer.from(String(signature ?? ""));
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

const sha256 = (text: string) => crypto.createHash("sha256").update(text).digest("hex");
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The business's sign-in record, if it is on and its signature verifies. SIDE EFFECT: Reads sign-in state. */
function signInRecord(enterpriseId: string): CompanySignIn | undefined {
  const record = loadCompanySignIns().find((one) => one.enterpriseId === enterpriseId);
  if (!record) return undefined;
  const { signature, ...payload } = record;
  return verify("company-sign-in", payload, signature) ? record : undefined;
}

/** Whether this business has turned sign-in on. SIDE EFFECT: Reads sign-in state. */
export function signInOn(enterpriseId: string | undefined): boolean {
  return Boolean(enterpriseId && signInRecord(enterpriseId));
}

/**
 * Whether the company page needs everyone to sign in: once any business on
 * this installation has turned sign-in on (a record that fails to verify
 * counts too, so an edited record fails closed).
 *
 * SIDE EFFECT: Reads sign-in state.
 */
export function signInRequired(): boolean {
  return loadCompanySignIns().length > 0;
}

/** SIDE EFFECT: Reads the authority log and the signing secret. */
export function logAuthorityChange(change: Omit<AuthorityChange, "prevSha256" | "signature">): void {
  const earlier = loadAuthorityChanges();
  const prevSha256 = earlier.length ? sha256(JSON.stringify(earlier[earlier.length - 1])) : "";
  const payload = { ...change, prevSha256 };
  appendAuthorityChange({ ...payload, signature: sign("authority-change", payload) });
}

/**
 * Checks the log of authority changes: every entry signed, and each naming
 * the one before. Returns the position of the first entry that fails, or -1.
 *
 * SIDE EFFECT: Reads the authority log and the signing secret.
 */
export function verifyAuthorityLog(): number {
  const entries = loadAuthorityChanges();
  for (const [index, entry] of entries.entries()) {
    const { signature, ...payload } = entry;
    const prev = index ? sha256(JSON.stringify(entries[index - 1])) : "";
    if (entry.prevSha256 !== prev || !verify("authority-change", payload, signature)) return index;
  }
  return -1;
}

/** SIDE EFFECT: Reads the authority log. */
export function listAuthorityChanges(enterpriseId: string): AuthorityChange[] {
  return loadAuthorityChanges().filter((entry) => entry.enterpriseId === enterpriseId);
}

/** The person of a business by name or email, as Arturo knows them. SIDE EFFECT: Reads Worker state. */
function personAt(enterpriseId: string, name: string): string | undefined {
  return peopleOf(enterpriseId).find((person) => same(person, name) || same(getWorker(person)?.displayName ?? "", name) || (Boolean(name.trim()) && same(getWorker(person)?.email ?? "", name)));
}

/** Why an email address will not do, or undefined. PURE: No side effects. */
export function emailProblem(email: string): string | undefined {
  const tidy = email.trim();
  if (!tidy) return "Give your email address. You sign in with it.";
  if (tidy.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(tidy)) return "That does not look like an email address.";
  return undefined;
}

/** SIDE EFFECT: Saves one person's email. */
function setEmail(workerName: string, email: string): void {
  const worker = getWorker(workerName);
  if (worker && email.trim()) addWorker({ ...worker, email: email.trim() });
}

/**
 * First day: the owner who has just set the business up chooses their email
 * and password, and sign-in is on from the start, with them signed in. No
 * invite code: they are the one at this computer setting it up.
 *
 * SIDE EFFECT: Turns sign-in on, saves the owner's email and password, and starts a session.
 */
export function startWithOwner(input: { readonly enterpriseId: string; readonly owner: string; readonly email: string; readonly password: string; readonly now?: number }): { readonly token: string; readonly name: string } | Refusal {
  const problem = emailProblem(input.email) ?? passwordProblem(input.password);
  if (problem) return { refused: problem };
  const on = turnOnSignIn({ enterpriseId: input.enterpriseId, owner: input.owner, ...(input.now ? { now: input.now } : {}) });
  if ("refused" in on) return on;
  setEmail(on.owner, input.email);
  return redeemInvite({ code: on.code, password: input.password, ...(input.now ? { now: input.now } : {}) });
}

/**
 * The owner of a business with sign-in on who has never chosen a password,
 * if there is one: they may choose it on this computer without a code.
 *
 * SIDE EFFECT: Reads sign-in state.
 */
export function ownerWithoutPassword(): { readonly enterpriseId: string; readonly owner: string } | undefined {
  for (const record of loadCompanySignIns()) {
    const { signature, ...payload } = record;
    if (!verify("company-sign-in", payload, signature)) continue;
    if (!loadSignInPassword(record.ownerUserId) && membershipOf(record.enterpriseId, record.ownerWorker)?.status === "active") {
      return { enterpriseId: record.enterpriseId, owner: getWorker(record.ownerWorker)?.displayName ?? record.ownerWorker };
    }
  }
  return undefined;
}

/**
 * Lets that owner choose their email and password, on this computer only
 * (the caller checks), and signs them in. Any invite code they had is spent.
 *
 * SIDE EFFECT: Saves the owner's email and password, and starts a session.
 */
export function claimOwnerAccount(input: { readonly email: string; readonly password: string; readonly now?: number }): { readonly token: string; readonly name: string } | Refusal {
  const owner = ownerWithoutPassword();
  if (!owner) return { refused: "The owner already has a password. Sign in, or ask for a new invite code." };
  const problem = emailProblem(input.email) ?? passwordProblem(input.password);
  if (problem) return { refused: problem };
  const invite = issueInvite({ enterpriseId: owner.enterpriseId, person: owner.owner, actor: undefined, ...(input.now ? { now: input.now } : {}) });
  if ("refused" in invite) return invite;
  setEmail(invite.person, input.email);
  return redeemInvite({ code: invite.code, password: input.password, ...(input.now ? { now: input.now } : {}) });
}

/** SIDE EFFECT: Reads the person's binding. */
function userIdOf(enterpriseId: string, workerName: string): string | undefined {
  const ownership = getWorkerOwnership(workerName);
  return ownership?.enterpriseId === enterpriseId ? ownership.userId : undefined;
}

/** A person's membership, if any. SIDE EFFECT: Reads memberships. */
function membershipOf(enterpriseId: string, workerName: string): EnterpriseMembership | undefined {
  const userId = userIdOf(enterpriseId, workerName);
  return userId ? listEnterpriseMemberships(enterpriseId).find((one) => one.userId === userId) : undefined;
}

/**
 * Makes sure a person has a User bound to them, with a membership, keeping
 * any role they already have.
 *
 * SIDE EFFECT: May create a User, a membership and a binding.
 */
function ensureUser(enterpriseId: string, workerName: string, role: Role): string {
  const worker = getWorker(workerName)!;
  const user = provisionUser({ issuer: ISSUER, subject: `${enterpriseId}:${workerName}`, displayName: worker.displayName ?? workerName });
  if (!listEnterpriseMemberships(enterpriseId).some((one) => one.userId === user.id)) {
    setEnterpriseMembership({ enterpriseId, userId: user.id, role, status: "active" });
  }
  assignWorkerOwnership({ workerName, enterpriseId, userId: user.id });
  return user.id;
}

/** SIDE EFFECT: Reads the signing secret and writes one grant. */
function recordGrant(enterpriseId: string, workerName: string, granted: boolean, by: string, byUserId: string | undefined, at: number, note?: string): void {
  const payload = { enterpriseId, workerName, granted, by, ...(byUserId ? { byUserId } : {}), at, ...(note ? { note } : {}) };
  saveSignOffGrant({ ...payload, signature: sign("sign-off-grant", payload) });
}

/**
 * Whether a person may sign off work and give go-aheads for this business:
 * by their mode alone while sign-in is off, and with sign-in on only with a
 * grant from the owner whose signature verifies.
 *
 * SIDE EFFECT: Reads Worker, sign-in and grant state.
 */
/** Whether this person is an active owner of the business. SIDE EFFECT: Reads memberships. */
export function isOwner(enterpriseId: string, workerName: string): boolean {
  const membership = membershipOf(enterpriseId, workerName);
  return membership?.role === "owner" && membership.status === "active";
}

export function maySignOff(enterpriseId: string | undefined, workerName: string): boolean {
  // The bot operator is not a person: never a sign-off, never a go-ahead,
  // even a copy an older run registered as a person (fences work list B6).
  if (isBotOperator(getWorker(workerName) ?? { kind: undefined, name: workerName })) return false;
  if (!isApprovalCapableMode(getWorker(workerName)?.humanMode)) return false;
  // The owner can always sign off, so a hand-back never lands on nobody.
  if (enterpriseId && isOwner(enterpriseId, workerName)) return true;
  if (!enterpriseId || !signInOn(enterpriseId)) return true;
  const grant = loadSignOffGrant(enterpriseId, workerName);
  if (!grant) return false;
  const { signature, ...payload } = grant;
  if (!verify("sign-off-grant", payload, signature) || !grant.granted) return false;
  return membershipOf(enterpriseId, workerName)?.status === "active";
}

/**
 * Whether a person may give go-aheads for this business. Never wider than
 * the sign-off right: only a person who may sign off may give go-aheads,
 * and the owner can take the go-ahead right away on its own. A record that
 * does not verify, or names a different worker ID, fails closed. An AI
 * worker never may (worker sign-off final, story 8).
 *
 * SIDE EFFECT: Reads Worker, sign-in and grant state.
 */
export function mayGiveGoAhead(enterpriseId: string | undefined, workerName: string): boolean {
  const worker = getWorker(workerName);
  if (!worker || worker.kind !== "human") return false;
  if (!maySignOff(enterpriseId, workerName)) return false;
  return !goAheadWithheld(enterpriseId, workerName);
}

/**
 * Whether the owner has taken this person's go-ahead right away on its own,
 * or a stored go-ahead record fails to verify or names another worker (fail
 * closed). The go-ahead commands check this on top of today's checks, so
 * nothing they allowed before is loosened.
 *
 * SIDE EFFECT: Reads Worker and grant state.
 */
export function goAheadWithheld(enterpriseId: string | undefined, workerName: string): boolean {
  if (!enterpriseId) return false;
  const worker = getWorker(workerName);
  if (!worker) return false;
  const record = loadGoAheadRight(enterpriseId, worker.name);
  if (!record) return false;
  const { signature, ...payload } = record;
  if (!verify("go-ahead-right", payload, signature)) return true;
  if (record.workerId !== undefined && record.workerId !== worker.id) return true;
  return !record.granted;
}

/** A new invite code: four groups of five letters and digits that are hard to mix up. PURE apart from randomness. */
function newCode(): string {
  const alphabet = "ABCDEFGHJKMNPQRSTVWXYZ23456789";
  let letters = "";
  for (let i = 0; i < 20; i += 1) {
    letters += alphabet[crypto.randomInt(0, alphabet.length)]!;
  }
  return letters.match(/.{5}/g)!.join("-");
}

const codeKey = (code: string) => sha256(code.replace(/[\s-]/g, "").toUpperCase());

/**
 * Turns sign-in on for a business. Every person who works there gets an
 * account (the owner as owner, everyone else as a member), each person who
 * can sign off now keeps that right under a grant recorded in the owner's
 * name, and the owner gets an invite code to choose their password.
 *
 * From then on the company page needs everyone to sign in.
 *
 * SIDE EFFECT: Writes accounts, memberships, grants, the sign-in record and the authority log.
 */
export function turnOnSignIn(input: { readonly enterpriseId: string; readonly owner: string; readonly now?: number }): { readonly code: string; readonly owner: string; readonly expiresAt: number } | Refusal {
  const enterprise = getEnterprise(input.enterpriseId);
  if (!enterprise) return { refused: "Choose your company first." };
  if (loadCompanySignIns().some((one) => one.enterpriseId === enterprise.id)) return { refused: `${enterprise.name} already has sign-in turned on.` };
  const owner = personAt(enterprise.id, input.owner);
  if (!owner) return { refused: `Say who the owner is: someone who works at ${enterprise.name}.` };
  if (!isApprovalCapableMode(getWorker(owner)?.humanMode)) return { refused: `${owner} cannot sign off work, so they cannot be the owner. Choose someone who can.` };
  if (isBotOperator(getWorker(owner) ?? { kind: undefined, name: owner })) return { refused: `${owner} is not a person, so they cannot be the owner.` };
  // A business with an owner on record keeps that owner: nobody else can be
  // named owner by turning sign-in on (THREAT_MODEL item 4).
  const onRecord = ownersOnRecord(enterprise.id);
  if (onRecord.length > 0 && !onRecord.includes(owner)) {
    const names = onRecord.map((one) => getWorker(one)?.displayName ?? one).join(" and ");
    return { refused: `${owner} is not the owner of ${enterprise.name}: the owner on record is ${names}. ${OWNER_CHANGE_REFUSAL}` };
  }
  const now = input.now ?? Date.now();
  const ownerUserId = ensureUser(enterprise.id, owner, "owner");
  setEnterpriseMembership({ enterpriseId: enterprise.id, userId: ownerUserId, role: "owner", status: "active" });
  for (const person of peopleOf(enterprise.id)) {
    if (person === owner) continue;
    ensureUser(enterprise.id, person, "member");
  }
  const payload = { enterpriseId: enterprise.id, ownerWorker: owner, ownerUserId, at: now };
  if (!insertCompanySignIn({ ...payload, signature: sign("company-sign-in", payload) })) return { refused: `${enterprise.name} already has sign-in turned on.` };
  logAuthorityChange({ enterpriseId: enterprise.id, what: "turned sign-in on, as owner", person: owner, by: owner, byUserId: ownerUserId, at: now });
  for (const person of peopleOf(enterprise.id)) {
    if (!isApprovalCapableMode(getWorker(person)?.humanMode)) continue;
    recordGrant(enterprise.id, person, true, owner, ownerUserId, now, "kept when sign-in was turned on");
    logAuthorityChange({ enterpriseId: enterprise.id, what: "may sign off work (kept when sign-in was turned on)", person, by: owner, byUserId: ownerUserId, at: now });
  }
  const invite = issueInvite({ enterpriseId: enterprise.id, person: owner, actor: undefined, now });
  if ("refused" in invite) return invite;
  return { code: invite.code, owner, expiresAt: invite.expiresAt };
}

/** The sentence an owner-only change made at the terminal is refused with (brief section 5). */
// It used to say "Make this change on the company page, signed in as the
// owner." The page was removed on 24 Nov 2026, so that sent owners nowhere
// (demo 1 Dec 2026, must-fix 3). "No AI" off goes through the terminal's
// owner sign-in now; the rest have no terminal path yet, and say so.
export const OWNER_CHANGE_ON_PAGE = "Only the owner can make this change, and Arturo has no way to make it at the terminal yet. Nothing was changed.";

/** The refusal for resetting the owner's password from outside, or making someone the owner, through the identity tool (THREAT_MODEL item 4). */
export const OWNER_RESET_REFUSAL = "Arturo doesn't reset the owner's password or make anyone the owner that way (THREAT_MODEL item 4). The owner changes their own password with /owner-password. A forgotten password is /owner-change recover, with the recovery code issued when the owner was set up. A new owner needs /owner-change, which the current owner starts. Nothing was changed.";

/** The refusal for any change to who is owner other than a completed /owner-change. */
export const OWNER_CHANGE_REFUSAL = "Only /owner-change can make someone the owner or take it away: the current owner signs in and gives a reason, a notice goes out, and there is a 12-hour wait. Nothing was changed.";

/**
 * Why an actor may not make an owner-only change at this business, or
 * undefined. The one check for every owner-only change, on the page and at
 * the terminal alike.
 *
 * With no actor (the trusted host at the terminal, or the page while sign-in
 * is off) the change is allowed by default, as it always was for managing
 * people. Changes the owner may make only on the company page with sign-in on
 * (named work's locks and "no AI", the law-practice setting, paid
 * escalation) pass terminal "refused", and are then refused with no actor.
 * The refusal stays inside the trusted host: anyone at the computer can read
 * the signing key (THREAT_MODEL.md item 1).
 *
 * PURE: No side effects.
 */
export function refuseUnlessOwner(actor: Actor, enterpriseId: string, doing: string, terminal: "trusted" | "refused" = "trusted"): string | undefined {
  if (!actor) return terminal === "refused" ? OWNER_CHANGE_ON_PAGE : undefined;
  return actor.roles.get(enterpriseId) === "owner" ? undefined : `Only the owner can ${doing}.`;
}

/**
 * An invite code for one person, so they can choose a password. Replaces any
 * code they had. Issued by the owner (or the trusted host at the terminal).
 *
 * SIDE EFFECT: May create the person's account, and writes the invite and the authority log.
 */
export function issueInvite(input: { readonly enterpriseId: string; readonly person: string; readonly actor: Actor; readonly now?: number }): { readonly code: string; readonly person: string; readonly expiresAt: number } | Refusal {
  const enterprise = getEnterprise(input.enterpriseId);
  if (!enterprise || !loadCompanySignIns().some((one) => one.enterpriseId === enterprise.id)) return { refused: "Turn sign-in on for this business first." };
  const refusal = refuseUnlessOwner(input.actor, enterprise.id, "invite people");
  if (refusal) return { refused: refusal };
  const person = personAt(enterprise.id, input.person);
  if (!person) return { refused: `${enterprise.name} has nobody called ${input.person.trim() || "that"}. Add them as a worker first.` };
  const membership = membershipOf(enterprise.id, person);
  if (membership?.status === "suspended") return { refused: `${person}'s access is suspended. Restore it first.` };
  // Owner fence: a code for an owner who already has a password, issued by
  // anyone but that owner signed in, is a password reset (THREAT_MODEL item 4).
  const existingUserId = userIdOf(enterprise.id, person);
  if (membership?.role === "owner" && existingUserId && loadSignInPassword(existingUserId) && !(input.actor && input.actor.userId === existingUserId && input.actor.roles.get(enterprise.id) === "owner")) {
    return { refused: OWNER_RESET_REFUSAL };
  }
  const userId = ensureUser(enterprise.id, person, "member");
  const now = input.now ?? Date.now();
  const code = newCode();
  const by = input.actor?.workerName ?? "the terminal";
  replaceSignInInvite(codeKey(code), { userId, enterpriseId: enterprise.id, workerName: person, issuedBy: by, issuedAt: now, expiresAt: now + INVITE_LIFETIME_MS });
  logAuthorityChange({ enterpriseId: enterprise.id, what: "was given an invite code", person, by, ...(input.actor ? { byUserId: input.actor.userId } : {}), at: now });
  return { code, person, expiresAt: now + INVITE_LIFETIME_MS };
}

/** SIDE EFFECT: Ends every session of one person. */
function endSessions(userId: string): void {
  runtimeDb.prepare("DELETE FROM identity_sessions WHERE user_id = ?").run(userId);
}

/** Why a password will not do, or undefined. PURE: No side effects. */
export function passwordProblem(password: string): string | undefined {
  if (password.length < MIN_PASSWORD) return `Choose a password of at least ${MIN_PASSWORD} characters.`;
  if (password.length > MAX_PASSWORD) return "Choose a shorter password.";
  return undefined;
}

/** SIDE EFFECT: Writes one password. */
function setPassword(userId: string, password: string, now: number): void {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  saveSignInPassword({ userId, salt, hash, setAt: now });
}

/** SIDE EFFECT: Reads one password. */
function passwordMatches(userId: string, password: string): boolean {
  const stored = loadSignInPassword(userId);
  if (!stored) return false;
  const actual = crypto.scryptSync(password, stored.salt, 64);
  const expected = Buffer.from(stored.hash, "hex");
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

/**
 * Uses an invite code: the person chooses a password, every earlier session
 * of theirs ends, and they are signed in. A code works once.
 *
 * SIDE EFFECT: Consumes the invite, writes the password, and starts a session.
 */
export function redeemInvite(input: { readonly code: string; readonly password: string; readonly now?: number }): { readonly token: string; readonly name: string } | Refusal {
  const now = input.now ?? Date.now();
  const key = codeKey(input.code);
  const invite = loadSignInInvite(key);
  if (!invite || invite.expiresAt <= now) return { refused: "That code is not right, or has expired. Ask the owner for a new one." };
  const problem = passwordProblem(input.password);
  if (problem) return { refused: problem };
  if (membershipOf(invite.enterpriseId, invite.workerName)?.status !== "active" || getUser(invite.userId)?.disabled) {
    return { refused: "Your access has been suspended. Ask the owner." };
  }
  if (!consumeSignInInvite(key)) return { refused: "That code has already been used. Ask the owner for a new one." };
  setPassword(invite.userId, input.password, now);
  endSessions(invite.userId);
  logAuthorityChange({ enterpriseId: invite.enterpriseId, what: "chose a password with an invite code", person: invite.workerName, by: invite.workerName, byUserId: invite.userId, at: now });
  return { token: issueUserSession(invite.userId, now, SESSION_LIFETIME_MS), name: getWorker(invite.workerName)?.displayName ?? invite.workerName };
}

const guesses = new Map<string, number[]>();

/** Whether a key has had too many wrong passwords lately. SIDE EFFECT: Prunes the in-memory count. */
function tooManyGuesses(key: string, now: number): boolean {
  const recent = (guesses.get(key) ?? []).filter((at) => at > now - GUESS_WINDOW_MS);
  guesses.set(key, recent);
  return recent.length >= GUESS_LIMIT;
}

/** SIDE EFFECT: Clears the in-memory guess counts (tests). */
export function clearSignInGuesses(): void {
  guesses.clear();
}

/** The people who may sign in, by name: at a business with sign-in on, active, with a password. SIDE EFFECT: Reads identity state. */
function accountFor(userId: string): Account | undefined {
  const user = getUser(userId);
  if (!user || user.disabled) return undefined;
  const row = runtimeDb.prepare("SELECT worker_name AS workerName FROM enterprise_worker_memberships WHERE user_id = ?").get(userId) as { workerName: string } | undefined;
  if (!row) return undefined;
  const ownership = getWorkerOwnership(row.workerName)!;
  const roles = new Map<string, Role>();
  const membership = listEnterpriseMemberships(ownership.enterpriseId).find((one) => one.userId === userId);
  if (membership?.status === "active" && signInOn(ownership.enterpriseId)) roles.set(ownership.enterpriseId, membership.role);
  if (!roles.size) return undefined;
  return { userId, workerName: row.workerName, displayName: getWorker(row.workerName)?.displayName ?? row.workerName, roles };
}

/**
 * Signs a person in by their name and password. Too many wrong passwords
 * from one place, or for one name, wait fifteen minutes.
 *
 * SIDE EFFECT: Starts a session, or counts a wrong guess.
 */
export function signIn(input: { readonly name: string; readonly password: string; readonly from: string; readonly now?: number }): { readonly token: string; readonly name: string } | Refusal {
  const now = input.now ?? Date.now();
  const nameKey = `name:${input.name.trim().toLowerCase()}`;
  const fromKey = `from:${input.from}`;
  if (tooManyGuesses(nameKey, now) || tooManyGuesses(fromKey, now)) return { refused: "Too many wrong passwords. Wait fifteen minutes, or ask the owner for a new invite code." };
  const wrong = (): Refusal => {
    for (const key of [nameKey, fromKey]) guesses.set(key, [...(guesses.get(key) ?? []), now]);
    return { refused: "That name and password do not match." };
  };
  for (const record of loadCompanySignIns()) {
    const person = personAt(record.enterpriseId, input.name);
    const userId = person ? userIdOf(record.enterpriseId, person) : undefined;
    if (!userId) continue;
    if (!passwordMatches(userId, input.password)) return wrong();
    const account = accountFor(userId);
    if (!account) return { refused: "Your access has been suspended. Ask the owner." };
    return { token: issueUserSession(userId, now, SESSION_LIFETIME_MS), name: account.displayName };
  }
  return wrong();
}

/** Who a session belongs to, if it is still good. SIDE EFFECT: Reads identity state. */
export function accountFromSession(token: string | undefined): Account | undefined {
  const user = authenticateUserSession(token);
  return user ? accountFor(user.id) : undefined;
}

/** SIDE EFFECT: Ends one session. */
export function signOut(token: string | undefined): void {
  if (token) revokeUserSession(token);
}

export type PersonView = {
  readonly name: string;
  readonly role: Role | null;
  readonly status: "active" | "suspended" | null;
  readonly canSignOff: boolean;
  /** Kept apart from canSignOff (worker sign-off final, story 2). */
  readonly canGiveGoAheads: boolean;
  readonly hasPassword: boolean;
  readonly invited: boolean;
};

/** Everyone at a business and where they stand. SIDE EFFECT: Reads identity and Worker state. */
export function listPeople(enterpriseId: string): PersonView[] {
  return peopleOf(enterpriseId).map((name) => {
    const membership = membershipOf(enterpriseId, name);
    const userId = userIdOf(enterpriseId, name);
    const invited = userId ? Boolean(runtimeDb.prepare("SELECT 1 FROM sign_in_invites WHERE user_id = ?").get(userId)) : false;
    return {
      name,
      role: membership?.role ?? null,
      status: membership?.status ?? null,
      canSignOff: maySignOff(enterpriseId, name),
      canGiveGoAheads: mayGiveGoAhead(enterpriseId, name),
      hasPassword: userId ? Boolean(loadSignInPassword(userId)) : false,
      invited,
    };
  });
}

/** SIDE EFFECT: Reads memberships. */
function ownerCount(enterpriseId: string): number {
  return listEnterpriseMemberships(enterpriseId).filter((one) => one.role === "owner" && one.status === "active").length;
}

/**
 * The people with an owner membership at this business, suspended or not
 * (a suspended owner is still the owner on record). SIDE EFFECT: Reads memberships and bindings.
 */
export function ownersOnRecord(enterpriseId: string): string[] {
  const ownerUsers = new Set(listEnterpriseMemberships(enterpriseId).filter((one) => one.role === "owner").map((one) => one.userId));
  return peopleOf(enterpriseId).filter((person) => {
    const userId = userIdOf(enterpriseId, person);
    return Boolean(userId && ownerUsers.has(userId));
  });
}

/** Whether this User holds an owner membership at any business. SIDE EFFECT: Reads memberships. */
export function isOwnerUser(userId: string, enterpriseIds: readonly string[]): boolean {
  return enterpriseIds.some((enterpriseId) => listEnterpriseMemberships(enterpriseId).some((one) => one.userId === userId && one.role === "owner"));
}

/** The person of a business by name, display name or email, as Arturo knows them. SIDE EFFECT: Reads Worker state. */
export function findPersonAt(enterpriseId: string, name: string): string | undefined {
  return personAt(enterpriseId, name);
}

/** The owner on a business's verified sign-in record. SIDE EFFECT: Reads sign-in state. */
export function ownerOnSignInRecord(enterpriseId: string): { readonly worker: string; readonly userId: string; readonly name: string } | undefined {
  const record = signInRecord(enterpriseId);
  return record ? { worker: record.ownerWorker, userId: record.ownerUserId, name: getWorker(record.ownerWorker)?.displayName ?? record.ownerWorker } : undefined;
}

/**
 * Makes `to` the owner in place of `from`: the one write path for a change
 * of owner. Only identity/ownerChange.ts calls it, after the current owner's
 * signed request, the notice and the 12-hour wait, and after its record
 * outside the data folder is written. Every check runs before any write.
 *
 * The old owner stays as a member who keeps any sign-off right they had;
 * their sessions end and their off-terminal links stop.
 *
 * SIDE EFFECT: Changes two memberships, re-signs the sign-in record, ends sessions and appends to the authority log.
 */
export function applyOwnerChange(input: { readonly enterpriseId: string; readonly from: string; readonly to: string; readonly reason: string; readonly at: number }): { readonly owner: string } | Refusal {
  const enterprise = getEnterprise(input.enterpriseId);
  if (!enterprise) return { refused: "That business was not found. Nothing was changed." };
  const record = signInRecord(enterprise.id);
  if (!record) return { refused: `${enterprise.name}'s sign-in record does not verify, so Arturo can't tell who the owner is. Nothing was changed.` };
  if (record.ownerWorker !== input.from) return { refused: `${input.from} is no longer the owner of ${enterprise.name}, so this change no longer applies. Nothing was changed.` };
  const to = personAt(enterprise.id, input.to);
  if (!to || to === input.from) return { refused: `Nobody else called ${input.to} works at ${enterprise.name}. Nothing was changed.` };
  if (isBotOperator(getWorker(to) ?? { kind: undefined, name: to }) || !isApprovalCapableMode(getWorker(to)?.humanMode)) return { refused: `${to} cannot sign off work, so they cannot be the owner. Nothing was changed.` };
  const toMembership = membershipOf(enterprise.id, to);
  if (toMembership?.status === "suspended") return { refused: `${to}'s access is suspended. Nothing was changed.` };
  const fromMembership = membershipOf(enterprise.id, input.from);
  if (!fromMembership) return { refused: `${input.from} has no account at ${enterprise.name}. Nothing was changed.` };
  const toUserId = ensureUser(enterprise.id, to, "member");
  setEnterpriseMembership({ enterpriseId: enterprise.id, userId: toUserId, role: "owner", status: "active" });
  setEnterpriseMembership({ ...fromMembership, role: "member" });
  const payload = { enterpriseId: enterprise.id, ownerWorker: to, ownerUserId: toUserId, at: input.at };
  replaceCompanySignIn({ ...payload, signature: sign("company-sign-in", payload) });
  endSessions(fromMembership.userId);
  revokeOffTerminalLinksForPerson(enterprise.id, input.from, input.at);
  logAuthorityChange({ enterpriseId: enterprise.id, what: `is now the owner, in place of ${input.from} (change of owner; reason: ${input.reason})`, person: to, by: input.from, byUserId: fromMembership.userId, at: input.at });
  logAuthorityChange({ enterpriseId: enterprise.id, what: "is no longer the owner (change of owner)", person: input.from, by: input.from, byUserId: fromMembership.userId, at: input.at });
  const revoked = runOwnerRecoveryRevokeOnOwnerChange(enterprise.id, input.from, input.at);
  if (revoked) return revoked;
  return { owner: getWorker(to)?.displayName ?? to };
}

/**
 * Records who the owner is, without turning sign-in on. Setup calls this so
 * the owner is named outright, never guessed from the first signer.
 * An owner already on record cannot be replaced here: that is /owner-change.
 *
 * SIDE EFFECT: May create a User and an owner membership.
 */
export function designateOwner(input: { readonly enterpriseId: string; readonly owner: string }): { readonly owner: string } | Refusal {
  const enterprise = getEnterprise(input.enterpriseId);
  if (!enterprise) return { refused: "Choose your business first." };
  const owner = personAt(enterprise.id, input.owner);
  if (!owner) return { refused: `Nobody called ${input.owner.trim() || "that"} works at ${enterprise.name}. Add them first.` };
  if (isBotOperator(getWorker(owner) ?? { kind: undefined, name: owner }) || !isApprovalCapableMode(getWorker(owner)?.humanMode)) {
    return { refused: `${owner} cannot sign off work, so they cannot be the owner.` };
  }
  const onRecord = ownersOnRecord(enterprise.id);
  if (onRecord.length > 0 && !onRecord.includes(owner)) {
    const names = onRecord.map((one) => getWorker(one)?.displayName ?? one).join(" and ");
    return { refused: `${owner} is not the owner of ${enterprise.name}: the owner on record is ${names}. ${OWNER_CHANGE_REFUSAL}` };
  }
  const userId = ensureUser(enterprise.id, owner, "owner");
  setEnterpriseMembership({ enterpriseId: enterprise.id, userId, role: "owner", status: "active" });
  return { owner };
}

/**
 * Sets the new owner's password at the end of a change of owner. Only
 * completeOwnerChange calls this, after applyOwnerChange, once the password
 * has already been checked. Replaces any password they already had.
 *
 * SIDE EFFECT: Writes the password, ends their sessions, appends to the authority log.
 */
export function setPasswordAtOwnerHandover(input: { readonly enterpriseId: string; readonly person: string; readonly password: string; readonly now?: number; readonly what?: string }): { readonly name: string } | Refusal {
  const problem = passwordProblem(input.password);
  if (problem) return { refused: `${problem} Nothing was changed.` };
  const person = personAt(input.enterpriseId, input.person);
  if (!person) return { refused: `Nobody called ${input.person} works there. Nothing was changed.` };
  const userId = userIdOf(input.enterpriseId, person) ?? ensureUser(input.enterpriseId, person, "owner");
  const now = input.now ?? Date.now();
  setPassword(userId, input.password, now);
  endSessions(userId);
  logAuthorityChange({ enterpriseId: input.enterpriseId, what: input.what ?? "chose a password at the change of owner", person, by: person, byUserId: userId, at: now });
  return { name: getWorker(person)?.displayName ?? person };
}

/**
 * Changes a person's role. Only the owner may, and a business always keeps
 * an owner.
 *
 * SIDE EFFECT: May change one membership and append to the authority log.
 */
export function setRole(input: { readonly enterpriseId: string; readonly person: string; readonly role: string; readonly actor: Actor; readonly now?: number }): { readonly message: string } | Refusal {
  const refusal = refuseUnlessOwner(input.actor, input.enterpriseId, "change what people may do");
  if (refusal) return { refused: refusal };
  if (!["owner", "admin", "member", "reviewer"].includes(input.role)) return { refused: "Choose one of the roles." };
  const person = personAt(input.enterpriseId, input.person);
  const membership = person ? membershipOf(input.enterpriseId, person) : undefined;
  if (!person || !membership) return { refused: "Invite them first." };
  // Owner fence: only a completed /owner-change makes or unmakes an owner.
  if (input.role === "owner" || membership.role === "owner") return { refused: OWNER_CHANGE_REFUSAL };
  setEnterpriseMembership({ ...membership, role: input.role as Role });
  revokeOffTerminalLinksForPerson(input.enterpriseId, person, input.now ?? Date.now());
  logAuthorityChange({ enterpriseId: input.enterpriseId, what: `role is now ${input.role}`, person, by: input.actor?.workerName ?? "the terminal", ...(input.actor ? { byUserId: input.actor.userId } : {}), at: input.now ?? Date.now() });
  return { message: `${person} is now ${ROLE_WORDS[input.role as Role]}.` };
}

export const ROLE_WORDS: Readonly<Record<Role, string>> = {
  owner: "an owner",
  admin: "able to manage the business",
  member: "able to do the work",
  reviewer: "able to read only",
};

/**
 * Suspends a person's access, or restores it. Their sessions end and their
 * past records stay under their name. Only the owner may, never on
 * themselves.
 *
 * SIDE EFFECT: May change one membership, end sessions and append to the authority log.
 */
export function setSuspended(input: { readonly enterpriseId: string; readonly person: string; readonly suspended: boolean; readonly actor: Actor; readonly now?: number }): { readonly message: string } | Refusal {
  const refusal = refuseUnlessOwner(input.actor, input.enterpriseId, "suspend or restore access");
  if (refusal) return { refused: refusal };
  const person = personAt(input.enterpriseId, input.person);
  const membership = person ? membershipOf(input.enterpriseId, person) : undefined;
  if (!person || !membership) return { refused: "Invite them first." };
  if (input.actor && same(input.actor.workerName, person)) return { refused: "You cannot suspend yourself." };
  if (membership.role === "owner" && input.suspended && ownerCount(input.enterpriseId) <= 1) return { refused: "A business needs an owner." };
  setEnterpriseMembership({ ...membership, status: input.suspended ? "suspended" : "active" });
  if (input.suspended) {
    endSessions(membership.userId);
    revokeOffTerminalLinksForPerson(input.enterpriseId, person, input.now ?? Date.now());
  }
  logAuthorityChange({ enterpriseId: input.enterpriseId, what: input.suspended ? "access suspended" : "access restored", person, by: input.actor?.workerName ?? "the terminal", ...(input.actor ? { byUserId: input.actor.userId } : {}), at: input.now ?? Date.now() });
  return { message: input.suspended ? `${person} can no longer sign in. What they did stays on file under their name.` : `${person} can sign in again.` };
}

/**
 * Gives a person the right to sign off work and give go-aheads, or takes it
 * away. Only the owner may; the change is signed with the owner's account.
 *
 * SIDE EFFECT: Changes the person's mode, writes a signed grant and appends to the authority log.
 */
export function setSignOffRight(input: { readonly enterpriseId: string; readonly person: string; readonly canSignOff: boolean; readonly actor: Actor; readonly now?: number }): { readonly message: string } | Refusal {
  const refusal = refuseUnlessOwner(input.actor, input.enterpriseId, "decide who signs off work");
  if (refusal) return { refused: refusal };
  const person = personAt(input.enterpriseId, input.person);
  if (!person) return { refused: "Choose someone who works here." };
  if (!input.canSignOff && input.actor && same(input.actor.workerName, person)) return { refused: "You cannot take away your own right to sign off." };
  const now = input.now ?? Date.now();
  setHumanWorkerSignOff(person, input.canSignOff);
  const by = input.actor?.workerName ?? "the terminal";
  recordGrant(input.enterpriseId, person, input.canSignOff, by, input.actor?.userId, now);
  if (input.canSignOff) {
    // Tama overlap / Tama fix: granting the right creates the account in the
    // same signed step, so the signer appears in the staff list with a
    // membership and maySignOff can see the grant once sign-in is on.
    // Never guess the owner from the first person given a sign-off right
    // (demo 2 Dec 2026). The owner is named in setup or by /owner-change.
    const existing = membershipOf(input.enterpriseId, person);
    const role = existing?.role === "owner" ? "owner" : "member";
    ensureUser(input.enterpriseId, person, role);
  } else {
    revokeOffTerminalLinksForPerson(input.enterpriseId, person, now);
    const waiting = waitingDraftsForPerson(input.enterpriseId, person);
    endDraftsForInvolving(input.enterpriseId, person, by, now);
    openHandBacksForLostRight({
      enterpriseId: input.enterpriseId,
      person,
      changedBy: by,
      ...(input.actor ? { changedByUserId: input.actor.userId } : {}),
      at: now,
    });
    logAuthorityChange({ enterpriseId: input.enterpriseId, what: "may no longer sign off work", person, by, ...(input.actor ? { byUserId: input.actor.userId } : {}), at: now });
    recordStaffChangeEvent({ what: `took the sign-off right from ${person}`, by });
    const message = `${person} can no longer sign off work or give go-aheads.` + (
      waiting.length > 0 ? `\n\n${formatRoleChangeHandBackConfirm(waiting.length)}` : ""
    );
    return { message };
  }
  logAuthorityChange({ enterpriseId: input.enterpriseId, what: "may sign off work", person, by, ...(input.actor ? { byUserId: input.actor.userId } : {}), at: now });
  const goAheads = mayGiveGoAhead(input.enterpriseId, person);
  recordStaffChangeEvent({ what: goAheads ? `gave ${person} the right to sign off work and give go-aheads` : `gave ${person} the right to sign off work`, by });
  return { message: goAheads ? `${person} can now sign off work and give go-aheads.` : `${person} can now sign off work. They still can't give go-aheads.` };
}

/**
 * Gives a person the right to give go-aheads, or takes it away, without
 * changing their right to sign off (worker sign-off final, story 2; section
 * 8 question 1). Only the owner may, and never on themselves. Only a person
 * who may sign off can be given it; an AI worker never can. Taking it away
 * is immediate. Signed with the owner's account and the person's worker ID.
 *
 * SIDE EFFECT: Writes one signed record and appends to the authority log.
 */
export function setGoAheadRight(input: { readonly enterpriseId: string; readonly person: string; readonly canGiveGoAheads: boolean; readonly actor: Actor; readonly now?: number }): { readonly message: string } | Refusal {
  const refusal = refuseUnlessOwner(input.actor, input.enterpriseId, "decide who gives go-aheads");
  if (refusal) return { refused: refusal };
  if (getWorker(input.person)?.kind === "ai") return { refused: `${input.person} is an AI worker. Only a person can give go-aheads. Nothing was changed.` };
  const person = personAt(input.enterpriseId, input.person);
  const worker = person ? getWorker(person) : undefined;
  if (!person || !worker) return { refused: "Choose someone who works here." };
  if (!input.canGiveGoAheads && input.actor && same(input.actor.workerName, person)) return { refused: "You cannot take away your own right to give go-aheads." };
  if (input.canGiveGoAheads && !maySignOff(input.enterpriseId, person)) {
    return { refused: `${person} can't sign off work, so they can't give go-aheads either. Give them the right to sign off first. Nothing was changed.` };
  }
  const now = input.now ?? Date.now();
  const by = input.actor?.workerName ?? "the terminal";
  const payload = {
    enterpriseId: input.enterpriseId,
    workerName: person,
    ...(worker.id ? { workerId: worker.id } : {}),
    granted: input.canGiveGoAheads,
    by,
    ...(input.actor ? { byUserId: input.actor.userId } : {}),
    at: now,
  };
  saveGoAheadRight({ ...payload, signature: sign("go-ahead-right", payload) });
  logAuthorityChange({ enterpriseId: input.enterpriseId, what: input.canGiveGoAheads ? "may give go-aheads" : "may no longer give go-aheads", person, by, ...(input.actor ? { byUserId: input.actor.userId } : {}), at: now });
  recordStaffChangeEvent({ what: input.canGiveGoAheads ? `gave ${person} the right to give go-aheads` : `took the go-ahead right from ${person}`, by });
  return {
    message: input.canGiveGoAheads
      ? `${person} can give go-aheads.`
      : `${person} can still sign off work, but can no longer give go-aheads.`,
  };
}

/** SIDE EFFECT: Deletes every sign-in record and guess count (tests and /reset). */
export function clearSignIn(): void {
  clearPersistedSignIn();
  clearPersistedGoAheadRights();
  guesses.clear();
}

/**
 * Where a business's owner stands for signing in at the terminal (demo
 * 1 Dec 2026, must-fix 3). The company page was removed on 24 Nov, so the
 * terminal's /owner-password is now the only way an owner gets a password.
 *
 *   - off: sign-in is off, so there is no owner account yet;
 *   - no-password: sign-in is on and the owner has never chosen a password;
 *   - has-password: the owner has a password;
 *   - unreadable: a sign-in record exists but does not verify (fail closed).
 *
 * SIDE EFFECT: Reads sign-in state.
 */
export type OwnerPasswordStatus =
  | { readonly state: "off" }
  | { readonly state: "unreadable" }
  | { readonly state: "no-password" | "has-password"; readonly owner: string; readonly ownerWorker: string };

export function ownerPasswordStatus(enterpriseId: string): OwnerPasswordStatus {
  const stored = loadCompanySignIns().find((one) => one.enterpriseId === enterpriseId);
  if (!stored) return { state: "off" };
  const record = signInRecord(enterpriseId);
  if (!record) return { state: "unreadable" };
  const owner = getWorker(record.ownerWorker)?.displayName ?? record.ownerWorker;
  return {
    state: loadSignInPassword(record.ownerUserId) ? "has-password" : "no-password",
    owner,
    ownerWorker: record.ownerWorker,
  };
}

/**
 * Sets the owner's password at the terminal. Every check runs before
 * anything is written:
 *
 *   - sign-in off: the person named as owner must work at the business and be
 *     able to sign off; sign-in is turned on with them as owner (people who
 *     can sign off keep that right under a grant in the owner's name) and the
 *     password is set;
 *   - sign-in on, no password yet: the password is set for the recorded owner,
 *     on this computer, as claimOwnerAccount always allowed;
 *   - a password already set: only with the current one. A forgotten owner
 *     password is /owner-change recover (THREAT_MODEL item 36), not the
 *     identity tool, which still refuses an invite for an owner who has a
 *     password (owner fence, THREAT_MODEL item 4).
 *
 * The first time the password is set, a recovery code is issued and
 * returned to be shown once. The session the password change starts is
 * ended at once.
 *
 * SIDE EFFECT: May turn sign-in on, write a password, issue a recovery code and the authority log.
 */
export function setOwnerPasswordAtTerminal(input: {
  readonly enterpriseId: string;
  readonly password: string;
  readonly owner?: string;
  readonly currentPassword?: string;
  readonly now?: number;
}): { readonly owner: string; readonly turnedOn: boolean; readonly recoveryCode?: string } | Refusal {
  const enterprise = getEnterprise(input.enterpriseId);
  if (!enterprise) return { refused: "Choose your business first. Nothing was changed." };
  const problem = passwordProblem(input.password);
  if (problem) return { refused: `${problem} Nothing was changed.` };
  const now = input.now ?? Date.now();
  const status = ownerPasswordStatus(enterprise.id);
  class TerminalPasswordRollback extends Error {
    constructor(readonly refusal: Refusal) {
      super(refusal.refused);
    }
  }
  const finish = (outcome: { readonly token: string; readonly name: string } | Refusal, turnedOn: boolean) => {
    if ("refused" in outcome) throw new TerminalPasswordRollback({ refused: `${outcome.refused} Nothing was changed.` });
    signOut(outcome.token);
    if (!turnedOn && status.state !== "no-password") return { owner: outcome.name, turnedOn };
    // Issue inside the same transaction so an outside-folder refusal rolls back
    // sign-in, password, memberships, and grants cleanly.
    const issued = runOwnerRecoveryIssueIfNeeded({ enterpriseId: enterprise.id, now });
    if (issued && "refused" in issued) throw new TerminalPasswordRollback(issued);
    return { owner: outcome.name, turnedOn, ...(issued && "code" in issued ? { recoveryCode: issued.code } : {}) };
  };
  if (status.state === "unreadable") {
    return { refused: `${enterprise.name}'s sign-in record does not verify, so Arturo can't tell who the owner is. Nothing was changed.` };
  }
  if (status.state === "off") {
    const named = (input.owner ?? "").trim();
    if (!named) return { refused: `Say who owns ${enterprise.name}. Nothing was changed.` };
    const person = personAt(enterprise.id, named);
    if (!person) return { refused: `Nobody called ${named} works at ${enterprise.name}. Add yourself as a person who can sign off first (/add-human-worker). Nothing was changed.` };
    if (!isApprovalCapableMode(getWorker(person)?.humanMode)) return { refused: `${person} cannot sign off work, so they cannot be the owner. Nothing was changed.` };
    try {
      return runtimeDb.transaction(() => {
        const on = turnOnSignIn({ enterpriseId: enterprise.id, owner: person, now });
        if ("refused" in on) throw new TerminalPasswordRollback({ refused: `${on.refused} Nothing was changed.` });
        return finish(redeemInvite({ code: on.code, password: input.password, now }), true);
      })();
    } catch (error) {
      if (error instanceof TerminalPasswordRollback) return error.refusal;
      throw error;
    }
  }
  if (status.state === "no-password") {
    try {
      return runtimeDb.transaction(() => {
        const invite = issueInvite({ enterpriseId: enterprise.id, person: status.ownerWorker, actor: undefined, now });
        if ("refused" in invite) throw new TerminalPasswordRollback({ refused: `${invite.refused} Nothing was changed.` });
        return finish(redeemInvite({ code: invite.code, password: input.password, now }), false);
      })();
    } catch (error) {
      if (error instanceof TerminalPasswordRollback) return error.refusal;
      throw error;
    }
  }
  const current = input.currentPassword ?? "";
  if (!current) return { refused: "Type your current password first. Nothing was changed." };
  const signedIn = signIn({ name: status.ownerWorker, password: current, from: "terminal", now });
  if ("refused" in signedIn) return { refused: `${signedIn.refused} Nothing was changed.` };
  const actor = accountFromSession(signedIn.token);
  signOut(signedIn.token);
  if (!actor || actor.roles.get(enterprise.id) !== "owner") return { refused: `Only the owner of ${enterprise.name} can change the owner's password. Nothing was changed.` };
  try {
    return runtimeDb.transaction(() => {
      const invite = issueInvite({ enterpriseId: enterprise.id, person: status.ownerWorker, actor, now });
      if ("refused" in invite) throw new TerminalPasswordRollback({ refused: `${invite.refused} Nothing was changed.` });
      return finish(redeemInvite({ code: invite.code, password: input.password, now }), false);
    })();
  } catch (error) {
    if (error instanceof TerminalPasswordRollback) return error.refusal;
    throw error;
  }
}

/**
 * Uses an invite code at the terminal to choose a password: the code from
 * `npm run identity -- signin-on` or `invite` (the company page that used to
 * take it was removed). The session it starts is ended at once.
 *
 * SIDE EFFECT: Consumes the invite and writes the password.
 */
export function setPasswordWithInviteCode(input: { readonly code: string; readonly password: string; readonly now?: number }): { readonly name: string } | Refusal {
  const problem = passwordProblem(input.password);
  if (problem) return { refused: `${problem} Nothing was changed.` };
  const outcome = redeemInvite({ code: input.code, password: input.password, ...(input.now !== undefined ? { now: input.now } : {}) });
  if ("refused" in outcome) return { refused: `${outcome.refused} Nothing was changed.` };
  signOut(outcome.token);
  return { name: outcome.name };
}

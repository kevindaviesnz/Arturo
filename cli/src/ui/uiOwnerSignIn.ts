/**
 * Signing in as the owner at the terminal, for the owner-only steps that
 * need a signed-in person rather than the trusted host: /reset, and the
 * "keep signed records" setting (reset brief final, stories 2 and 5).
 *
 * Two questions: the owner's name, then their password, as set with
 * /owner-password (the company page that used to set it was removed on
 * 24 Nov 2026). The password line is a secret: the terminal does not echo
 * it and does not keep it in the command history (isOwnerSignInSecret,
 * lineInterface.ts). The session lasts only for the check, and is ended at once.
 *
 * Single-use like every other question: any command ends it, and it expires
 * after RESET_CONFIRMATION_MINUTES.
 *
 * SIDE EFFECT: Starts and ends a session; may count a wrong guess.
 */

import {
  accountFromSession,
  listPeople,
  ownerPasswordStatus,
  setOwnerPasswordAtTerminal,
  setPasswordWithInviteCode,
  signIn,
  signOut,
  type Account,
} from "../identity/companySignIn";
import { isSetupOwnerPasswordSecret } from "../setup/setupFlow";
import { RESET_CONFIRMATION_MINUTES } from "../runtime/chainLimits";
import type { WorkStreamEntry } from "./uiState";

type Continuation = (account: Account | undefined) => readonly WorkStreamEntry[] | Promise<readonly WorkStreamEntry[]>;

type Pending = {
  readonly stage: "name" | "password";
  readonly name?: string;
  readonly purpose: string;
  readonly askedAt: number;
  readonly then: Continuation;
};

let pending: Pending | undefined;
let decisionPassword: { readonly name: string; readonly askedAt: number; readonly then: (password: string) => readonly import("./uiState").WorkStreamEntry[] | Promise<readonly import("./uiState").WorkStreamEntry[]> } | undefined;
let handoverPassword: { readonly stage: "password" | "again"; readonly first?: string; readonly askedAt: number; readonly then: (password: string) => readonly import("./uiState").WorkStreamEntry[] | Promise<readonly import("./uiState").WorkStreamEntry[]> } | undefined;

const entry = (label: string, body: string): WorkStreamEntry => ({ actor: "Arturo", label, body });

/** SIDE EFFECT: Ends any open owner sign-in, and any open /owner-password. */
export function clearOwnerSignIn(): void {
  pending = undefined;
  passwordPending = undefined;
  decisionPassword = undefined;
  handoverPassword = undefined;
}

/** SIDE EFFECT: Reads the clock. */
export function isOwnerSignInOpen(now = Date.now()): boolean {
  return (pending !== undefined && now - pending.askedAt < RESET_CONFIRMATION_MINUTES * 60_000) || isOwnerPasswordOpen(now);
}

/**
 * Whether the next line is a password (or an invite code), so the terminal
 * must hide it and not keep it. Covers /owner-password too.
 */
export function isOwnerSignInSecret(): boolean {
  return pending?.stage === "password" || (passwordPending !== undefined && passwordPending.stage !== "owner") || isSetupOwnerPasswordSecret() || isDecisionPasswordSecret() || isHandoverPasswordSecret();
}

export function isDecisionPasswordSecret(): boolean {
  return decisionPassword !== undefined;
}
export function isHandoverPasswordSecret(): boolean {
  return handoverPassword !== undefined;
}

export function clearDecisionAndHandoverPasswords(): void {
  decisionPassword = undefined;
  handoverPassword = undefined;
}

/** Asks for the password of a named person, then continues. */
export function startDecisionPassword(name: string, then: (password: string) => readonly import("./uiState").WorkStreamEntry[] | Promise<readonly import("./uiState").WorkStreamEntry[]>, now = Date.now()): readonly import("./uiState").WorkStreamEntry[] {
  decisionPassword = { name, askedAt: now, then };
  return [entry("Sign in", `To record this as ${name}, type ${name}'s password (it will not show as you type):
(q to quit)`)];
}

/** If the first attempt needed a password, ask for it and retry. Otherwise return the first result as entries. */
export function promptIfPasswordRequired<T extends { readonly code?: string }>(
  name: string | undefined,
  first: T,
  retry: (password: string) => T,
  toEntries: (outcome: T) => readonly WorkStreamEntry[],
): readonly WorkStreamEntry[] {
  if (first.code === "password_required" && name?.trim()) {
    return startDecisionPassword(name.trim(), (password) => toEntries(retry(password)));
  }
  return toEntries(first);
}

/** Asks the new owner to type a password twice at the end of a change of owner. */
export function startHandoverPassword(then: (password: string) => readonly import("./uiState").WorkStreamEntry[] | Promise<readonly import("./uiState").WorkStreamEntry[]>, now = Date.now()): readonly import("./uiState").WorkStreamEntry[] {
  handoverPassword = { stage: "password", askedAt: now, then };
  return [entry("New owner's password", "Type a password for the new owner, at least 10 characters (it will not show as you type):\n(q to quit)")];
}

export async function answerDecisionOrHandoverPassword(reply: string, now = Date.now()): Promise<readonly import("./uiState").WorkStreamEntry[] | undefined> {
  const { passwordProblem } = await import("../identity/companySignIn");
  if (decisionPassword) {
    const open = decisionPassword;
    if (now - open.askedAt >= RESET_CONFIRMATION_MINUTES * 60_000) { decisionPassword = undefined; return [entry("Expired", "The sign-in timed out. Nothing was recorded.")]; }
    const trimmed = reply.trim();
    if (/^q$/i.test(trimmed)) { decisionPassword = undefined; return [entry("Okay", "Nothing was recorded.")]; }
    decisionPassword = undefined;
    return open.then(trimmed);
  }
  if (handoverPassword) {
    const open = handoverPassword;
    if (now - open.askedAt >= RESET_CONFIRMATION_MINUTES * 60_000) { handoverPassword = undefined; return [entry("Expired", "The password step timed out. Nothing was changed.")]; }
    const trimmed = reply;
    if (/^q$/i.test(trimmed.trim())) { handoverPassword = undefined; return [entry("Okay", "Nothing was changed.")]; }
    if (open.stage === "password") {
      const problem = passwordProblem(trimmed);
      if (problem) return [entry("The owner's password", `${problem} Type a password of at least 10 characters.`)];
      handoverPassword = { ...open, stage: "again", first: trimmed, askedAt: now };
      return [entry("The owner's password", "Type the same password again to confirm.")];
    }
    if (trimmed !== open.first) {
      handoverPassword = { stage: "password", askedAt: now, then: open.then };
      return [entry("The owner's password", "Those passwords did not match. Type a password for the new owner.")];
    }
    handoverPassword = undefined;
    return open.then(trimmed);
  }
  return undefined;
}

/**
 * Asks for the owner's name. `then` gets the signed-in account, or
 * undefined if signing in failed; it decides what the account may do.
 *
 * SIDE EFFECT: Opens the question.
 */
export function startOwnerSignIn(purpose: string, then: Continuation, now = Date.now()): readonly WorkStreamEntry[] {
  pending = { stage: "name", purpose, askedAt: now, then };
  return [entry("Sign in as the owner", `To ${purpose}, sign in as the owner, with the name and password set with /owner-password.\n\nYour name:\n(q to quit)`)];
}

/**
 * Applies a reply to an open sign-in, or returns undefined when none is open.
 *
 * SIDE EFFECT: May start and end a session.
 */
export async function answerOwnerSignIn(reply: string, now = Date.now()): Promise<readonly WorkStreamEntry[] | undefined> {
  if (passwordPending) return answerOwnerPassword(reply, now);
  if (!pending) return undefined;
  const open = pending;
  if (!isOwnerSignInOpen(now)) {
    pending = undefined;
    return [entry("Sign-in expired", `The question expired after ${RESET_CONFIRMATION_MINUTES} minutes. Nothing was changed.`)];
  }
  const text = reply.trim();
  if (open.stage === "name") {
    if (!text || ["q", "quit", "cancel"].includes(text.toLowerCase())) {
      pending = undefined;
      return [entry("Stopped", "Nothing was changed.")];
    }
    pending = { ...open, stage: "password", name: text, askedAt: now };
    return [entry("Password", "Your password (it won't show as you type):")];
  }
  pending = undefined;
  const signedIn = signIn({ name: open.name ?? "", password: reply, from: "terminal", now });
  if ("refused" in signedIn) {
    const refusedEntries = await open.then(undefined);
    return [...refusedEntries, entry("No owner password yet?", "The owner sets one at this terminal with /owner-password.")];
  }
  try {
    return await open.then(accountFromSession(signedIn.token));
  } finally {
    signOut(signedIn.token);
  }
}


/**
 * /owner-password: the owner chooses or changes their password at the
 * terminal (demo 1 Dec 2026, must-fix 3). Every password line is hidden and
 * kept out of the command history, through the same isOwnerSignInSecret the
 * sign-in uses. Single-use like every other question: any command ends it,
 * and it expires after RESET_CONFIRMATION_MINUTES. Nothing is written until
 * the password has been typed twice and matches.
 */
type PasswordStage = "owner" | "current" | "code" | "new" | "repeat";

type PasswordPending = {
  readonly stage: PasswordStage;
  readonly enterpriseId?: string;
  readonly business?: string;
  readonly owner?: string;
  readonly current?: string;
  readonly code?: string;
  readonly password?: string;
  readonly askedAt: number;
};

let passwordPending: PasswordPending | undefined;

const PASSWORD_LABEL = "Owner password";
const QUIT_WORDS = ["q", "quit", "cancel"];
const CHOOSE_LINE = "Choose a password of at least 10 characters (it won't show as you type):";

/** SIDE EFFECT: Reads the clock. */
export function isOwnerPasswordOpen(now = Date.now()): boolean {
  return passwordPending !== undefined && now - passwordPending.askedAt < RESET_CONFIRMATION_MINUTES * 60_000;
}

/**
 * Starts /owner-password for one business, or with `code` for an invite code.
 * Says plainly what happens before anything is asked.
 *
 * SIDE EFFECT: Opens the question; reads sign-in state.
 */
export function startOwnerPassword(input: { readonly enterpriseId?: string; readonly business?: string; readonly code?: boolean }, now = Date.now()): readonly WorkStreamEntry[] {
  pending = undefined;
  if (input.code) {
    passwordPending = { stage: "code", askedAt: now };
    return [entry(PASSWORD_LABEL, "Type the invite code that `npm run identity` printed (it won't show as you type):\n(q to quit)")];
  }
  if (!input.enterpriseId) {
    passwordPending = undefined;
    return [entry("Refused", 'Say which business: /owner-password --enterprise "<business>". Nothing was changed.')];
  }
  const business = input.business ?? input.enterpriseId;
  const status = ownerPasswordStatus(input.enterpriseId);
  if (status.state === "unreadable") {
    passwordPending = undefined;
    return [entry("Refused", `${business}'s sign-in record does not verify, so Arturo can't tell who the owner is. Nothing was changed.`)];
  }
  const base = { enterpriseId: input.enterpriseId, business, askedAt: now };
  if (status.state === "off") {
    const signers = listPeople(input.enterpriseId).filter((person) => person.canSignOff && person.status !== "suspended").map((person) => person.name);
    passwordPending = { ...base, stage: "owner" };
    return [entry(PASSWORD_LABEL, [
      `${business} has no owner password yet. Setting one turns sign-in on for ${business}:`,
      "- the owner then signs in here with their name and this password for owner-only steps, such as /reset and /sign-off-rule allow-ai;",
      "- everyone who can sign off now keeps that right, recorded in the owner's name.",
      "",
      `Who owns ${business}? Type their name as Arturo knows them.${signers.length ? ` People who can sign off: ${signers.join(", ")}.` : ""}`,
      "(q to quit)",
    ].join("\n"))];
  }
  if (status.state === "no-password") {
    passwordPending = { ...base, stage: "new", owner: status.owner };
    return [entry(PASSWORD_LABEL, `${status.owner} is the owner of ${business} and has no password yet.\n${CHOOSE_LINE}\n(q to quit)`)];
  }
  passwordPending = { ...base, stage: "current", owner: status.owner };
  return [entry(PASSWORD_LABEL, [
    `To change ${status.owner}'s password, type the current one first (it won't show as you type):`,
    "Forgotten it? Type q. Arturo can't reset the owner's password (THREAT_MODEL item 4).",
  ].join("\n"))];
}

/**
 * Applies a reply to an open /owner-password.
 *
 * SIDE EFFECT: May turn sign-in on and write a password.
 */
export function answerOwnerPassword(reply: string, now = Date.now()): readonly WorkStreamEntry[] | undefined {
  const open = passwordPending;
  if (!open) return undefined;
  if (!isOwnerPasswordOpen(now)) {
    passwordPending = undefined;
    return [entry("Question expired", `The question expired after ${RESET_CONFIRMATION_MINUTES} minutes. Nothing was changed.`)];
  }
  const text = reply.trim();
  if (QUIT_WORDS.includes(text.toLowerCase())) {
    passwordPending = undefined;
    return [entry("Stopped", "Nothing was changed.")];
  }
  if (!text && open.stage === "owner") {
    // Enter alone picks nobody (no default).
    return [entry(PASSWORD_LABEL, `Who owns ${open.business ?? "the business"}? Type their name as Arturo knows them.\n(q to quit)`)];
  }
  if (open.stage === "owner") {
    passwordPending = { ...open, stage: "new", owner: text, askedAt: now };
    return [entry(PASSWORD_LABEL, CHOOSE_LINE)];
  }
  if (open.stage === "current") {
    passwordPending = { ...open, stage: "new", current: reply, askedAt: now };
    return [entry(PASSWORD_LABEL, `Your new password. ${CHOOSE_LINE}`)];
  }
  if (open.stage === "code") {
    passwordPending = { ...open, stage: "new", code: reply.trim(), askedAt: now };
    return [entry(PASSWORD_LABEL, CHOOSE_LINE)];
  }
  if (open.stage === "new") {
    passwordPending = { ...open, stage: "repeat", password: reply, askedAt: now };
    return [entry(PASSWORD_LABEL, "Type it again:")];
  }
  passwordPending = undefined;
  if (reply !== open.password) {
    return [entry("Refused", "The two passwords don't match. Nothing was changed. Type /owner-password to start again.")];
  }
  if (open.code !== undefined) {
    const used = setPasswordWithInviteCode({ code: open.code, password: reply, now });
    if ("refused" in used) return [entry("Refused", used.refused)];
    return [entry("Password set", `${used.name} now signs in here with the name "${used.name}" and this password.`)];
  }
  const outcome = setOwnerPasswordAtTerminal({
    enterpriseId: open.enterpriseId ?? "",
    password: reply,
    ...(open.owner !== undefined ? { owner: open.owner } : {}),
    ...(open.current !== undefined ? { currentPassword: open.current } : {}),
    now,
  });
  if ("refused" in outcome) return [entry("Refused", outcome.refused)];
  return [entry("Password set", [
    `${outcome.owner} is the owner of ${open.business ?? "the business"} and now signs in here with the name "${outcome.owner}" and this password, for owner-only steps such as /reset and /sign-off-rule allow-ai.`,
    ...(outcome.turnedOn ? [`Sign-in is now on for ${open.business ?? "the business"}. Everyone who could sign off keeps that right.`] : []),
    "Arturo can't recover or reset a forgotten owner password, so keep it safe. Handing the business to someone else is /owner-change.",
  ].join("\n"))];
}

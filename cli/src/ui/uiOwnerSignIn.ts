/**
 * Signing in as the owner at the terminal, for the owner-only steps that
 * need a signed-in person rather than the trusted host: /reset, and the
 * "keep signed records" setting (reset brief final, stories 2 and 5).
 *
 * Two questions: the name the person signs in with on the company page, then
 * their password. The password line is a secret: the terminal does not echo
 * it and does not keep it in the command history (isOwnerSignInSecret,
 * lineInterface.ts). The session lasts only for the check, and is ended at once.
 *
 * Single-use like every other question: any command ends it, and it expires
 * after RESET_CONFIRMATION_MINUTES.
 *
 * SIDE EFFECT: Starts and ends a session; may count a wrong guess.
 */

import { accountFromSession, signIn, signOut, type Account } from "../identity/companySignIn";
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

const entry = (label: string, body: string): WorkStreamEntry => ({ actor: "Arturo", label, body });

/** SIDE EFFECT: Ends any open owner sign-in. */
export function clearOwnerSignIn(): void {
  pending = undefined;
}

/** SIDE EFFECT: Reads the clock. */
export function isOwnerSignInOpen(now = Date.now()): boolean {
  return pending !== undefined && now - pending.askedAt < RESET_CONFIRMATION_MINUTES * 60_000;
}

/** Whether the next line is a password, so the terminal must hide it and not keep it. */
export function isOwnerSignInSecret(): boolean {
  return pending?.stage === "password";
}

/**
 * Asks for the owner's name. `then` gets the signed-in account, or
 * undefined if signing in failed; it decides what the account may do.
 *
 * SIDE EFFECT: Opens the question.
 */
export function startOwnerSignIn(purpose: string, then: Continuation, now = Date.now()): readonly WorkStreamEntry[] {
  pending = { stage: "name", purpose, askedAt: now, then };
  return [entry("Sign in as the owner", `To ${purpose}, sign in as the owner, with the name and password you use on the company page.\n\nYour name:\n(q to quit)`)];
}

/**
 * Applies a reply to an open sign-in, or returns undefined when none is open.
 *
 * SIDE EFFECT: May start and end a session.
 */
export async function answerOwnerSignIn(reply: string, now = Date.now()): Promise<readonly WorkStreamEntry[] | undefined> {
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
  if ("refused" in signedIn) return open.then(undefined);
  try {
    return await open.then(accountFromSession(signedIn.token));
  } finally {
    signOut(signedIn.token);
  }
}

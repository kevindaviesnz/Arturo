/**
 * Whether a name on a sign-off or go-ahead was checked with a password, the
 * same way the owner steps check (demo 2 Dec 2026, items 1–2).
 *
 * When sign-in is on for the business, the person signs in with their name and
 * password; the session lasts only for the check and is ended at once. When
 * sign-in is off, the name is still recorded, but it is shown as
 * "Name typed: X (not checked)" rather than as a checked identity. No flag
 * turns the wording off. Old records with no field count as not checked
 * (fail closed).
 *
 * SIDE EFFECT: May start and end a session, and may count a wrong guess.
 */

import { accountFromSession, signIn, signInOn, signOut } from "./companySignIn";

export type IdentityCheck = {
  readonly name: string;
  readonly checked: boolean;
  readonly userId?: string;
};

type Refusal = { readonly refused: string; readonly code: "password_required" | "sign_in_failed" };

/** The wording Amy asked for, used in records, the UI and exports. PURE. */
export function formatTypedName(name: string): string {
  return `Name typed: ${name} (not checked)`;
}

/** The name as it should be shown: plain when checked, otherwise Amy's wording. PURE. */
export function formatIdentityName(name: string, checked: boolean): string {
  return checked ? name : formatTypedName(name);
}

/** Whether a stored record was a checked sign-in. Absent counts as not checked. PURE. */
export function identityWasChecked(record: { readonly identityChecked?: boolean }): boolean {
  return record.identityChecked === true;
}

/**
 * Checks the name, with a password when sign-in is on. Every refusal is
 * decided before the caller writes anything.
 *
 * SIDE EFFECT: May start and end a session; may count a wrong guess.
 */
export function checkTypedIdentity(input: {
  readonly enterpriseId: string | undefined;
  readonly name: string;
  readonly password?: string;
  readonly alreadyChecked?: boolean;
  readonly now?: number;
}): IdentityCheck | Refusal {
  const name = input.name.trim();
  // Off-terminal passkey sign-off has already checked the person on their device.
  if (input.alreadyChecked) {
    return { name, checked: true };
  }
  if (!input.enterpriseId || !signInOn(input.enterpriseId)) {
    return { name, checked: false };
  }
  if (!input.password) {
    return {
      refused: `Sign in as ${name} with the password set with /owner-password. Nothing was recorded.`,
      code: "password_required",
    };
  }
  const signedIn = signIn({
    name,
    password: input.password,
    from: "terminal",
    ...(input.now !== undefined ? { now: input.now } : {}),
  });
  if ("refused" in signedIn) {
    return { refused: `${signedIn.refused} Nothing was recorded.`, code: "sign_in_failed" };
  }
  try {
    const account = accountFromSession(signedIn.token);
    if (!account) return { refused: `Arturo could not confirm ${name}. Nothing was recorded.`, code: "sign_in_failed" };
    const named = name.trim().toLowerCase();
    const matches =
      account.workerName.trim().toLowerCase() === named ||
      account.displayName.trim().toLowerCase() === named;
    if (!matches) return { refused: `That password is not ${name}'s. Nothing was recorded.`, code: "sign_in_failed" };
    if (input.enterpriseId && !account.roles.has(input.enterpriseId)) {
      return { refused: `${account.displayName} is not signed in at this business. Nothing was recorded.`, code: "sign_in_failed" };
    }
    return { name: account.displayName || account.workerName, checked: true, userId: account.userId };
  } finally {
    signOut(signedIn.token);
  }
}

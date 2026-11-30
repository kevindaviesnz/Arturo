/**
 * Who may run /reset: a signed-in person with the owner role at every
 * business on the installation, at the host computer's terminal (reset brief
 * final, story 2). If nobody is signed in, or Arturo cannot tell that the
 * person is the owner, it refuses. A stand-in never passes, and there is no
 * trusted-host branch: refuseUnlessOwner is always asked with terminal
 * "refused", so a missing actor is a refusal, never a pass.
 *
 * The person signs in at the terminal with the same name and password they
 * use on the company page (companySignIn.signIn, with its wrong-guess limit).
 * The session lasts only for the check and is ended straight away.
 *
 * SIDE EFFECT: Reads businesses and sign-in state; starts and ends a session.
 */

import { listEnterprises } from "../enterprise/enterpriseStore";
import {
  accountFromSession,
  refuseUnlessOwner,
  signIn,
  signInOn,
  signOut,
  type Actor,
} from "../identity/companySignIn";

/** The refusal shown whenever the owner check fails. It shows no records (Mia). */
export const RESET_OWNER_REFUSAL = "Only the owner can wipe Arturo. Nothing was deleted.";

/** Who ran a wipe, as the reset record names them. */
export type ResetOperator = {
  readonly name: string;
  readonly userId?: string;
  /** True only for a signed-in owner whose role was checked. */
  readonly verifiedOwner: boolean;
};

export type ResetOwnerOutcome =
  | { readonly operator: ResetOperator }
  | { readonly refused: string };

/**
 * Whether /reset can ask for the owner's sign-in at all. Every business must
 * have sign-in on, because a person's owner role is only known where it is.
 *
 * SIDE EFFECT: Reads businesses and sign-in state.
 */
export function refuseResetBeforeSignIn(): string | undefined {
  const businesses = listEnterprises();
  if (businesses.length === 0) return undefined;
  return businesses.every((business) => signInOn(business.id)) ? undefined : RESET_OWNER_REFUSAL;
}

/**
 * The account's owner check across every business. Any active owner may run
 * /reset, but only one who owns every business it wipes.
 *
 * SIDE EFFECT: Reads businesses (refuseUnlessOwner itself is pure).
 */
export function refuseResetUnlessOwner(actor: Actor): ResetOwnerOutcome {
  const businesses = listEnterprises();
  if (!actor || businesses.length === 0) return { refused: RESET_OWNER_REFUSAL };
  const refusal = businesses
    .map((business) => refuseUnlessOwner(actor, business.id, "wipe Arturo", "refused"))
    .find((one) => one !== undefined);
  if (refusal) return { refused: RESET_OWNER_REFUSAL };
  return { operator: { name: actor.displayName, userId: actor.userId, verifiedOwner: true } };
}

/**
 * Signs the person in by name and password, checks the owner role, and ends
 * the session. A wrong password counts toward the usual wrong-guess limit.
 *
 * SIDE EFFECT: Starts and ends one session; may count a wrong guess.
 */
export function checkResetOwner(input: { readonly name: string; readonly password: string; readonly now?: number }): ResetOwnerOutcome {
  const before = refuseResetBeforeSignIn();
  if (before) return { refused: before };
  const signedIn = signIn({ name: input.name, password: input.password, from: "terminal", ...(input.now !== undefined ? { now: input.now } : {}) });
  if ("refused" in signedIn) return { refused: RESET_OWNER_REFUSAL };
  try {
    return refuseResetUnlessOwner(accountFromSession(signedIn.token));
  } finally {
    signOut(signedIn.token);
  }
}

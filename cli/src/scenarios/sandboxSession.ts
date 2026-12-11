/**
 * Shared automatic sign-in helper for disposable demo sandboxes
 * (`try:patch-tuesday`, `try:claims-fleet`, and `npm run try`).
 *
 * Turns sign-in on for the sandbox Enterprise using a clearly labeled demo
 * password and activates a live verified terminal session for the sandbox
 * Owner so `/signoff`, `/whoami`, and `/overview` always know who is logged in
 * without asking the user to pick another person's name.
 */

import { signIn, startWithOwner } from "../identity/companySignIn";
import { activateTerminalSessionToken } from "../ui/uiUserSession";

export const SANDBOX_DEMO_PASSWORD = "SandboxDemo-2026!";

export type SandboxSignInResult =
  | { readonly ok: true; readonly ownerName: string; readonly password: string }
  | { readonly ok: false; readonly error: string };

/**
 * Enables sign-in on a sandbox Enterprise (if not already enabled) and
 * activates a live terminal session for the sandbox Owner.
 *
 * SIDE EFFECT: Persists sandbox owner sign-in credentials inside the sandbox
 * database and sets the active in-process terminal session token.
 */
export function signInSandboxOwner(input: {
  readonly enterpriseId: string;
  readonly ownerName: string;
  readonly email: string;
}): SandboxSignInResult {
  const started = startWithOwner({
    enterpriseId: input.enterpriseId,
    owner: input.ownerName,
    email: input.email,
    password: SANDBOX_DEMO_PASSWORD,
  });

  if (!("refused" in started)) {
    const activated = activateTerminalSessionToken(started.token);
    if (activated) {
      return {
        ok: true,
        ownerName: activated.displayName || activated.workerName,
        password: SANDBOX_DEMO_PASSWORD,
      };
    }
  }

  const existing = signIn({
    name: input.ownerName,
    password: SANDBOX_DEMO_PASSWORD,
    from: "terminal",
  });
  if (!("refused" in existing)) {
    const activated = activateTerminalSessionToken(existing.token);
    if (activated) {
      return {
        ok: true,
        ownerName: activated.displayName || activated.workerName,
        password: SANDBOX_DEMO_PASSWORD,
      };
    }
  }

  return {
    ok: false,
    error: "refused" in started ? started.refused : "Could not activate sandbox session.",
  };
}

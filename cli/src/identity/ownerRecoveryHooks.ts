/**
 * Late bindings so companySignIn can issue or revoke a recovery code
 * without a module cycle (companySignIn <-> ownerRecoveryCode).
 *
 * SIDE EFFECT: The hooks, once registered, issue or revoke a live code.
 */

type Refusal = { readonly refused: string };
type Issued = { readonly code: string };

type RevokeHook = (enterpriseId: string, by: string, at: number) => Refusal | undefined;
type IssueIfNeededHook = (input: { readonly enterpriseId: string; readonly now?: number }) => Issued | Refusal | undefined;

let revokeOnOwnerChange: RevokeHook | undefined;
let issueIfNeeded: IssueIfNeededHook | undefined;

function ensureHooksLoaded(): void {
  if (revokeOnOwnerChange && issueIfNeeded) return;
  // Lazy-load ownerRecoveryCode to avoid a top-level import cycle while
  // guaranteeing that hooks never silently no-op when companySignIn is
  // imported on its own.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("./ownerRecoveryCode");
}

/** SIDE EFFECT: Remembers the revoke hook. */
export function registerOwnerRecoveryRevokeHook(hook: RevokeHook): void {
  revokeOnOwnerChange = hook;
}

/** SIDE EFFECT: Remembers the issue hook. */
export function registerOwnerRecoveryIssueHook(hook: IssueIfNeededHook): void {
  issueIfNeeded = hook;
}

/** SIDE EFFECT: Runs the revoke hook, lazy-loading it first and failing closed if missing. */
export function runOwnerRecoveryRevokeOnOwnerChange(enterpriseId: string, by: string, at: number): Refusal | undefined {
  ensureHooksLoaded();
  if (!revokeOnOwnerChange) {
    throw new Error("Owner recovery revoke hook is not registered.");
  }
  return revokeOnOwnerChange(enterpriseId, by, at);
}

/** SIDE EFFECT: Runs the issue hook, lazy-loading it first and failing closed if missing. */
export function runOwnerRecoveryIssueIfNeeded(input: { readonly enterpriseId: string; readonly now?: number }): Issued | Refusal | undefined {
  ensureHooksLoaded();
  if (!issueIfNeeded) {
    throw new Error("Owner recovery issue hook is not registered.");
  }
  return issueIfNeeded(input);
}

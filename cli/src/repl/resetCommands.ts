import { clearEverything } from "../reset/resetRegistry";

/**
 * Empties every store in the /reset registry and restores the default
 * operator Worker. There is no owner check here: the only way a person
 * reaches a wipe is the maintained terminal's /reset flow (reset/resetFlow.ts),
 * which checks the owner, warns, offers the copy, writes the reset record and
 * rotates the key first. Tests call this directly.
 *
 * SIDE EFFECT: Deletes every record in the registry.
 */
export function resetApplicationState(): void {
  clearEverything();
}

/** What the older router says instead of wiping (reset brief final, story 1). */
export const OLDER_ROUTER_RESET_REFUSAL =
  "/reset is not available here. Nothing was deleted. Wipe Arturo from the maintained terminal: npm run ui";

/**
 * Handles /reset in the older router (`npm run dev`, the `arturo` binary).
 *
 * It used to wipe at once with no warning, then broadcast `runtime.reset` into
 * the log it had just emptied. It now refuses and points to the maintained
 * terminal, which has the owner check, the warning, the copy and the typed
 * confirmation. It does not grow a second confirmation flow.
 *
 * SIDE EFFECT: Writes CLI output only. Nothing is deleted.
 */
export function handleResetCommand(): void {
  console.log(OLDER_ROUTER_RESET_REFUSAL);
}

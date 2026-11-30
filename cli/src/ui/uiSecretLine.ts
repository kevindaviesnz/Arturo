/**
 * How the terminal treats a line that is a secret (the owner's password at
 * the /reset sign-in): nothing of it is echoed, kept in the command history,
 * shown as the activity, or passed to a bot transcript.
 *
 * PURE apart from `dropFromReadlineHistory`, which edits the array it is given.
 */

export const SECRET_LINE_STAND_IN = "(password hidden)";

export type SubmittedLine = {
  /** What to save in the command history, or undefined to save nothing. */
  readonly historyLine: string | undefined;
  /** The text shown beside the activity indicator and passed to a bot. */
  readonly shownAs: string;
};

/** PURE. */
export function treatSubmittedLine(submitted: string, secret: boolean): SubmittedLine {
  return secret
    ? { historyLine: undefined, shownAs: SECRET_LINE_STAND_IN }
    : { historyLine: submitted, shownAs: submitted };
}

/** What readline should echo for typed text while a secret is asked for. PURE. */
export function maskEcho(text: string, secret: boolean): string {
  // Keep line endings so the cursor still moves on; hide everything typed.
  return secret ? text.replace(/[^\r\n]/g, "") : text;
}

/**
 * readline puts every line in its own history before the "line" event, so a
 * secret is taken out again. SIDE EFFECT: edits `history`.
 */
export function dropFromReadlineHistory(history: string[], line: string): void {
  const raw = line;
  for (let index = history.length - 1; index >= 0; index -= 1) {
    if (history[index] === raw || history[index].trim() === raw.trim()) history.splice(index, 1);
  }
}

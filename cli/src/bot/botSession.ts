/**
 * Whether this process is, or has been, driven by bot mode.
 *
 * Bot mode records no sign-off of any kind: not a person's sign-off and not
 * an AI worker's acceptance, with or without `--approve`, and whatever name
 * `--as` gives (worker sign-off final, section 1 point 10; THREAT_MODEL.md
 * item 7). The bot driver turns a sign-off line down before it is typed;
 * this flag is the second wall, checked inside `signOffTaskResult`, the one
 * write path, so a line that reaches the command some other way is refused
 * there too.
 *
 * Once set it stays set for the life of the process. After a bot run hands
 * the keyboard back, Arturo cannot tell a person's line from a script's, so
 * a sign-off waits for a fresh `npm run ui`.
 */
let botSessionActive = false;

/** SIDE EFFECT: Marks this process as bot-driven, for good. */
export function markBotSessionActive(): void {
  botSessionActive = true;
}

/** SIDE EFFECT: Reads module state. */
export function isBotSessionActive(): boolean {
  return botSessionActive;
}

/** The refusal a sign-off gets in a bot-driven session. PURE. */
export const BOT_SESSION_SIGN_OFF_REFUSAL = [
  "Bot mode never records a sign-off, by a person or by an AI worker, even when it was started with --approve or a line names someone with --as. Nothing was recorded.",
  "To sign off, start Arturo again with npm run ui and type it yourself.",
].join("\n");

/** Test-only: forget that a bot ran in this process. */
export function resetBotSessionForTests(): void {
  botSessionActive = false;
}

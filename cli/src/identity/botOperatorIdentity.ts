/**
 * Who the bot operator is, kept apart from the bot itself so the identity,
 * sign-off and start checks can recognise it without importing the bot
 * (fences work list B6, 1 Dec 2026).
 *
 * The bot operator is registered as its own kind of worker, "bot": not a
 * person, and not an AI worker either. It never counts as a go-ahead or a
 * sign-off. A copy registered as a person by an older run is recognised by
 * its name and refused the same way.
 */

import type { Worker } from "../control/workers";

/**
 * The identity every bot line is recorded under. The name says what it is,
 * everywhere it appears.
 */
export const BOT_OPERATOR_NAME = "Arturo Bot (automated, not a person)";

export const BOT_OPERATOR_DISCLOSURE =
  "Automated operator created by `npm run ui bot`. Lines recorded under this " +
  "name were typed by a script or a model, not by a person. It is not a " +
  "person, so it can't give a go-ahead or sign anything off.";

/** Said when the bot is named where a person has to decide. */
export const BOT_NOT_A_PERSON =
  `${BOT_OPERATOR_NAME} is Arturo's bot, not a person, so it can't give a go-ahead or sign anything off. Nothing was recorded.`;

/**
 * Whether a recorded name is the bot's.
 *
 * PURE: No side effects.
 */
export function isBotOperatorName(name: string | undefined): boolean {
  return name?.trim().toLowerCase() === BOT_OPERATOR_NAME.toLowerCase();
}

/**
 * Whether a Worker is the bot operator: its own kind, or its name on a copy
 * an older run registered as a person.
 *
 * PURE: No side effects.
 */
export function isBotOperator(
  worker: Pick<Worker<any, any>, "kind" | "name"> | undefined
): boolean {
  return worker !== undefined && (worker.kind === "bot" || isBotOperatorName(worker.name));
}

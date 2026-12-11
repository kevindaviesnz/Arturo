import {
  addWorker,
  getWorker,
  listWorkers,
  type Worker,
} from "../control/workers";

import {
  BOT_OPERATOR_DISCLOSURE,
  BOT_OPERATOR_NAME,
  isBotOperatorName,
} from "../identity/botOperatorIdentity";

import {
  listStaffingAssignments,
  removeStaffingAssignmentsForWorker,
} from "../staffing/staffingStore";

import {
  parseUiInputTokens,
} from "../ui/uiState";

export {
  BOT_NOT_A_PERSON,
  BOT_OPERATOR_DISCLOSURE,
  BOT_OPERATOR_NAME,
  isBotOperator,
  isBotOperatorName,
} from "../identity/botOperatorIdentity";

/**
 * The bot operator as a Worker of its own kind, "bot": not a person and not
 * an AI worker. It has no capabilities, so no work is routed to it, and no
 * human mode, so nothing that asks for a person accepts it (fences work list
 * B6, 1 Dec 2026). It used to be registered as a human guardian and staffed
 * as the approver on every Function, so its go-aheads counted.
 *
 * PURE: No side effects.
 */
export function createBotOperatorWorker(): Worker<unknown, unknown> {
  return {
    name: BOT_OPERATOR_NAME,
    displayName: BOT_OPERATOR_NAME,
    kind: "bot",
    model: "bot-operator",
    trust: false,
    availability: "available",
    refinement: BOT_OPERATOR_DISCLOSURE,
    capabilities: [],
    run: function* (input: unknown) {
      return input;
    },
  };
}

/**
 * Registers the bot operator as a non-person Worker, replacing a copy an
 * older run registered as a person, and takes away any approver rights it
 * holds. It is never staffed as an approver.
 *
 * SIDE EFFECT: Writes the Worker registry and the staffing store.
 */
export function ensureBotOperatorRegistered(): {
  readonly created: boolean;
  readonly staffingRemoved: number;
} {
  const existing = getWorker(BOT_OPERATOR_NAME);
  const replace = !existing || existing.kind !== "bot";
  if (replace) addWorker(createBotOperatorWorker());
  return { created: replace, staffingRemoved: revokeBotOperatorRights().staffingRemoved };
}

/**
 * Takes away every approver right the bot operator holds: its staffing as an
 * approver on any Function, and a person's registration left by an older run.
 * Run when a bot run ends, and when one starts, so a demo folder from before
 * this change holds no bot approver either.
 *
 * SIDE EFFECT: Writes the staffing store and may re-register the Worker.
 */
export function revokeBotOperatorRights(): {
  readonly staffingRemoved: number;
  readonly reRegistered: boolean;
} {
  const staffingRemoved = listStaffingAssignments().filter((assignment) =>
    isBotOperatorName(assignment.workerName)
  ).length;
  if (staffingRemoved > 0) removeStaffingAssignmentsForWorker(BOT_OPERATOR_NAME);
  const existing = getWorker(BOT_OPERATOR_NAME);
  const reRegistered = existing !== undefined && existing.kind !== "bot";
  if (reRegistered) addWorker(createBotOperatorWorker());
  return { staffingRemoved, reRegistered };
}

/** Whether the bot is registered. PURE apart from a registry read. */
export function isBotOperatorRegistered(): boolean {
  return listWorkers().some((worker) => isBotOperatorName(worker.name));
}

/**
 * Whether a line asks Arturo to sign a finished result off, or set it aside,
 * in a person's name.
 *
 * PURE: No side effects.
 */
export function isResultSignOffLine(line: string): boolean {
  const tokens = parseUiInputTokens(line.trim());
  const first = tokens[0]?.toLowerCase();
  const second = tokens[1]?.toLowerCase();
  return (
    first === "/signoff" ||
    (first === "/task" && (second === "signoff" || second === "setaside"))
  );
}

/**
 * Names the bot on an approve or reject line that does not already say who.
 *
 * This is the load-bearing part of the whole arrangement.
 * `resolveApprovalCommandIdentity` used to auto-select the *sole* eligible
 * human when `--as` was absent, so a bare `/approve task-1` from the bot was
 * recorded, inside the signed decision, under that person's name. It now
 * refuses instead (demo 1 Dec 2026 must-fix 2), and naming the bot here keeps
 * the bot's lines working and its attribution explicit.
 *
 * Applied to every line the bot submits, from a plan or from a model, so the
 * attribution cannot be forgotten in one path and remembered in another. The
 * operator watches it being typed.
 *
 * PURE: No side effects.
 */
export function attributeBotApproval(
  line: string
): string {
  const trimmed = line.trim();
  const tokens = parseUiInputTokens(trimmed);
  const command = tokens[0]?.toLowerCase();
  if (isResultSignOffLine(trimmed)) {
    // Signing a result off names a person exactly as approving does, and
    // with no name it is refused, so the bot names itself.
    return tokens.includes("--as")
      ? line
      : `${trimmed} --as "${BOT_OPERATOR_NAME}"`;
  }
  if (command !== "/approve" && command !== "/reject") {
    return line;
  }
  if (tokens.includes("--as")) {
    return line;
  }
  // A bare /approve names no Task: it opens the guided menu, which resolves the
  // approver itself. Attributing it turns a menu opener into a malformed
  // decision — the command printed its usage, and the bot was registered as a
  // Worker for a decision it never made.
  const namesATarget = tokens
    .slice(1)
    .some((token) => !token.startsWith("--"));
  if (!namesATarget) {
    return line;
  }
  return `${trimmed} --as "${BOT_OPERATOR_NAME}"`;
}

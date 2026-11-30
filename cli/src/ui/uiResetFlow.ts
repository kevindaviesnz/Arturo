/**
 * /reset in the maintained terminal (reset brief final, sections 4 and 7;
 * wording after Mia, /workspace/ux-reset-mia.md, with Amy's and Anthony's
 * additions).
 *
 *   /reset
 *     -> sign in as the owner (refused if nobody can be, or it isn't the owner)
 *     -> refused if a legal hold is recorded
 *     -> the warning: real counts, signed records first, paths, what remains
 *     -> the copy: "1" saves and checks it; "no copy" skips it (refused while
 *        "keep signed records" is on); nothing signed means no copy step
 *     -> type the business name (each name in turn; "wipe everything" with no
 *        business). Never a bare yes.
 *     -> the reset record, then the wipe (reset/resetWipe.ts)
 *
 * Every question is single-use: any command ends it (uiLineRouter.ts
 * endOpenQuestion), a wrong reply ends it (a business name gets one more
 * try, as Mia set out), and it expires after RESET_CONFIRMATION_MINUTES.
 *
 * SIDE EFFECT: Reads the stores; may save a copy and wipe.
 */

import { listEnterprises } from "../enterprise/enterpriseStore";
import type { Account } from "../identity/companySignIn";
import { RESET_CONFIRMATION_MINUTES, RESET_NAME_MISSES } from "../runtime/chainLimits";
import { businessKeepingSignedRecords, businessUnderLegalHold } from "../reset/keepSignedRecords";
import { COPY_CAUTION, COPY_FAILED, exportSigningKey, saveResetCopy, type SavedCopy } from "../reset/resetCopy";
import { hasSignedRecords, readResetInventory, type ResetInventory } from "../reset/resetInventory";
import { refuseResetBeforeSignIn, refuseResetUnlessOwner, RESET_OWNER_REFUSAL, type ResetOperator } from "../reset/resetOwner";
import { looksSyncedOrCloud, resolveResetPaths } from "../reset/resetPaths";
import { resetWords } from "../reset/resetRegistry";
import { readSigningKeyStanding, survivingKeyLine } from "../reset/resetSigningKey";
import { runConfirmedWipe } from "../reset/resetWipe";
import { answerOwnerSignIn, clearOwnerSignIn, isOwnerSignInOpen, startOwnerSignIn } from "./uiOwnerSignIn";
import type { WorkStreamEntry } from "./uiState";

/** What is typed when there is no business yet (Mia). */

/**
 * Where /reset sends an owner with no password yet: /owner-password, which
 * sets it and turns sign-in on (demo 1 Dec 2026, must-fix 3). It used to
 * point to the company page, which was removed on 24 Nov 2026.
 */
export const RESET_NO_OWNER_PASSWORD_LINE =
  "The owner signs in here with their name and password. If the owner has no password yet, set one with /owner-password (for each business), then type /reset again.";

export const NO_BUSINESS_PHRASE = "wipe everything";
/** What is typed to skip the copy (owner, 27 Nov). */
export const NO_COPY_PHRASE = "no copy";
/** What is typed to add the old signing key to a saved copy. */
export const EXPORT_KEY_PHRASE = "export key";

type Stage =
  | { readonly kind: "copy"; readonly operator: ResetOperator }
  | {
      readonly kind: "confirm";
      readonly operator: ResetOperator;
      readonly signed: boolean;
      readonly copy?: SavedCopy;
      readonly names: readonly string[];
      readonly typed: number;
      readonly misses: number;
    };

let pending: { readonly stage: Stage; readonly askedAt: number } | undefined;

const entry = (label: string, body: string): WorkStreamEntry => ({ actor: "Arturo", label, body });
const QUIT = new Set(["q", "quit", "cancel", "stop", "no", "n"]);

/** SIDE EFFECT: Ends any open /reset question, the owner sign-in included. */
export function clearResetFlow(): void {
  pending = undefined;
  clearOwnerSignIn();
}

/** Whether a /reset question (or its sign-in) is open and in time. SIDE EFFECT: Reads the clock. */
export function isResetFlowOpen(now = Date.now()): boolean {
  return (pending !== undefined && now - pending.askedAt < RESET_CONFIRMATION_MINUTES * 60_000) || isOwnerSignInOpen(now);
}

/** Whether any /reset question is waiting, in time or not. */
export function isResetFlowArmed(): boolean {
  return pending !== undefined;
}

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count.toLocaleString("en-NZ")} ${count === 1 ? one : many}`;
}

/**
 * The warning: what will be lost, with real counts and signed records first,
 * the exact folder and database, what is not undone and what remains.
 *
 * SIDE EFFECT: Reads the environment and the key's standing.
 */
export function formatResetWarning(inventory: ResetInventory): string {
  const paths = resolveResetPaths();
  const key = readSigningKeyStanding();
  const lines = [
    "Wipe everything in Arturo?",
    "This deletes all of it for good.",
    "There is no undo.",
    "",
    "You'll lose:",
    `- ${plural(inventory.signOffs, "sign-off")} and ${plural(inventory.goAheads, "go-ahead")},`,
    "  with who gave them and when",
    ...(inventory.aiAcceptances ? [`- ${plural(inventory.aiAcceptances, "result")} accepted by AI workers (no person signed these off)`] : []),
    ...(inventory.signOffsOnLockedWork ? [`  (${plural(inventory.signOffsOnLockedWork, "sign-off")} on locked work)`] : []),
    ...(inventory.emailAcceptances ? [`- ${plural(inventory.emailAcceptances, "emailed-acceptance note")}`] : []),
    `- the full history (${plural(inventory.events, "event")})`,
    `- ${plural(inventory.businesses.length, "business", "businesses")}${inventory.businesses.length ? ` (${inventory.businesses.join(", ")})` : ""},`,
    `  ${plural(inventory.people, "person", "people")}, ${plural(inventory.aiWorkers, "AI worker")}, ${plural(inventory.tasks, "task")}`,
    `- phone sign-off set-ups and links (${plural(inventory.passkeys, "passkey")}, ${plural(inventory.links, "link")});`,
    "  people set them up again",
    `- ${plural(inventory.datesAndReminders, "date or reminder", "dates and reminders")}.`,
    "  Check that your own diary holds any",
    "  limitation or court dates.",
    `- everything else Arturo keeps: ${resetWords().filter((words) => !/^(sign-offs|go-aheads|emailed-acceptance notes|businesses|people and AI workers)$/.test(words)).join("; ")}`,
    "",
    "Wiped:",
    `  folder   ${paths.dataDirectory}`,
    `  database ${paths.databaseFile}`,
    "",
    "Not undone: anything already sent outside Arturo, such as emails, AI model calls, saved files, provider logs and other backups.",
    "",
    "What remains: a reset record of this wipe,",
    `  in ${paths.recordDirectory};`,
    "  the copy, if you save one;",
    ...(survivingKeyLine(key) ? [`  ${survivingKeyLine(key)}`] : ["  The signing key in Arturo's data folder is replaced, so the old one no longer checks anything here."]),
  ];
  return lines.join("\n");
}

/** The copy choices. SIDE EFFECT: Reads the setting. */
function copyChoices(): string {
  const paths = resolveResetPaths();
  const keeping = businessKeepingSignedRecords();
  return [
    "1 Save a copy of signed records",
    `  to ${paths.outsideDirectory}`,
    `  ${COPY_CAUTION}`,
    ...(looksSyncedOrCloud(paths.outsideDirectory) ? ["  That folder looks synced or in the cloud, so the copy would leave this computer."] : []),
    keeping
      ? `A checked copy is required: signed records at ${keeping} are set to be kept.`
      : `Or type "${NO_COPY_PHRASE}" to wipe without one.`,
    "b Back   q Quit",
  ].join("\n");
}

/** The names to type, in order. SIDE EFFECT: Reads businesses. */
function namesToType(): readonly string[] {
  const names = listEnterprises().map((business) => business.name);
  return names.length ? names : [NO_BUSINESS_PHRASE];
}

function confirmPrompt(stage: Extract<Stage, { kind: "confirm" }>): string {
  const name = stage.names[stage.typed];
  if (name === NO_BUSINESS_PHRASE) return `To wipe everything, type: ${NO_BUSINESS_PHRASE}\nb Back   q Quit`;
  const step = stage.names.length > 1 ? `${stage.typed + 1} of ${stage.names.length}: type ${name}` : `To wipe everything, type the business name: ${name}`;
  return `${step}\nb Back   q Quit`;
}

function ask(stage: Stage, now: number): void {
  pending = { stage, askedAt: now };
}

function toConfirm(operator: ResetOperator, signed: boolean, copy: SavedCopy | undefined, now: number): Extract<Stage, { kind: "confirm" }> {
  const stage: Extract<Stage, { kind: "confirm" }> = { kind: "confirm", operator, signed, ...(copy ? { copy } : {}), names: namesToType(), typed: 0, misses: 0 };
  ask(stage, now);
  return stage;
}

/** After the owner check: the hold, then the warning and the copy step. SIDE EFFECT: Reads the stores. */
function afterOwner(operator: ResetOperator, now: number): readonly WorkStreamEntry[] {
  const held = businessUnderLegalHold(now);
  if (held) {
    clearResetFlow();
    return [entry("Reset refused", `A legal hold is recorded at ${held}, so Arturo can't be wiped. Nothing was deleted.`)];
  }
  const inventory = readResetInventory();
  const warning = formatResetWarning(inventory);
  if (hasSignedRecords(inventory)) {
    ask({ kind: "copy", operator }, now);
    return [entry("Reset requested", `${warning}\n\n${copyChoices()}`)];
  }
  const stage = toConfirm(operator, false, undefined, now);
  return [entry("Reset requested", `${warning}\n\nThere are no signed records to copy.\n\n${confirmPrompt(stage)}`)];
}

/**
 * Handles /reset: the owner check first, so nothing about the records is
 * shown to anyone else.
 *
 * SIDE EFFECT: Opens the first question; reads the stores.
 */
export function startResetFlow(now = Date.now()): readonly WorkStreamEntry[] {
  clearResetFlow();
  if (listEnterprises().length === 0) {
    // No business, so no owner to check (and no sign-in to be on). Allowed
    // only while nothing signed exists: signed records need an owner.
    if (hasSignedRecords(readResetInventory())) return [entry("Reset refused", RESET_OWNER_REFUSAL)];
    return afterOwner({ name: "the terminal (no business yet)", verifiedOwner: false }, now);
  }
  const before = refuseResetBeforeSignIn();
  if (before) return [entry("Reset refused", `${before}\n${RESET_NO_OWNER_PASSWORD_LINE}`)];
  return startOwnerSignIn("wipe Arturo", (account: Account | undefined) => {
    const checked = refuseResetUnlessOwner(account);
    if ("refused" in checked) return [entry("Reset refused", checked.refused)];
    return afterOwner(checked.operator, Date.now());
  }, now);
}

/** The result after the wipe. PURE apart from formatting. */
function wipedEntry(outcome: Extract<ReturnType<typeof runConfirmedWipe>, { wiped: true }>, copy: SavedCopy | undefined): WorkStreamEntry {
  const keyLine = survivingKeyLine(outcome.keyBefore);
  return entry("Records deleted", [
    `Arturo's records in ${outcome.paths.dataDirectory} were deleted,`,
    `and the database ${outcome.paths.databaseFile} was emptied.`,
    "",
    "What remains:",
    `- the reset record: ${outcome.recordPath}`,
    copy ? `- your copy: ${copy.folder}` : "- No copy was saved.",
    ...(keyLine ? [`- ${keyLine}`] : ["- The signing key was replaced."]),
    "- anything already sent outside Arturo: emails, provider logs and other backups",
  ].join("\n"));
}

/**
 * Applies a reply to an open /reset question, or returns undefined when none
 * is open.
 *
 * SIDE EFFECT: May save a copy and wipe.
 */
export async function answerResetFlow(reply: string, now = Date.now()): Promise<readonly WorkStreamEntry[] | undefined> {
  const signIn = await answerOwnerSignIn(reply, now);
  if (signIn) return signIn;
  if (!pending) return undefined;
  const open = pending;
  if (now - open.askedAt >= RESET_CONFIRMATION_MINUTES * 60_000) {
    clearResetFlow();
    return [entry("Reset expired", `The /reset question expired after ${RESET_CONFIRMATION_MINUTES} minutes. Nothing was deleted. Type /reset to start again.`)];
  }
  const text = reply.trim();
  const lower = text.toLowerCase();
  if (QUIT.has(lower)) {
    const copy = open.stage.kind === "confirm" ? open.stage.copy : undefined;
    clearResetFlow();
    return [entry("Reset cancelled", `Nothing was deleted.${copy ? ` Your copy is still in ${copy.folder}.` : ""}`)];
  }

  if (open.stage.kind === "copy") {
    const { operator } = open.stage;
    if (lower === "b" || lower === "back") {
      ask(open.stage, now);
      return [entry("Reset requested", `${formatResetWarning(readResetInventory())}\n\n${copyChoices()}`)];
    }
    if (lower === "1" || lower === "save" || lower === "save a copy") {
      const inventory = readResetInventory();
      const saved = saveResetCopy({ at: now, paths: resolveResetPaths(), inventory, key: readSigningKeyStanding() });
      if ("refused" in saved) {
        clearResetFlow();
        return [entry("Copy not saved", `${COPY_FAILED}\n${saved.refused}`)];
      }
      const stage = toConfirm(operator, true, saved, now);
      const keyOffer = readSigningKeyStanding().source.source === "auto"
        ? `\n\nThe signing key is not in the copy, and the wipe replaces it, so the signatures in the copy can't be re-checked afterwards. To add the old key, type "${EXPORT_KEY_PHRASE}". Anyone who holds that file can check, or forge, these records.`
        : "";
      return [entry("Copy saved", `Copy saved: ${plural(saved.signOffs, "sign-off")}, ${saved.aiAcceptances ? `${plural(saved.aiAcceptances, "acceptance")} by AI workers, ` : ""}${plural(saved.goAheads, "go-ahead")}, ${plural(saved.events, "event")}.\nFolder: ${saved.folder}\nIt was read back and checked.${keyOffer}\n\n${confirmPrompt(stage)}`)];
    }
    if (lower === NO_COPY_PHRASE) {
      const keeping = businessKeepingSignedRecords(now);
      if (keeping) {
        clearResetFlow();
        return [entry("Reset refused", `A checked copy is required, because signed records at ${keeping} are set to be kept. Nothing was deleted.`)];
      }
      const stage = toConfirm(operator, true, undefined, now);
      return [entry("No copy saved", `No copy saved.\n\n${confirmPrompt(stage)}`)];
    }
    clearResetFlow();
    return [entry("Reset cancelled", `That isn't one of the choices, so nothing was deleted. Type /reset to start again.`)];
  }

  const stage = open.stage;
  if (lower === "b" || lower === "back") {
    if (stage.signed) {
      ask({ kind: "copy", operator: stage.operator }, now);
      return [entry("Reset requested", `${formatResetWarning(readResetInventory())}\n\n${stage.copy ? `Your copy is in ${stage.copy.folder}.\n\n` : ""}${copyChoices()}`)];
    }
    ask(stage, now);
    return [entry("Reset requested", `${formatResetWarning(readResetInventory())}\n\nThere are no signed records to copy.\n\n${confirmPrompt(stage)}`)];
  }
  if (lower === EXPORT_KEY_PHRASE && stage.copy && !stage.copy.signingKeyExported && readSigningKeyStanding().source.source === "auto") {
    const exported = exportSigningKey(stage.copy);
    if ("refused" in exported) {
      clearResetFlow();
      return [entry("Key not exported", `Couldn't add the key to the copy. Nothing was deleted.\n${exported.refused}`)];
    }
    const next = { ...stage, copy: exported };
    ask(next, now);
    return [entry("Key exported", `The old signing key is in ${exported.folder}. Anyone who holds that file can check, or forge, these records. Keep it apart from the copy if you can.\n\n${confirmPrompt(next)}`)];
  }
  const wanted = stage.names[stage.typed];
  if (lower === wanted.trim().toLowerCase()) {
    if (stage.typed + 1 < stage.names.length) {
      const next = { ...stage, typed: stage.typed + 1, misses: 0 };
      ask(next, now);
      return [entry("Name typed", confirmPrompt(next))];
    }
    clearResetFlow();
    const outcome = runConfirmedWipe({ operator: stage.operator, ...(stage.copy ? { copy: stage.copy } : {}), now });
    if (!outcome.wiped) return [entry("Nothing deleted", outcome.refused)];
    return [wipedEntry(outcome, stage.copy)];
  }
  const misses = stage.misses + 1;
  if (misses >= RESET_NAME_MISSES) {
    clearResetFlow();
    return [entry("Nothing deleted", `Nothing deleted.${stage.copy ? ` Your copy is still in ${stage.copy.folder}.` : ""}`)];
  }
  ask({ ...stage, misses }, now);
  const what = wanted === NO_BUSINESS_PHRASE ? `That isn't "${NO_BUSINESS_PHRASE}"` : "That isn't the business name";
  return [entry("Not the business name", `${what}, so nothing was deleted. Type ${wanted} to wipe, or b to go back.`)];
}

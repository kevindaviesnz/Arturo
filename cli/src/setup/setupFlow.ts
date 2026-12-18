/**
 * The guided /setup route (four numbered steps, one question per screen).
 * /enterprise is an alias for the same function. This module coordinates
 * steps 1 and 2 (Enterprise, owner and mission; Functions and marks) and
 * delegates step 3 (staffing) to setupStaff.ts.
 *
 * Resume is worked out from stored records by setupProgress.ts.
 */

import { execFileSync } from "node:child_process";
import os from "node:os";
import type { WorkStreamEntry } from "../ui/uiState";
import { resolveConfiguredProvider } from "../llm/llmClient";
import { createAndSaveEnterprise, getEnterprise, getEnterpriseByName, listEnterprises, updateEnterpriseMission } from "../enterprise/enterpriseStore";
import { createEnterpriseFunction } from "../business/businessFunctionCreation";
import { listBusinessFunctionDefinitionsByEnterprise } from "../business/businessFunctionDefinitionStore";
import { setFunctionMark, type FunctionMarkValue } from "../business/functionMark";
import { refuseStaffNotReady } from "../business/staffCheck";
import { createNextGuidanceResultForEnterprise } from "../repl/nextCommands";
import { handleTaskCreateCommand } from "../repl/taskRoutingCommands";
import type { BusinessFunctionRecommendation } from "../guidance/nextStepAdvisor";
import { FIXED_LOCKED_WORK_TYPES } from "../work/workRecord";
import { addWorker, createHumanWorker, getWorker, removeWorker } from "../control/workers";
import { isApprovalCapableMode } from "../control/humanWorkerMode";
import { designateOwner, emailProblem, ownersOnRecord, passwordProblem, setOwnerPasswordAtTerminal, setSignOffRight, signIn } from "../identity/companySignIn";
import { isInteractiveSession } from "../core/interactivity";
import { isBotSessionActive } from "../bot/botSession";
import { activateTerminalSessionToken } from "../ui/uiUserSession";
import { recordOwnerEmail, recoveryCodeShownOnce, issueOwnerRecoveryCodeIfNeeded } from "../identity/ownerRecoveryCode";
import { assignWorkerOwnership, getWorkerOwnership } from "../identity/organisationIdentity";
import { resolveTaskOutputDirectory } from "../runtime/taskOutputExport";
import { runtimeDb } from "../storage/runtimeDatabase";
import { captureUiCommandOutput } from "../ui/uiConsoleCapture";
import { handleUiModelCommand } from "../ui/uiModelEntries";
import { handleUiSuggestCommand } from "../ui/uiSuggestEntries";
import { firstIncompleteEnterprise, firstMissingSetupStep } from "./setupProgress";
import { startStaffStep, replyToStaffStep, clearStaffStep, isStaffStepActive } from "./setupStaff";
import { MAX_SETUP_MISSION, MAX_SETUP_NAME, SETUP_COLUMNS, SETUP_USAGE, saveBusinessFoundation, tidySetupText, wrapSetupText } from "./setupSaves";

export { wrapSetupText, SETUP_COLUMNS };

export const AI_WARNING =
  "Before Arturo suggests anything. What you type here is sent to the AI model set up for Arturo. If that is an outside service, it leaves this computer. Leave out names, private details and confidential work of the people you work for.";

type SetupState =
  | { readonly stage: "confirm-another"; readonly existingNames: readonly string[] }
  | { readonly stage: "name" }
  | { readonly stage: "mission"; readonly name: string; readonly enterpriseId?: string }
  | { readonly stage: "who"; readonly enterpriseId: string; readonly name: string }
  | { readonly stage: "owner-name"; readonly enterpriseId: string; readonly name: string; readonly defaultOwner?: string }
  | { readonly stage: "owner-email"; readonly enterpriseId: string; readonly name: string; readonly owner: string }
  | { readonly stage: "owner-password"; readonly enterpriseId: string; readonly name: string; readonly owner: string; readonly email?: string }
  | { readonly stage: "owner-password-again"; readonly enterpriseId: string; readonly name: string; readonly owner: string; readonly password: string; readonly email?: string }
  | { readonly stage: "warning"; readonly enterpriseId: string; readonly as: string; readonly lastProvider?: string }
  | { readonly stage: "suggest"; readonly enterpriseId: string; readonly as: string; readonly recommendations: readonly BusinessFunctionRecommendation[]; readonly index: number }
  | { readonly stage: "mark"; readonly enterpriseId: string; readonly as: string; readonly recommendations: readonly BusinessFunctionRecommendation[]; readonly index: number; readonly chosen: BusinessFunctionRecommendation }
  | { readonly stage: "own-name"; readonly enterpriseId: string; readonly as: string }
  | { readonly stage: "own-objective"; readonly enterpriseId: string; readonly as: string; readonly label: string }
  | { readonly stage: "own-mark"; readonly enterpriseId: string; readonly as: string; readonly label: string; readonly objective: string }
  | { readonly stage: "staff-next"; readonly enterpriseId: string }
  | { readonly stage: "first-task"; readonly enterpriseId: string; readonly as: string }
  | { readonly stage: "first-task-write"; readonly enterpriseId: string; readonly as: string; readonly functionLabel: string };

let pending: SetupState | undefined;
let lastWarningProvider: string | undefined;
let defaultOwnerOverride: string | null | undefined;

/** Test hook to control OS user full-name detection deterministically. */
export function setDefaultOwnerNameForTests(name: string | null | undefined): void {
  defaultOwnerOverride = name;
}

/** Detects a sensible display name for the current operator ("me"). SIDE EFFECT: Reads OS user metadata. */
export function detectDefaultOwnerName(): string | undefined {
  if (defaultOwnerOverride !== undefined) {
    return defaultOwnerOverride ?? undefined;
  }
  try {
    const fullName = execFileSync("id", ["-F"], { encoding: "utf8", timeout: 500, stdio: ["ignore", "pipe", "ignore"] }).trim();
    if (fullName && !/^(?:root|nobody|system)$/i.test(fullName)) {
      return fullName;
    }
  } catch {
    // Fall back to os.userInfo below.
  }
  try {
    const username = os.userInfo().username.trim();
    if (username && !/^(?:root|nobody|system)$/i.test(username)) {
      return username;
    }
  } catch {
    // No OS user info available.
  }
  return undefined;
}

export function isSetupFlowActive(): boolean {
  return pending !== undefined || isStaffStepActive();
}

/** Whether the next line is the owner's password, so the terminal hides it. */
export function isSetupOwnerPasswordSecret(): boolean {
  return pending?.stage === "owner-password" || pending?.stage === "owner-password-again";
}

export function setupFlowHasSavedEnterprise(): boolean {
  return Boolean(pending && "enterpriseId" in pending && pending.enterpriseId);
}

/** /setup, and bare /enterprise, continue the same guided route rather than abandoning it. */
export function commandContinuesSetup(command: string, args: readonly string[]): boolean {
  return command === "/setup" || (command === "/enterprise" && args.length === 0);
}

export function clearSetupFlow(): void {
  pending = undefined;
  clearStaffStep();
}

function modelProvider(): string | undefined {
  try {
    const resolved = resolveConfiguredProvider();
    return resolved.provider || undefined;
  } catch {
    return undefined;
  }
}

const SETUP_QUIT_HINT = "(Esc to leave setup)";
const SETUP_NAV_HINT = '(Type "back" for previous step · Esc to leave setup)';

function entry(
  step: 1 | 2 | 3 | 4,
  label: string,
  body: string,
  options: { readonly showBack?: boolean; readonly showFooter?: boolean } = {}
): WorkStreamEntry {
  const showFooter = options.showFooter ?? true;
  const footer = showFooter
    ? `\n\n${options.showBack === false ? SETUP_QUIT_HINT : SETUP_NAV_HINT}`
    : "";
  const heading = label ? `${label}\n\n` : "";
  return {
    actor: "Arturo",
    label: `Step ${step} of 4`,
    body: wrapSetupText(`${heading}${body}${footer}`),
  };
}

function cancelled(alreadySaved = false): readonly WorkStreamEntry[] {
  pending = undefined;
  clearStaffStep();
  return [{
    actor: "Arturo",
    label: "Left setup",
    body: alreadySaved
      ? "Left setup. What you already saved is kept — type /setup anytime to continue."
      : "Left setup. Nothing was changed.",
  }];
}

function isQuit(reply: string): boolean {
  const value = reply.trim().toLowerCase();
  return value === "q" || value === "quit" || value === "cancel";
}

function isBack(reply: string): boolean {
  const value = reply.trim().toLowerCase();
  return value === "b" || value === "back";
}

function askName(preface?: string): readonly WorkStreamEntry[] {
  pending = { stage: "name" };
  const question = "What is the business called?";
  return [entry(1, "", preface ? `${preface}\n\n${question}` : question, { showBack: false })];
}

function askMission(name: string, enterpriseId?: string, preface?: string): readonly WorkStreamEntry[] {
  pending = { stage: "mission", name, enterpriseId };
  const question = `In one sentence, what does ${name} exist to do?`;
  return [entry(1, "", preface ? `${preface}\n\n${question}` : question)];
}

function askWho(enterpriseId: string, name: string): readonly WorkStreamEntry[] {
  pending = { stage: "who", enterpriseId, name };
  return [entry(1, "", "What should Arturo call you?")];
}

function askOwnerName(enterpriseId: string, name: string, preface?: string): readonly WorkStreamEntry[] {
  const defaultOwner = detectDefaultOwnerName();
  pending = { stage: "owner-name", enterpriseId, name, ...(defaultOwner ? { defaultOwner } : {}) };
  const question = defaultOwner
    ? `Who owns this business? Press Enter for ${defaultOwner}, or type another name.`
    : "Who owns this business? Type your name.";
  return [entry(1, "", preface ? `${preface}\n\n${question}` : question)];
}

function askOwnerEmail(enterpriseId: string, name: string, owner: string, preface?: string): readonly WorkStreamEntry[] {
  pending = { stage: "owner-email", enterpriseId, name, owner };
  const possessive = owner.endsWith("s") || owner.endsWith("S") ? `${owner}'` : `${owner}'s`;
  const question = `What is ${possessive} email? (Optional, for password recovery — press Enter or type skip.)`;
  return [entry(1, "", preface ? `${preface}\n\n${question}` : question)];
}

function askOwnerPassword(enterpriseId: string, name: string, owner: string, email?: string, preface?: string): readonly WorkStreamEntry[] {
  pending = { stage: "owner-password", enterpriseId, name, owner, ...(email ? { email } : {}) };
  const question = "Enter a password (at least 8 characters, hidden as you type).";
  return [entry(1, "", preface ? `${preface}\n\n${question}` : question)];
}

function askOwnerPasswordAgain(enterpriseId: string, name: string, owner: string, password: string, email?: string, preface?: string): readonly WorkStreamEntry[] {
  pending = { stage: "owner-password-again", enterpriseId, name, owner, password, ...(email ? { email } : {}) };
  const question = "Enter the same password again to confirm.";
  return [entry(1, "", preface ? `${preface}\n\n${question}` : question)];
}

function ownerAlreadySet(enterpriseId: string): string | undefined {
  const owners = ownersOnRecord(enterpriseId);
  return owners[0];
}

/** Writes the owner, optional email and password atomically, only after both copies of the password match. */
function recordSetupOwner(enterpriseId: string, ownerName: string, password: string, email?: string): { readonly error?: string; readonly recoveryCode?: string } {
  const owner = tidySetupText(ownerName);
  if (!owner) return { error: "Say who the owner is." };
  if (owner.length > MAX_SETUP_NAME) return { error: `Keep the name under ${MAX_SETUP_NAME} characters.` };
  const problem = passwordProblem(password);
  if (problem) return { error: problem };
  const existing = getWorker(owner);
  if (existing && (existing.kind !== "human" || (getWorkerOwnership(owner) && getWorkerOwnership(owner)?.enterpriseId !== enterpriseId))) {
    return { error: `The name ${owner} is already used in Arturo. Use your full name, or a slightly different one.` };
  }
  if (existing && !isApprovalCapableMode(existing.humanMode)) {
    return { error: `The name ${owner} is already used in Arturo by someone who cannot sign off work. Use your full name, or a slightly different one.` };
  }
  class SetupOwnerRollback extends Error {
    constructor(readonly errorMessage: string) {
      super(errorMessage);
    }
  }
  let addedWorker = false;
  try {
    const outcome = runtimeDb.transaction(() => {
      if (!existing) {
        addWorker(createHumanWorker(owner, "guardian"));
        addedWorker = true;
      }
      if (!getWorkerOwnership(owner) || getWorkerOwnership(owner)?.enterpriseId !== enterpriseId) {
        assignWorkerOwnership({ workerName: owner, enterpriseId });
      }
      const designated = designateOwner({ enterpriseId, owner });
      if ("refused" in designated) throw new SetupOwnerRollback(designated.refused);
      const saved = setOwnerPasswordAtTerminal({ enterpriseId, owner, password });
      if ("refused" in saved) throw new SetupOwnerRollback(saved.refused);
      const granted = setSignOffRight({ enterpriseId, person: owner, canSignOff: true, actor: undefined });
      if ("refused" in granted) throw new SetupOwnerRollback(granted.refused);
      if (email) {
        const recorded = recordOwnerEmail({ enterpriseId, address: email });
        if ("refused" in recorded) throw new SetupOwnerRollback(recorded.refused);
      }
      const issued = saved.recoveryCode ? { code: saved.recoveryCode } : issueOwnerRecoveryCodeIfNeeded({ enterpriseId });
      if (issued && "refused" in issued) throw new SetupOwnerRollback(issued.refused);
      return { ...(issued && "code" in issued ? { recoveryCode: issued.code } : {}) };
    })();
    if (isInteractiveSession() && !isBotSessionActive()) {
      const signed = signIn({ name: owner, password, from: "setup" });
      if ("token" in signed) {
        activateTerminalSessionToken(signed.token);
      }
    }
    return outcome;
  } catch (error) {
    if (addedWorker) removeWorker(owner);
    if (error instanceof SetupOwnerRollback) return { error: error.errorMessage };
    throw error;
  }
}

function afterOwnerSet(enterpriseId: string, name: string, owner: string, recoveryCode?: string): Promise<readonly WorkStreamEntry[]> | readonly WorkStreamEntry[] {
  const shown = recoveryCode ? [entry(1, "Recovery code", recoveryCodeShownOnce(recoveryCode))] : [];
  const step = firstMissingSetupStep(enterpriseId);
  if (step === 3) {
    const next = staffNext(enterpriseId, owner);
    return next instanceof Promise ? next.then((entries) => [...shown, ...entries]) : [...shown, ...next];
  }
  return [...shown, ...askWarning(enterpriseId, owner)];
}

function warningBody(): string {
  const provider = modelProvider();
  const isLocal = !provider || provider.toLowerCase() === "ollama";
  const intro = isLocal
    ? `Arturo will use your local model (${provider ?? "ollama"}) to suggest Business Functions. Nothing leaves this computer.`
    : `Arturo will send your business name and mission to ${provider} to suggest Business Functions. Leave out private or client details.`;
  return [intro, "", "1  Continue", "2  Switch model"].join("\n");
}

function askWarning(enterpriseId: string, as: string): readonly WorkStreamEntry[] {
  const provider = modelProvider();
  pending = { stage: "warning", enterpriseId, as, lastProvider: provider };
  lastWarningProvider = provider;
  return [entry(2, "", warningBody())];
}

function needsWarningAgain(asOf?: string): boolean {
  const provider = modelProvider();
  return provider !== lastWarningProvider || provider !== asOf;
}

async function startSuggestions(enterpriseId: string, as: string): Promise<readonly WorkStreamEntry[]> {
  const enterprise = getEnterprise(enterpriseId);
  if (!enterprise) {
    pending = undefined;
    return [{ actor: "Arturo", label: "Setup", body: "That business is no longer set up." }];
  }
  try {
    const result = await createNextGuidanceResultForEnterprise(enterprise);
    const recommendations = result.recommendations;
    if (recommendations.length === 0) return askOwnName(enterpriseId, as, "Arturo has no Functions to suggest. Name one to add.");
    pending = { stage: "suggest", enterpriseId, as, recommendations, index: 0 };
    return [suggestEntry(enterpriseId, recommendations, 0)];
  } catch {
    return askOwnName(enterpriseId, as, "Arturo could not suggest Functions just now. Name one to add.");
  }
}

function suggestEntry(
  enterpriseId: string,
  recommendations: readonly BusinessFunctionRecommendation[],
  index: number
): WorkStreamEntry {
  const rec = recommendations[index]!;
  const isFirst = index === 0 && listBusinessFunctionDefinitionsByEnterprise(enterpriseId).length === 0;
  const body = [
    ...(isFirst
      ? ["A Business Function is an ongoing area of work your business needs done, not a one-off task.", ""]
      : []),
    `${rec.name}`,
    rec.objective,
    rec.reason ? rec.reason : "",
    "",
    "1  Keep it",
    "2  Leave it out",
    `Suggestion ${index + 1} of ${recommendations.length}.`,
  ].filter((line, i, all) => line !== "" || (i > 0 && all[i - 1] !== "")).join("\n");
  return entry(2, isFirst ? "Add your first Business Function." : "", body);
}

function offerFitsLocked(label: string, objective: string): boolean {
  const text = `${label} ${objective}`.toLowerCase();
  return (FIXED_LOCKED_WORK_TYPES as readonly string[]).some((type) => text.includes(type.replace(/-/g, " ")) || text.includes(type));
}

function askMark(state: Extract<SetupState, { stage: "suggest" }>, chosen: BusinessFunctionRecommendation): readonly WorkStreamEntry[] {
  pending = { stage: "mark", enterpriseId: state.enterpriseId, as: state.as, recommendations: state.recommendations, index: state.index, chosen };
  const note = offerFitsLocked(chosen.name, chosen.objective)
    ? ["This may fit a locked work type. The choice is yours.", ""]
    : [];
  return [entry(2, `Permissions for ${chosen.name}.`, [
    ...note,
    "1  AI allowed",
    "2  People only (no AI)",
    "3  Locked (sensitive — never sent to AI)",
  ].join("\n"))];
}

function askOwnName(enterpriseId: string, as: string, preface?: string): readonly WorkStreamEntry[] {
  pending = { stage: "own-name", enterpriseId, as };
  return [entry(2, "Add a Business Function.", preface ? `${preface}\n\nWhat should this Function be called?` : "What should this Function be called?")];
}

function askOwnObjective(enterpriseId: string, as: string, label: string): readonly WorkStreamEntry[] {
  pending = { stage: "own-objective", enterpriseId, as, label };
  return [entry(2, `${label}.`, "In one sentence, what should this Function keep doing?")];
}

function askOwnMark(enterpriseId: string, as: string, label: string, objective: string): readonly WorkStreamEntry[] {
  pending = { stage: "own-mark", enterpriseId, as, label, objective };
  const note = offerFitsLocked(label, objective)
    ? ["This may fit a locked work type. The choice is yours.", ""]
    : [];
  return [entry(2, `Permissions for ${label}.`, [
    ...note,
    "1  AI allowed",
    "2  People only (no AI)",
    "3  Locked (sensitive — never sent to AI)",
  ].join("\n"))];
}

function saveFunction(enterpriseId: string, as: string, label: string, objective: string, mark?: FunctionMarkValue): string | undefined {
  const enterprise = getEnterprise(enterpriseId);
  if (!enterprise) return "That business is no longer set up.";
  const created = createEnterpriseFunction({ enterprise, label, objective });
  if (!created.created) return created.message;
  if (mark) {
    const marked = setFunctionMark({ functionId: created.definition.id, mark, actor: undefined, as });
    if ("refused" in marked) return marked.refused;
  }
  return undefined;
}

function staffNext(enterpriseId: string, as?: string): readonly WorkStreamEntry[] {
  pending = { stage: "staff-next", enterpriseId };
  return startStaffStep(enterpriseId, as);
}

function continueAfterChoice(enterpriseId: string, as: string, recommendations?: readonly BusinessFunctionRecommendation[], index?: number): readonly WorkStreamEntry[] {
  if (recommendations && index !== undefined && index + 1 < recommendations.length) {
    pending = { stage: "suggest", enterpriseId, as, recommendations, index: index + 1 };
    return [suggestEntry(enterpriseId, recommendations, index + 1)];
  }
  const count = listBusinessFunctionDefinitionsByEnterprise(enterpriseId).length;
  if (count === 0) return askOwnName(enterpriseId, as, "The step needs at least one Function.");
  return staffNext(enterpriseId, as);
}

function askFirstTask(enterpriseId: string, as: string): readonly WorkStreamEntry[] {
  pending = { stage: "first-task", enterpriseId, as };
  const outputDir = resolveTaskOutputDirectory();
  return [entry(4, "Put your team to work.", [
    "1  Write your first Task now",
    "2  Have Arturo suggest Tasks",
    "3  Finish setup for now",
    "",
    `Completed AI outputs are saved to:\n${outputDir}`,
  ].join("\n"), { showBack: false })];
}

/**
 * Starts or resumes the /setup route. /enterprise with no arguments is an
 * alias for this function.
 *
 * SIDE EFFECT: May start a guided menu. Does not write until the person answers.
 */
export async function startSetupFlow(): Promise<readonly WorkStreamEntry[]> {
  const incomplete = firstIncompleteEnterprise();
  if (!incomplete) {
    const existing = listEnterprises();
    if (existing.length > 0) {
      const names = existing.map((one) => one.name);
      pending = { stage: "confirm-another", existingNames: names };
      const listLabel = names.join(", ");
      return [
        entry(
          1,
          "Business already set up",
          [
            `${listLabel} ${names.length === 1 ? "is" : "are"} already set up.`,
            "",
            "Do you want to add another business?",
            "1  Yes, add another business",
            "2  No, keep what I have",
          ].join("\n"),
          { showBack: false }
        ),
      ];
    }
    return askName();
  }
  const { enterprise, step } = incomplete;
  if (step === 1) {
    if (missionIsEmpty(enterprise)) return askMission(enterprise.name, enterprise.id);
    if (!ownerAlreadySet(enterprise.id)) return askOwnerName(enterprise.id, enterprise.name);
    return askName();
  }
  if (step === 2) {
    const owner = ownerAlreadySet(enterprise.id);
    if (!owner) return askOwnerName(enterprise.id, enterprise.name);
    return askWarning(enterprise.id, owner);
  }
  return staffNext(enterprise.id);
}

function missionIsEmpty(enterprise: { mission?: string }): boolean {
  return tidySetupText(enterprise.mission).length === 0;
}

/**
 * Non-interactive /setup with flags: reuses the retired save helper and
 * refuses to call setup finished, naming the next missing step.
 */
export function runSetupScript(args: readonly string[]): readonly WorkStreamEntry[] {
  const name = tidySetupText(positional(args, ["--owner", "--about", "--mission"]).join(" "));
  const owner = tidySetupText(flagValue(args, "--owner"));
  const about = tidySetupText(flagValue(args, "--about") ?? flagValue(args, "--mission"));
  const outcome = saveBusinessFoundation({ name, owner, about });
  if (!outcome.created) {
    return [{ actor: "Arturo", label: "Setup", body: outcome.message }];
  }
  const step = firstMissingSetupStep(outcome.enterpriseId!);
  const next = step === 1 ? "the mission (step 1 of 4)" : step === 2 ? "the Functions (step 2 of 4)" : "the staff step (step 3 of 4)";
  return [{
    actor: "Arturo",
    label: "Setup",
    body: `${name} is started, run by ${owner}. Setup is not finished. Next: ${next}. Type /setup to continue.`,
  }];
}

function flagValue(args: readonly string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  if (index >= 0) return args[index + 1];
  return args.find((arg) => arg.startsWith(`${flag}=`))?.slice(flag.length + 1);
}

function positional(args: readonly string[], valued: readonly string[]): string[] {
  const rest: string[] = [];
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (valued.includes(arg)) { index += 1; continue; }
    if (valued.some((flag) => arg.startsWith(`${flag}=`))) continue;
    rest.push(arg);
  }
  return rest;
}

/**
 * Handles a reply to the active /setup flow.
 * SIDE EFFECT: May write an Enterprise, Function or mark.
 */
export async function replyToSetup(reply: string): Promise<readonly WorkStreamEntry[]> {
  if (!pending) return [];
  const trimmed = reply.trim();
  if (isQuit(trimmed)) {
    const alreadySaved = "enterpriseId" in pending && Boolean(pending.enterpriseId);
    return cancelled(alreadySaved);
  }
  const state = pending;

  if (state.stage === "confirm-another") {
    const lower = trimmed.toLowerCase();
    if (lower === "1" || lower === "yes" || lower === "y") {
      return askName();
    }
    if (lower === "2" || lower === "no" || lower === "n" || isBack(trimmed)) {
      pending = undefined;
      return [{ actor: "Arturo", label: "Setup", body: "Kept your existing business. Run /overview to see where things stand." }];
    }
    return [
      entry(
        1,
        "Business already set up",
        [
          `Please reply 1 (yes, add another business) or 2 (no, keep ${state.existingNames.join(", ")}).`,
          "",
          "1  Yes, add another business",
          "2  No, keep what I have",
        ].join("\n"),
        { showBack: false }
      ),
    ];
  }

  if (state.stage === "name") {
    if (isBack(trimmed)) return cancelled(false);
    const name = tidySetupText(trimmed);
    if (!name) return askName();
    if (name.length > MAX_SETUP_NAME) return askName(`Keep the business name under ${MAX_SETUP_NAME} characters.`);
    if (getEnterpriseByName(name)) return askName(`A business called ${name} is already set up. Choose a different name.`);
    return askMission(name);
  }

  if (state.stage === "mission") {
    if (isBack(trimmed)) return state.enterpriseId ? await startSetupFlow() : askName();
    const mission = tidySetupText(trimmed);
    if (!mission) return askMission(state.name, state.enterpriseId);
    if (mission.length > MAX_SETUP_MISSION) {
      return askMission(state.name, state.enterpriseId, `Keep the mission under ${MAX_SETUP_MISSION} characters.`);
    }
    if (state.enterpriseId) {
      updateEnterpriseMission(state.enterpriseId, mission);
      const owner = ownerAlreadySet(state.enterpriseId);
      return owner ? afterOwnerSet(state.enterpriseId, state.name, owner) : askOwnerName(state.enterpriseId, state.name);
    }
    // Save only once the name has passed the duplicate check again.
    if (getEnterpriseByName(state.name)) {
      return askName(`A business called ${state.name} is already set up. Choose a different name.`);
    }
    const enterprise = createAndSaveEnterprise({ name: state.name, mission });
    return askOwnerName(enterprise.id, state.name);
  }

  if (state.stage === "owner-name") {
    if (isBack(trimmed)) return askMission(state.name, state.enterpriseId);
    const wantsSelf = !trimmed || /^(?:me|myself)$/i.test(trimmed);
    const owner = wantsSelf ? (state.defaultOwner ?? "") : tidySetupText(trimmed);
    if (!owner) return askOwnerName(state.enterpriseId, state.name, "What name should Arturo use for you?");
    if (owner.length > MAX_SETUP_NAME) return askOwnerName(state.enterpriseId, state.name, `Keep the name under ${MAX_SETUP_NAME} characters.`);
    return askOwnerEmail(state.enterpriseId, state.name, owner);
  }

  if (state.stage === "owner-email") {
    if (isBack(trimmed)) return askOwnerName(state.enterpriseId, state.name);
    if (!trimmed || /^skip$/i.test(trimmed)) return askOwnerPassword(state.enterpriseId, state.name, state.owner);
    const problem = emailProblem(trimmed);
    if (problem) return askOwnerEmail(state.enterpriseId, state.name, state.owner, problem);
    return askOwnerPassword(state.enterpriseId, state.name, state.owner, trimmed);
  }

  if (state.stage === "owner-password") {
    if (isBack(trimmed)) return askOwnerEmail(state.enterpriseId, state.name, state.owner);
    const problem = passwordProblem(trimmed);
    if (problem) return askOwnerPassword(state.enterpriseId, state.name, state.owner, state.email, problem);
    return askOwnerPasswordAgain(state.enterpriseId, state.name, state.owner, trimmed, state.email);
  }

  if (state.stage === "owner-password-again") {
    if (isBack(trimmed)) return askOwnerPassword(state.enterpriseId, state.name, state.owner, state.email);
    if (!trimmed) return askOwnerPasswordAgain(state.enterpriseId, state.name, state.owner, state.password, state.email, "Type the same password again to confirm, or type b to go back.");
    if (trimmed !== state.password) return askOwnerPassword(state.enterpriseId, state.name, state.owner, state.email, "Those passwords did not match.");
    const recorded = recordSetupOwner(state.enterpriseId, state.owner, state.password, state.email);
    if (recorded.error) return askOwnerName(state.enterpriseId, state.name, recorded.error);
    pending = undefined;
    return afterOwnerSet(state.enterpriseId, state.name, tidySetupText(state.owner), recorded.recoveryCode);
  }

  if (state.stage === "who") {
    if (isBack(trimmed)) return askMission(state.name, state.enterpriseId);
    const as = tidySetupText(trimmed);
    if (!as) return askWho(state.enterpriseId, state.name);
    if (as.length > MAX_SETUP_NAME) return askWho(state.enterpriseId, state.name);
    const step = firstMissingSetupStep(state.enterpriseId);
    if (step === 3) return staffNext(state.enterpriseId, as);
    return askWarning(state.enterpriseId, as);
  }

  if (state.stage === "warning") {
    if (isBack(trimmed)) return askWho(state.enterpriseId, getEnterprise(state.enterpriseId)?.name ?? "");
    if (trimmed === "1") return startSuggestions(state.enterpriseId, state.as);
    if (trimmed === "2") {
      pending = undefined;
      const modelEntries = await handleUiModelCommand();
      return [
        ...modelEntries,
        { actor: "Arturo", label: "Setup paused", body: "Once you pick a model, type /setup to pick up right back at Step 2." },
      ];
    }
    return [
      entry(
        2,
        "",
        `Please reply 1 (Continue) or 2 (Switch model).\n\n${warningBody()}`
      ),
    ];
  }

  if (state.stage === "suggest") {
    if (isBack(trimmed)) return askWarning(state.enterpriseId, state.as);
    if (trimmed === "1") return askMark(state, state.recommendations[state.index]!);
    if (trimmed === "2") return continueAfterChoice(state.enterpriseId, state.as, state.recommendations, state.index);
    const current = suggestEntry(state.enterpriseId, state.recommendations, state.index);
    return [{ ...current, body: `Please reply 1 (Add) or 2 (Skip).\n\n${current.body}` }];
  }

  if (state.stage === "mark") {
    if (isBack(trimmed)) {
      pending = { stage: "suggest", enterpriseId: state.enterpriseId, as: state.as, recommendations: state.recommendations, index: state.index };
      return [suggestEntry(state.enterpriseId, state.recommendations, state.index)];
    }
    const mark = parseMark(trimmed);
    if (mark === "invalid") {
      const retry = askMark({ ...state, stage: "suggest" }, state.chosen);
      return [{ ...retry[0]!, body: `Please reply with a number (1, 2, or 3).\n\n${retry[0]!.body}` }];
    }
    const error = saveFunction(state.enterpriseId, state.as, state.chosen.name, state.chosen.objective, mark === "none" ? undefined : mark);
    if (error) return [entry(2, "Business Function", error)];
    return continueAfterChoice(state.enterpriseId, state.as, state.recommendations, state.index);
  }

  if (state.stage === "own-name") {
    if (isBack(trimmed)) return askWarning(state.enterpriseId, state.as);
    const label = tidySetupText(trimmed);
    if (!label) return askOwnName(state.enterpriseId, state.as);
    return askOwnObjective(state.enterpriseId, state.as, label);
  }

  if (state.stage === "own-objective") {
    if (isBack(trimmed)) return askOwnName(state.enterpriseId, state.as);
    const objective = tidySetupText(trimmed);
    if (!objective) return askOwnObjective(state.enterpriseId, state.as, state.label);
    return askOwnMark(state.enterpriseId, state.as, state.label, objective);
  }

  if (state.stage === "own-mark") {
    if (isBack(trimmed)) return askOwnObjective(state.enterpriseId, state.as, state.label);
    const mark = parseMark(trimmed);
    if (mark === "invalid") {
      const retry = askOwnMark(state.enterpriseId, state.as, state.label, state.objective);
      return [{ ...retry[0]!, body: `Please reply with a number (1, 2, or 3).\n\n${retry[0]!.body}` }];
    }
    const error = saveFunction(state.enterpriseId, state.as, state.label, state.objective, mark === "none" ? undefined : mark);
    if (error) return [entry(2, "Add a Business Function.", error)];
    const count = listBusinessFunctionDefinitionsByEnterprise(state.enterpriseId).length;
    if (count === 0) return askOwnName(state.enterpriseId, state.as, "The step needs at least one Function.");
    return staffNext(state.enterpriseId, state.as);
  }

  if (state.stage === "staff-next") {
    const result = replyToStaffStep(trimmed);
    if ("back" in result) {
      return askWho(state.enterpriseId, getEnterprise(state.enterpriseId)?.name ?? "");
    }
    if (!isStaffStepActive()) {
      if (!refuseStaffNotReady(state.enterpriseId)) {
        const owner = ownerAlreadySet(state.enterpriseId) ?? "the owner";
        return [...result, ...askFirstTask(state.enterpriseId, owner)];
      }
      pending = undefined;
    }
    return result;
  }

  if (state.stage === "first-task") {
    const enterprise = getEnterprise(state.enterpriseId);
    const functions = listBusinessFunctionDefinitionsByEnterprise(state.enterpriseId);
    const firstFunction = functions[0];
    if (trimmed === "1") {
      if (!firstFunction) {
        pending = undefined;
        return [{ actor: "Arturo", label: "Setup complete", body: "Run /task create \"<what to do>\" whenever you're ready." }];
      }
      pending = { stage: "first-task-write", enterpriseId: state.enterpriseId, as: state.as, functionLabel: firstFunction.label };
      return [entry(4, "", `What would you like ${firstFunction.label} to work on first? (Describe it in plain English — no /task needed.)`)];
    }
    if (trimmed === "2") {
      pending = undefined;
      const suggested = await handleUiSuggestCommand(firstFunction?.label, enterprise?.name);
      return [suggested];
    }
    if (trimmed === "3") {
      pending = undefined;
      const outputDir = resolveTaskOutputDirectory();
      return [{
        actor: "Arturo",
        label: "Setup complete",
        body: [
          "You're ready to go. Useful next commands:",
          '  /task "<what to do>"                  — Arturo picks the right Function & AI worker',
          '  /task "<what to do>" --every hourly   — run automatically every hour (or daily)',
          "  /tasks                                — check progress and read finished work",
          "",
          `Completed AI outputs are saved to: ${outputDir}`,
        ].join("\n"),
      }];
    }
    const retry = askFirstTask(state.enterpriseId, state.as);
    return [{ ...retry[0]!, body: `Please reply with 1, 2, or 3.\n\n${retry[0]!.body}` }];
  }

  if (state.stage === "first-task-write") {
    if (isBack(trimmed)) return askFirstTask(state.enterpriseId, state.as);
    const taskText = tidySetupText(trimmed);
    if (!taskText) return [entry(4, "", `What would you like ${state.functionLabel} to work on first?`)];
    const enterprise = getEnterprise(state.enterpriseId);
    pending = undefined;
    const args = [
      taskText,
      "--function",
      state.functionLabel,
      "--type",
      "general",
      ...(enterprise ? ["--enterprise", enterprise.name] : []),
    ];
    const created = captureUiCommandOutput("Task created", () => handleTaskCreateCommand(args));
    const outputDir = resolveTaskOutputDirectory();
    return [
      created,
      {
        actor: "Arturo",
        label: "Next steps",
        body: [
          "Check /approvals if this first Task needs your one-time go-ahead, then /tasks to follow progress.",
          `Finished AI outputs are saved to: ${outputDir}`,
          "Want this to run automatically every day or week? Type /help schedule.",
        ].join("\n"),
      },
    ];
  }

  return cancelled(false);
}

function parseMark(reply: string): FunctionMarkValue | "none" | "invalid" {
  const value = reply.trim();
  if (value === "1") return "ai-allowed";
  if (value === "2") return "people-only";
  if (value === "3") return "locked";
  return "invalid";
}

export { SETUP_USAGE };

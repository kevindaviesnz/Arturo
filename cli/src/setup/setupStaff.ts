/**
 * The /setup staff step (step 3 of 4): people and AI workers, before any
 * work can start (setup-and-staff final v3).
 *
 * "Just me" sets the sign-off role automatically, through setSignOffRight,
 * including creating the account. Bot mode refuses "Just me" and never
 * registers a signer; if a signer is already in place, the bot names them.
 *
 * A locked or people-only Function is staffed with a signer and no AI
 * worker. Every other Function needs an AI worker plus a signer. There is
 * no way to add an AI worker to a locked or people-only Function.
 *
 * Anything that creates something is a numbered option that names it. A
 * bare "y" or "yes" is never accepted. The summary never says "Staff complete".
 */

import type { WorkStreamEntry } from "../ui/uiState";
import { isInteractiveSession } from "../core/interactivity";
import { addWorker, createHumanWorker, getWorker, registerAiWorker } from "../control/workers";
import { assignWorkerOwnership, getWorkerOwnership } from "../identity/organisationIdentity";
import { listPeople, maySignOff, ownersOnRecord, setSignOffRight } from "../identity/companySignIn";
import { getEnterprise } from "../enterprise/enterpriseStore";
import { listBusinessFunctionDefinitionsByEnterprise } from "../business/businessFunctionDefinitionStore";
import { effectiveFunctionMark, isBlockingFunctionMark } from "../business/functionMark";
import { listStaffingAssignments, saveStaffingAssignment } from "../staffing/staffingStore";
import { setDraftsFor } from "../staffing/draftsFor";
import { businessHasSigner, refuseStaffNotReady } from "../business/staffCheck";
import { MAX_SETUP_NAME, tidySetupText, wrapSetupText } from "./setupSaves";
import { getAiSignOffGrant, getSignOffRuleStanding, recordSetupSignOffAnswer, summariseSignOffRule } from "../business/signOffRules";
import type { AgentArchetype } from "../agents/agentArchetype";

export type StaffBack = { readonly back: true };

type RoleOption = {
  readonly summary: string;
  readonly archetype?: AgentArchetype;
  readonly canSignOff: boolean;
  readonly opensFullList?: boolean;
};

/** Staff-step wording: does not say "approve". Tama also updates the older /add-human-worker list. */
const ROLE_OPTIONS: readonly RoleOption[] = [
  { summary: "Sign off work and give go-aheads. If it's just you, this is you.", archetype: "guardian", canSignOff: true },
  { summary: "Review work before it's delivered (can also sign off work and give go-aheads).", archetype: "reviewer", canSignOff: true },
  { summary: "Just do the tasks they're given (cannot sign off work or give go-aheads).", canSignOff: false },
];

type StaffState =
  | { readonly stage: "just-you"; readonly enterpriseId: string; readonly as?: string }
  | { readonly stage: "just-me-name"; readonly enterpriseId: string }
  | { readonly stage: "just-me-confirm"; readonly enterpriseId: string; readonly name: string }
  | { readonly stage: "person-name"; readonly enterpriseId: string }
  | { readonly stage: "person-role"; readonly enterpriseId: string; readonly name: string }
  | { readonly stage: "person-confirm"; readonly enterpriseId: string; readonly name: string; readonly option: RoleOption }
  | { readonly stage: "people-next"; readonly enterpriseId: string }
  | { readonly stage: "ai-pick"; readonly enterpriseId: string; readonly as: string; readonly functionIds: readonly string[]; readonly index: number; readonly solo?: boolean }
  | { readonly stage: "ai-name"; readonly enterpriseId: string; readonly as: string; readonly functionIds: readonly string[]; readonly index: number; readonly solo?: boolean }
  | { readonly stage: "drafts-ask"; readonly enterpriseId: string; readonly as: string; readonly functionIds: readonly string[]; readonly index: number; readonly worker: string }
  | { readonly stage: "drafts-who"; readonly enterpriseId: string; readonly as: string; readonly functionIds: readonly string[]; readonly index: number; readonly worker: string }
  | { readonly stage: "drafts-signer"; readonly enterpriseId: string; readonly as: string; readonly functionIds: readonly string[]; readonly index: number; readonly worker: string; readonly draftsFor: string }
  | { readonly stage: "who-signs-off"; readonly enterpriseId: string; readonly as: string; readonly functionIds: readonly string[]; readonly index: number };

let pending: StaffState | undefined;

export function isStaffStepActive(): boolean {
  return pending !== undefined;
}

export function isStaffStepAtStart(): boolean {
  return pending?.stage === "just-you";
}

export function clearStaffStep(): void {
  pending = undefined;
}

function entry(label: string, body: string, showFooter = true): WorkStreamEntry {
  const footer = showFooter ? '\n\n(Type "back" for previous step · Esc to leave setup)' : "";
  const heading = label ? `${label}\n\n` : "";
  return {
    actor: "Arturo",
    label: "Step 3 of 4",
    body: wrapSetupText(`${heading}${body}${footer}`),
  };
}

function choice(reply: string, max: number): number | undefined {
  const n = Number(reply.trim());
  return Number.isInteger(n) && n >= 1 && n <= max ? n : undefined;
}

function proposedAiName(label: string): string {
  return `${label} drafter`;
}

function functionsOf(enterpriseId: string) {
  return listBusinessFunctionDefinitionsByEnterprise(enterpriseId);
}

function needsAi(functionId: string): boolean {
  return !isBlockingFunctionMark(effectiveFunctionMark(functionId));
}

function hasAi(functionId: string): boolean {
  return listStaffingAssignments(functionId).some((row) => row.role === "ai" && row.workerName.trim());
}

function functionsNeedingAi(enterpriseId: string): string[] {
  return functionsOf(enterpriseId).filter((row) => needsAi(row.id) && !hasAi(row.id)).map((row) => row.id);
}

/**
 * The terminal staff list: each person's sign-off column is maySignOff
 * (the grant), not Function approvers. This is the Tama staff list.
 *
 * SIDE EFFECT: Reads people and grants.
 */
export function formatStaffList(enterpriseId: string): string {
  const people = listPeople(enterpriseId);
  if (people.length === 0) return "Nobody is on the staff list yet.";
  // Two columns, kept apart (worker sign-off final, story 2).
  const lines = people.map((person) =>
    `${person.name}: Signs off: ${person.canSignOff ? "Yes" : "No"} · Gives go-aheads: ${person.canGiveGoAheads ? "Yes" : "No"}.`);
  // AI workers, with the two columns kept apart (worker sign-off final,
  // story 2): an AI worker never gives go-aheads, and accepts results only
  // with the owner's grant.
  const ai = new Map<string, string[]>();
  for (const definition of functionsOf(enterpriseId)) {
    for (const row of listStaffingAssignments(definition.id)) {
      if (row.role !== "ai" || !row.workerName.trim()) continue;
      const worker = getWorker(row.workerName);
      const granted = worker?.id && getAiSignOffGrant({ functionId: definition.id, workerId: worker.id }) ? [definition.label] : [];
      ai.set(row.workerName, [...(ai.get(row.workerName) ?? []), ...granted]);
    }
  }
  for (const [name, granted] of ai) {
    const signs = granted.length ? `accepts ${granted.join(", ")} results (owner's grant; not a person's sign-off)` : "No (people only)";
    lines.push(`${name} (AI worker): Signs off: ${signs} · Gives go-aheads: No (people only).`);
  }
  return lines.join("\n");
}

/**
 * Plain-words staff summary, never "Staff complete". SIDE EFFECT: Reads staff, marks and grants.
 */
export function formatStaffSummary(enterpriseId: string): string {
  const owners = new Set(ownersOnRecord(enterpriseId).map((name) => name.toLowerCase()));
  const staffPeople = listPeople(enterpriseId).filter((person) => !owners.has(person.name.toLowerCase()));
  const peopleLines = staffPeople.map((person) => {
    const role = person.canSignOff ? "Can sign off" : "Member";
    return `${person.name}: ${role}`;
  });

  const aiNames = new Set<string>();
  const blockedLines: string[] = [];
  for (const definition of functionsOf(enterpriseId)) {
    const mark = effectiveFunctionMark(definition.id);
    const assignments = listStaffingAssignments(definition.id);
    if (isBlockingFunctionMark(mark)) {
      const kind = mark === "locked" ? "locked" : "people only";
      blockedLines.push(`${definition.label}: ${kind}. No AI — there is no way to add an AI worker.`);
      continue;
    }
    for (const row of assignments) {
      if (row.role === "ai" && row.workerName.trim()) {
        aiNames.add(row.workerName.trim());
      }
    }
  }

  const aiBlocks = [...aiNames].map((name) => {
    const workerId = getWorker(name)?.id;
    const canSignOffOwn = Boolean(
      workerId &&
      functionsOf(enterpriseId).some(
        (fn) => Boolean(getAiSignOffGrant({ functionId: fn.id, workerId }))
      )
    );
    return [
      `${name} (AI worker)`,
      `Can sign off own work: ${canSignOffOwn ? "Yes" : "No"}`,
      "Can sign off other's work: No",
    ].join("\n");
  });

  const sections: string[] = [];
  if (peopleLines.length) sections.push(peopleLines.join("\n"));
  if (aiBlocks.length) sections.push(aiBlocks.join("\n\n"));
  if (blockedLines.length) sections.push(blockedLines.join("\n"));
  return sections.join("\n\n");
}

function botRefusal(enterpriseId: string): readonly WorkStreamEntry[] {
  pending = undefined;
  if (businessHasSigner(enterpriseId)) {
    const signer = listPeople(enterpriseId).find((person) => person.canSignOff && person.status !== "suspended");
    return [entry(
      "Bot mode.",
      `The signer is already ${signer?.name ?? "set"}. Bot mode cannot register anyone who can sign off, and it refuses "Just me". Finish staff in an interactive session, or add AI workers with /staff.`,
    )];
  }
  return [entry(
    "Bot mode.",
    'Bot mode cannot register anyone who can sign off, and it refuses "Just me". Set up a signer first, then continue in an interactive session.',
  )];
}

/**
 * Opens the staff step at "Just you?", or names the existing signer in bot mode.
 * SIDE EFFECT: Starts a guided menu. Does not write until the person answers.
 */
export function startStaffStep(enterpriseId: string, as?: string): readonly WorkStreamEntry[] {
  if (ownersOnRecord(enterpriseId).length === 0) {
    return [entry(
      "The owner first.",
      "Setup has to name the owner, and they set a password, before staff can be added. Type /setup to continue. Arturo will not guess the owner from the first person who can sign off.",
    )];
  }
  if (!isInteractiveSession()) return botRefusal(enterpriseId);
  pending = { stage: "just-you", enterpriseId, ...(as ? { as } : {}) };
  return [entry(
    "Just you?",
    [
      "Is it just you, or you and others?",
      "",
      "1  Just me",
      "2  Me and others",
    ].join("\n"),
  )];
}

function askJustMeName(enterpriseId: string): readonly WorkStreamEntry[] {
  pending = { stage: "just-me-name", enterpriseId };
  return [entry("Your name.", "What should Arturo call you?")];
}

function askJustMeConfirm(enterpriseId: string, name: string): readonly WorkStreamEntry[] {
  pending = { stage: "just-me-confirm", enterpriseId, name };
  return [entry(
    "Just you.",
    [
      `You give the go-ahead and sign off yourself, with no second check. Arturo will record ${name} as able to sign off work and give go-aheads.`,
      "An AI worker can accept internal steps if you allow it. You sign off anything that goes to a client.",
      "",
      `1  Continue as ${name}`,
    ].join("\n"),
  )];
}

function registerSigner(enterpriseId: string, name: string): string | undefined {
  const tidy = tidySetupText(name);
  if (!tidy) return "Say what Arturo should call you.";
  if (tidy.length > MAX_SETUP_NAME) return `Keep the name under ${MAX_SETUP_NAME} characters.`;
  const existing = getWorker(tidy);
  if (existing && existing.kind !== "human") return `The name ${tidy} is already used in Arturo. Use your full name, or a slightly different one.`;
  if (existing && getWorkerOwnership(tidy) && getWorkerOwnership(tidy)?.enterpriseId !== enterpriseId) {
    return `The name ${tidy} is already used in Arturo. Use your full name, or a slightly different one.`;
  }
  if (!existing) addWorker(createHumanWorker(tidy, "guardian"));
  if (!getWorkerOwnership(tidy) || getWorkerOwnership(tidy)?.enterpriseId !== enterpriseId) {
    assignWorkerOwnership({ workerName: tidy, enterpriseId });
  }
  const granted = setSignOffRight({ enterpriseId, person: tidy, canSignOff: true, actor: undefined });
  if ("refused" in granted) return granted.refused;
  return undefined;
}

function goToPeopleOrAi(enterpriseId: string, as: string, addAnotherPerson: boolean): readonly WorkStreamEntry[] {
  if (addAnotherPerson) {
    pending = { stage: "person-name", enterpriseId };
    return [entry("A person.", "What is their name? (A name only — Arturo will not ask for an email address.)")];
  }
  return startAiOrSummary(enterpriseId, as);
}

function startAiOrSummary(enterpriseId: string, as: string, solo = false): readonly WorkStreamEntry[] {
  const needed = functionsNeedingAi(enterpriseId);
  if (needed.length === 0) return finishIfReady(enterpriseId, as, !solo, solo);
  pending = { stage: "ai-pick", enterpriseId, as, functionIds: needed, index: 0, ...(solo ? { solo: true } : {}) };
  return [aiPickScreen(enterpriseId, needed, 0)];
}

function aiPickScreen(enterpriseId: string, functionIds: readonly string[], index: number): WorkStreamEntry {
  const definition = functionsOf(enterpriseId).find((row) => row.id === functionIds[index]);
  const label = definition?.label ?? "This Function";
  const proposed = proposedAiName(label);
  const blocked = functionsOf(enterpriseId).filter((row) => isBlockingFunctionMark(effectiveFunctionMark(row.id)));
  const notes = blocked.map((row) => {
    const mark = effectiveFunctionMark(row.id);
    const kind = mark === "locked" ? "locked" : "people only";
    return `${row.label} is ${kind}, so it has no AI worker. A person does the work and signs off. There is no way to add an AI worker to it.`;
  });
  return entry(
    "AI workers.",
    [
      ...notes,
      notes.length ? "" : "",
      `${label} needs an AI worker.`,
      "",
      `1  Add "${proposed}" (AI worker)`,
      "2  I'll name one",
    ].filter((line, i, all) => line !== "" || (i > 0 && all[i - 1] !== "")).join("\n"),
  );
}

function addAiWorker(enterpriseId: string, functionId: string, name: string): string | undefined {
  const tidy = tidySetupText(name);
  if (!tidy) return "Name the AI worker.";
  if (isBlockingFunctionMark(effectiveFunctionMark(functionId))) {
    const definition = functionsOf(enterpriseId).find((row) => row.id === functionId);
    const mark = effectiveFunctionMark(functionId);
    const kind = mark === "locked" ? "locked" : "people only";
    return `${definition?.label ?? "This Function"} is ${kind}, so it cannot have an AI worker. A person does the work and signs off.`;
  }
  const existing = getWorker(tidy);
  if (existing && existing.kind !== "ai") return `The name ${tidy} is already used in Arturo. Choose a different name.`;
  if (!existing) registerAiWorker(tidy, "creator");
  saveStaffingAssignment({ businessFunctionId: functionId, workerName: tidy, role: "ai", rationale: "Added in the staff step." });
  return undefined;
}

function afterAiAdded(enterpriseId: string, as: string, functionIds: readonly string[], index: number, worker: string, solo = false): readonly WorkStreamEntry[] {
  if (solo) {
    return nextAiOrFinish(enterpriseId, as, functionIds, index, true);
  }
  pending = { stage: "drafts-ask", enterpriseId, as, functionIds, index, worker };
  return [entry(
    "Draft review.",
    [
      `Should ${worker}'s drafts be assigned to a specific person to review?`,
      "",
      "1  Yes, assign to a specific person",
      "2  No, anyone who can sign off can review (still governed)",
    ].join("\n"),
  )];
}

function nextAiOrFinish(enterpriseId: string, as: string, functionIds: readonly string[], index: number, solo = false): readonly WorkStreamEntry[] {
  if (index + 1 < functionIds.length) {
    pending = { stage: "ai-pick", enterpriseId, as, functionIds, index: index + 1, ...(solo ? { solo: true } : {}) };
    return [aiPickScreen(enterpriseId, functionIds, index + 1)];
  }
  return finishIfReady(enterpriseId, as, !solo, solo);
}

/**
 * "Who reviews finished <X> work?", once per business function not yet answered
 * in multi-person setup. Nothing is pre-selected; Enter, skip or 3 is
 * "Decide later": only a person until then. A locked or people-only function is
 * not asked: a person must always sign it off.
 */
function whoSignsOffScreen(enterpriseId: string, functionIds: readonly string[], index: number): WorkStreamEntry {
  const definition = functionsOf(enterpriseId).find((row) => row.id === functionIds[index]);
  return entry(
    "Who reviews finished work?",
    [
      `Who may review and sign off finished ${definition?.label ?? "this"} work?`,
      "",
      "1  Only a person (recommended)",
      "2  A person or an AI worker (configured separately later)",
      "3  Decide later (only a person until then)",
      "",
      "Anything released to clients always requires a person's sign-off.",
    ].join("\n"),
  );
}

function unansweredFunctions(enterpriseId: string): string[] {
  return functionsOf(enterpriseId)
    .filter((row) => { const standing = getSignOffRuleStanding(row.id); return standing.state === "undecided" && !standing.always; })
    .map((row) => row.id);
}

function nextWhoSignsOffOrFinish(enterpriseId: string, as: string, functionIds: readonly string[], index: number): readonly WorkStreamEntry[] {
  if (index + 1 < functionIds.length) {
    pending = { stage: "who-signs-off", enterpriseId, as, functionIds, index: index + 1 };
    return [whoSignsOffScreen(enterpriseId, functionIds, index + 1)];
  }
  pending = undefined;
  return finishIfReady(enterpriseId, as, false, false);
}

function finishIfReady(enterpriseId: string, as?: string, ask = true, solo = false): readonly WorkStreamEntry[] {
  pending = undefined;
  if (!solo && ask && isInteractiveSession() && !refuseStaffNotReady(enterpriseId)) {
    const unanswered = unansweredFunctions(enterpriseId);
    if (unanswered.length) {
      const by = as ?? listPeople(enterpriseId).find((person) => person.canSignOff && person.status !== "suspended")?.name ?? "the owner";
      pending = { stage: "who-signs-off", enterpriseId, as: by, functionIds: unanswered, index: 0 };
      return [whoSignsOffScreen(enterpriseId, unanswered, 0)];
    }
  }
  const missing = refuseStaffNotReady(enterpriseId);
  if (missing) {
    return [entry("Staff.", `Staff are not done yet.\n\n${missing}\n\n${formatStaffSummary(enterpriseId)}`)];
  }
  const summary = formatStaffSummary(enterpriseId);
  return [entry("", summary ? `Your team is ready.\n\n${summary}` : "Your team is ready.", false)];
}

function registerPerson(enterpriseId: string, name: string, option: RoleOption): string | undefined {
  const tidy = tidySetupText(name);
  if (!tidy) return "Say their name.";
  if (getWorker(tidy) && getWorker(tidy)?.kind !== "human") return `The name ${tidy} is already used in Arturo.`;
  if (!getWorker(tidy)) addWorker(createHumanWorker(tidy, option.archetype));
  if (!getWorkerOwnership(tidy) || getWorkerOwnership(tidy)?.enterpriseId !== enterpriseId) {
    assignWorkerOwnership({ workerName: tidy, enterpriseId });
  }
  if (option.canSignOff) {
    const granted = setSignOffRight({ enterpriseId, person: tidy, canSignOff: true, actor: undefined });
    if ("refused" in granted) return granted.refused;
  }
  return undefined;
}

/**
 * Handles a reply to the staff step. Returns { back: true } on the first
 * screen so /setup can go back to step 2.
 * SIDE EFFECT: May write a person, a grant, an AI worker, an assignment or a drafts-for permission.
 */
export function replyToStaffStep(reply: string): readonly WorkStreamEntry[] | StaffBack {
  if (!pending) return [];
  const trimmed = reply.trim();
  const yes = ["y", "yes"].includes(trimmed.toLowerCase());

  if (pending.stage === "just-you") {
    if (trimmed.toLowerCase() === "b" || trimmed.toLowerCase() === "back") {
      clearStaffStep();
      return { back: true };
    }
    if (!isInteractiveSession()) return botRefusal(pending.enterpriseId);
    const picked = choice(trimmed, 2);
    if (yes || !picked) return [entry("Just you?", 'Reply 1 for "Just me", or 2 for "Me and others". A bare yes is not accepted.')];
    if (picked === 1) {
      const owner = pending.as ?? ownersOnRecord(pending.enterpriseId)[0];
      if (owner) {
        const problem = registerSigner(pending.enterpriseId, owner);
        if (problem) return [entry("Just you?", problem)];
        return startAiOrSummary(pending.enterpriseId, owner, true);
      }
      return askJustMeName(pending.enterpriseId);
    }
    pending = { stage: "person-name", enterpriseId: pending.enterpriseId };
    return [entry("A person.", "What is their name? (A name only — Arturo will not ask for an email address.)")];
  }

  if (pending.stage === "just-me-name") {
    const name = tidySetupText(trimmed);
    if (!name) return askJustMeName(pending.enterpriseId);
    return askJustMeConfirm(pending.enterpriseId, name);
  }

  if (pending.stage === "just-me-confirm") {
    if (yes || choice(trimmed, 1) !== 1) {
      return [entry("Just you.", `Reply 1 to continue as ${pending.name}. A bare yes is not accepted.`)];
    }
    if (!isInteractiveSession()) return botRefusal(pending.enterpriseId);
    const problem = registerSigner(pending.enterpriseId, pending.name);
    if (problem) return [entry("Just you.", problem)];
    return startAiOrSummary(pending.enterpriseId, pending.name, true);
  }

  if (pending.stage === "person-name") {
    const name = tidySetupText(trimmed);
    if (!name) return [entry("A person.", "What is their name?")];
    pending = { stage: "person-role", enterpriseId: pending.enterpriseId, name };
    return [entry(
      "Their role.",
      [
        `What does ${name} do? Each option says whether they can give go-aheads and sign off.`,
        "",
        ...ROLE_OPTIONS.map((option, index) => `${index + 1}  ${option.summary}`),
      ].join("\n"),
    )];
  }

  if (pending.stage === "person-role") {
    const picked = choice(trimmed, ROLE_OPTIONS.length);
    if (!picked) return [entry("Their role.", `Reply with a number from 1 to ${ROLE_OPTIONS.length}.`)];
    const option = ROLE_OPTIONS[picked - 1]!;
    pending = { stage: "person-confirm", enterpriseId: pending.enterpriseId, name: pending.name, option };
    const right = option.canSignOff
      ? `${pending.name} will be able to sign off work and give go-aheads.`
      : `${pending.name} will not be able to sign off work or give go-aheads.`;
    return [entry(
      "Confirm.",
      [
        right,
        "",
        `1  Add ${pending.name}`,
      ].join("\n"),
    )];
  }

  if (pending.stage === "person-confirm") {
    if (yes || choice(trimmed, 1) !== 1) {
      return [entry("Confirm.", `Reply 1 to add ${pending.name}. A bare yes is not accepted.`)];
    }
    const problem = registerPerson(pending.enterpriseId, pending.name, pending.option);
    if (problem) return [entry("A person.", problem)];
    const added = pending.name;
    pending = { stage: "people-next", enterpriseId: pending.enterpriseId };
    return [entry(
      "People.",
      [
        `${added} is on the staff list.`,
        "",
        "1  Add another person",
        "2  Next: AI workers",
      ].join("\n"),
    )];
  }

  if (pending.stage === "people-next") {
    const picked = choice(trimmed, 2);
    if (!picked) return [entry("People.", "Reply 1 to add another person, or 2 for AI workers.")];
    const signer = listPeople(pending.enterpriseId).find((person) => person.canSignOff)?.name ?? "the owner";
    return goToPeopleOrAi(pending.enterpriseId, signer, picked === 1);
  }

  if (pending.stage === "ai-pick") {
    const picked = choice(trimmed, 2);
    if (!picked) return [entry("AI workers.", 'Reply 1 to add the named AI worker, or 2 to name one. A bare yes is not accepted.')];
    const functionId = pending.functionIds[pending.index]!;
    if (picked === 2) {
      pending = { stage: "ai-name", enterpriseId: pending.enterpriseId, as: pending.as, functionIds: pending.functionIds, index: pending.index, ...(pending.solo ? { solo: true } : {}) };
      return [entry("AI workers.", "What should the AI worker be called?")];
    }
    const definition = functionsOf(pending.enterpriseId).find((row) => row.id === functionId);
    const name = proposedAiName(definition?.label ?? "Function");
    const problem = addAiWorker(pending.enterpriseId, functionId, name);
    if (problem) return [entry("AI workers.", problem)];
    return afterAiAdded(pending.enterpriseId, pending.as, pending.functionIds, pending.index, name, Boolean(pending.solo));
  }

  if (pending.stage === "ai-name") {
    const functionId = pending.functionIds[pending.index]!;
    const problem = addAiWorker(pending.enterpriseId, functionId, trimmed);
    if (problem) return [entry("AI workers.", problem)];
    return afterAiAdded(pending.enterpriseId, pending.as, pending.functionIds, pending.index, tidySetupText(trimmed), Boolean(pending.solo));
  }

  if (pending.stage === "drafts-ask") {
    const picked = choice(trimmed, 2);
    if (!picked) return [entry("Draft review.", "Reply 1 to assign drafts to a specific person, or 2 if anyone who can sign off can review.")];
    if (picked === 2) return nextAiOrFinish(pending.enterpriseId, pending.as, pending.functionIds, pending.index);
    pending = { stage: "drafts-who", enterpriseId: pending.enterpriseId, as: pending.as, functionIds: pending.functionIds, index: pending.index, worker: pending.worker };
    return [entry("Draft review.", `Who should review drafts from ${pending.worker}?`)];
  }

  if (pending.stage === "drafts-who") {
    const who = tidySetupText(trimmed);
    if (!who) return [entry("Draft review.", `Who should review drafts from ${pending.worker}?`)];
    if (maySignOff(pending.enterpriseId, who) || listPeople(pending.enterpriseId).some((person) => person.name.toLowerCase() === who.toLowerCase() && person.canSignOff)) {
      const set = setDraftsFor({ enterpriseId: pending.enterpriseId, aiWorker: pending.worker, draftsFor: who, actor: undefined, as: pending.as });
      if ("refused" in set) return [entry("Draft review.", set.refused)];
      return nextAiOrFinish(pending.enterpriseId, pending.as, pending.functionIds, pending.index);
    }
    const person = listPeople(pending.enterpriseId).find((row) => row.name.toLowerCase() === who.toLowerCase());
    if (!person) return [entry("Draft review.", `There is no person called ${who} at this business. Who should review drafts from ${pending.worker}?`)];
    pending = { stage: "drafts-signer", enterpriseId: pending.enterpriseId, as: pending.as, functionIds: pending.functionIds, index: pending.index, worker: pending.worker, draftsFor: person.name };
    const signers = listPeople(pending.enterpriseId).filter((row) => row.canSignOff && row.status !== "suspended");
    return [entry(
      "Who reviews finished work?",
      [
        `${person.name} cannot sign off work at this business. Choose someone who can sign off these drafts:`,
        "",
        ...signers.map((row, index) => `${index + 1}  ${row.name}`),
      ].join("\n"),
    )];
  }

  if (pending.stage === "who-signs-off") {
    const answer = trimmed.toLowerCase();
    if (answer === "b" || answer === "back") {
      if (pending.index === 0) return [whoSignsOffScreen(pending.enterpriseId, pending.functionIds, 0)];
      pending = { ...pending, index: pending.index - 1 };
      return [whoSignsOffScreen(pending.enterpriseId, pending.functionIds, pending.index)];
    }
    const later = answer === "" || answer === "3" || answer === "skip" || answer === "s";
    const picked = later ? 3 : choice(trimmed, 3);
    if (yes || !picked) return [entry("Who signs off.", "Reply 1, 2 or 3. A bare yes is not accepted.")];
    if (picked !== 3) {
      const recorded = recordSetupSignOffAnswer({ functionId: pending.functionIds[pending.index]!, answer: picked === 1 ? "person" : "person-or-ai", as: pending.as });
      if ("refused" in recorded) return [entry("Who signs off.", recorded.refused)];
    }
    return nextWhoSignsOffOrFinish(pending.enterpriseId, pending.as, pending.functionIds, pending.index);
  }

  if (pending.stage === "drafts-signer") {
    const signers = listPeople(pending.enterpriseId).filter((row) => row.canSignOff && row.status !== "suspended");
    const picked = choice(trimmed, signers.length);
    if (!picked) return [entry("Who signs off.", "Reply with the number of someone who can sign off.")];
    const set = setDraftsFor({
      enterpriseId: pending.enterpriseId,
      aiWorker: pending.worker,
      draftsFor: pending.draftsFor,
      signer: signers[picked - 1]!.name,
      actor: undefined,
      as: pending.as,
    });
    if ("refused" in set) return [entry("Drafts for.", set.refused)];
    return nextAiOrFinish(pending.enterpriseId, pending.as, pending.functionIds, pending.index);
  }

  return [];
}

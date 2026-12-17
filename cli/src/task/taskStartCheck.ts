/**
 * The one check every way of starting work goes through, before anything is
 * written (demo 1 Dec 2026, must-fix 1; setup brief final v3, story 4;
 * start-check work list A, 1 Dec 2026). createTask
 * (repl/taskRoutingCommands.ts) calls checkTaskStart; every other way of
 * starting work (workflows, delegation, kernel dispatch, a schedule, a
 * workflow's later steps and revisions, client intake, /workflow-run) goes
 * through startGatedJob (task/startGatedJob.ts), which calls it too. A guard
 * test (task/startPaths.test.ts) fails if a new direct enqueueJob caller
 * appears. The check covers:
 *
 *   1. A work type. Every Task a person starts for an AI worker has a work
 *      type picked by a person from the fixed list, never by a model: from
 *      the typed piece of work it belongs to (--work), or given with --type.
 *      A locked type, or a description the word check locks, never goes to
 *      an AI worker. A typed /task create used to run with neither.
 *   2. The first Task's go-ahead. Until someone has given a go-ahead on a
 *      Task at a business, every new Task there waits for one, decided by
 *      this fixed code, never a model. The go-ahead is the signed approval
 *      /approve records, by a person with the go-ahead right, so it is the
 *      same record whichever way the work was started.
 *
 * Work Arturo starts itself (a business function's pass-on rule, a Function
 * runtime, a watched folder) has no person picking a type at that moment,
 * so it is not refused for one; it still waits for the first go-ahead.
 *
 * PURE apart from reading Tasks, approval chains and work records.
 */

import { listJobs } from "../runtime/jobQueue";
import { getApprovalChain } from "../runtime/approvalChainStore";
import { resolveApprovalGate } from "../runtime/approvalGate";
import { getWork } from "../work/workStore";
import { getPracticeSetting } from "../work/practiceSetting";
import { isKnownMatterType, matterTypeLabel, type WorkRecord } from "../work/workRecord";
import { refuseRequestByWords, refuseWorkUnderLocks } from "../work/workLocks";
import { isBotOperatorName } from "../identity/botOperatorIdentity";
import { isPickedTypeLocked, SOMETHING_ELSE_LABEL, SOMETHING_ELSE_TYPE, wordCheckLock, workTypesForPick } from "../work/workTypePick";

/** Who or what is starting the work. A caller that says nothing is a person (fail closed). */
export type TaskStartOrigin = "person" | "pass-on" | "function-runtime" | "watched-folder";

/** The approval-chain rule id that marks the first Task's go-ahead (shown in /approvals). */
export const FIRST_TASK_GO_AHEAD_RULE_ID = "arturo:first-task-go-ahead";

/** Why a person is needed, in /approvals. */
export const FIRST_TASK_GO_AHEAD_REASON =
  "This is the first Task at this business, so it always needs a go-ahead from a person before it starts.";

/** The refusal ending every start check uses (setup brief, Mia). */
export const NOTHING_STARTED = "Nothing was created and no AI was asked.";

export type WorkTypeChoice =
  | { readonly ok: true; readonly source: "work"; readonly typeId: string }
  | { readonly ok: true; readonly source: "type"; readonly typeId: string }
  | { readonly ok: true; readonly source: "exempt" }
  | { readonly ok: false; readonly code: "work_type_missing" | "work_type_unknown" | "work_type_locked" | "work_type_twice"; readonly message: string };

/** The work type a piece of work carries, its own or its book's. SIDE EFFECT: Reads work records. */
export function workTypeOf(work: WorkRecord | undefined): string | undefined {
  if (!work) return undefined;
  if (work.matterType) return work.matterType;
  if (work.parentWorkId) {
    const parent = getWork(work.parentWorkId);
    if (parent.state === "verified" && parent.work.matterType) return parent.work.matterType;
  }
  return undefined;
}

/** The types this business can type with --type, for a refusal. SIDE EFFECT: Reads the practice setting. */
export function describeTypeChoices(enterpriseId: string): string {
  const custom = getPracticeSetting(enterpriseId).customMatterTypes;
  return workTypesForPick(custom)
    .filter((type) => !type.locked)
    .map((type) => `${type.id} (${type.label})`)
    .join(", ");
}

/** Refuses a person's request when its own words trigger a locked work type, even before Function routing. */
export function refusePersonRequestByWordLock(request: string, enterpriseId?: string): WorkTypeChoice | undefined {
  const wordLock = wordCheckLock(request);
  if (!wordLock) return undefined;
  const custom = enterpriseId ? getPracticeSetting(enterpriseId).customMatterTypes : [];
  const lockedLabel = matterTypeLabel(wordLock.type, custom);
  return {
    ok: false,
    code: "work_type_locked",
    message: [
      `Locked because this mentions "${wordLock.word}" (${lockedLabel}): a person handles that, so it does not go to an AI worker. ${NOTHING_STARTED}`,
      `If this request mixes several items, handle the "${wordLock.word}" item yourself (or run /create-human-task) and re-run /task with just the routine items.`,
    ].join("\n"),
  };
}

/**
 * The work type check (1 above). Refuses before anything is written.
 *
 * SIDE EFFECT: Reads work records and the practice setting.
 */
export function checkTaskWorkType(input: {
  readonly origin: TaskStartOrigin;
  readonly enterpriseId: string;
  readonly work?: WorkRecord;
  readonly typeReference?: string;
  /** The type the Task this one follows was given, carried with it. */
  readonly inheritedType?: string;
  readonly request: string;
}): WorkTypeChoice {
  const custom = getPracticeSetting(input.enterpriseId).customMatterTypes;
  const ofWork = workTypeOf(input.work);
  // Typed work carries its own type. Work with none takes the Task's, kept on
  // the Task alone: the work record itself is not changed.
  if (ofWork && input.typeReference?.trim()) {
    return { ok: false, code: "work_type_twice", message: `${input.work!.name} already has its own work type, so --type can't be given as well. ${NOTHING_STARTED}` };
  }
  const typed = ofWork ? undefined : input.typeReference?.trim() || input.inheritedType?.trim();
  if (typed) {
    const wanted = typed.toLowerCase();
    const known = workTypesForPick(custom).find((type) => type.id === wanted || type.label.toLowerCase() === wanted)
      ?? (wanted === SOMETHING_ELSE_TYPE || wanted === SOMETHING_ELSE_LABEL.toLowerCase() ? { id: SOMETHING_ELSE_TYPE, label: SOMETHING_ELSE_LABEL, locked: true } : undefined);
    if (!known || (known.id !== SOMETHING_ELSE_TYPE && !isKnownMatterType(known.id, custom))) {
      return { ok: false, code: "work_type_unknown", message: `There is no work type called ${typed}. Types: ${describeTypeChoices(input.enterpriseId)}. ${NOTHING_STARTED}` };
    }
    // The word check reads a person's own description, as the guided pick
    // does; text Arturo wrote for its own follow-on work is not re-read.
    const checkedRequest = input.origin === "person" ? input.request : "";
    if (isPickedTypeLocked(known.id, custom, checkedRequest)) {
      const wordLocked = checkedRequest ? refusePersonRequestByWordLock(checkedRequest, input.enterpriseId) : undefined;
      if (wordLocked) {
        return wordLocked;
      }
      const label = known.id === SOMETHING_ELSE_TYPE ? SOMETHING_ELSE_LABEL : matterTypeLabel(known.id, custom);
      const labelWithWork = label.toLowerCase().endsWith(" work") ? label : `${label} work`;
      return { ok: false, code: "work_type_locked", message: `${labelWithWork} is locked: a person does it, so it doesn't go to an AI worker. ${NOTHING_STARTED}` };
    }
    return { ok: true, source: "type", typeId: known.id };
  }
  if (ofWork) return { ok: true, source: "work", typeId: ofWork };
  if (input.origin !== "person") return { ok: true, source: "exempt" };
  return {
    ok: false,
    code: "work_type_missing",
    message: [
      // The first line says nothing happened, so the terminal labels it a
      // refusal (ui/uiConsoleCapture.ts readsAsRefusal).
      input.work
        ? `${input.work.name} has no work type, and every Task for an AI worker needs one, picked by a person. ${NOTHING_STARTED}`
        : `Say what kind of work this is: every Task for an AI worker needs a work type, picked by a person. ${NOTHING_STARTED}`,
      input.work
        ? `Add --type "<work type>" (${describeTypeChoices(input.enterpriseId)}). It is kept on this Task; ${input.work.name} itself is not changed.`
        : `Add --type "<work type>" (${describeTypeChoices(input.enterpriseId)}), or --work <work-id> for typed work, or type /task to pick it from a list.`,
    ].join("\n"),
  };
}

/**
 * Whether a go-ahead has ever been given on a Task at this business: an
 * approval chain whose signatures verify and that grants approval. A stored
 * status alone never counts (resolveApprovalGate).
 *
 * SIDE EFFECT: Reads Tasks, approval chains and the signing secret.
 */
export function hasGivenGoAhead(enterpriseId: string | undefined): boolean {
  return listJobs().some((job) => {
    if ((job.enterpriseId ?? undefined) !== (enterpriseId ?? undefined)) return false;
    const chain = getApprovalChain(job.id);
    if (!chain || resolveApprovalGate(job, chain, true) !== "approved") return false;
    // A go-ahead is a person's: a chain approved by nobody but the bot
    // operator (a demo folder from before fences work list B6) doesn't count.
    return chain.decisions.some((decision) => decision.decision === "approved" && !isBotOperatorName(decision.worker));
  });
}

/**
 * The first-Task rule (2 above): a new Task waits for a go-ahead until one
 * has been given at its business.
 *
 * SIDE EFFECT: Reads Tasks and approval chains.
 */
export function needsFirstGoAhead(enterpriseId: string | undefined): boolean {
  return !hasGivenGoAhead(enterpriseId);
}

/** Which way the work came in: for messages, and so each path is named once. */
export type StartPath =
  | "task"
  | "delegation"
  | "workflow"
  | "workflow-step"
  | "revision"
  | "schedule"
  | "kernel"
  | "client-intake"
  | "workflow-worker";

/**
 * Where the work goes. "ai" is an AI worker; "workflow" a registered
 * deterministic workflow Worker; "person" a decision or task for a person,
 * where nothing goes to an AI; "record" a Task created already done, as a
 * record of work a person confirmed (client intake).
 */
export type StartDestination = "ai" | "workflow" | "person" | "record";

export type TaskStartInput = {
  readonly path: StartPath;
  /** Who started it. A person's own pick of work type is needed only from a person. */
  readonly origin: TaskStartOrigin | "kernel" | "arturo";
  readonly destination: StartDestination;
  readonly enterpriseId?: string;
  readonly functionId?: string;
  readonly work?: WorkRecord;
  /** The piece of work by id alone, for a later step that carries only its id (locks only). */
  readonly workId?: string;
  readonly typeReference?: string;
  readonly inheritedType?: string;
  /**
   * The words of the request: a person's own where there are any (a
   * workflow's base task for its later steps). Read by the word check, and
   * by the lock check when there is no Function and no piece of work.
   */
  readonly request: string | undefined;
  /**
   * A later step or revision of a run whose first step already went through
   * this check: it needs no new go-ahead and no new pick of type, but its
   * locks are checked again.
   */
  readonly continuesRun?: boolean;
};

export type TaskStartRefusalCode = Extract<WorkTypeChoice, { ok: false }>["code"] | "work_locked";

export type TaskStartDecision =
  | { readonly ok: true; readonly workType?: string; readonly holdForGoAhead: boolean }
  | { readonly ok: false; readonly code: TaskStartRefusalCode; readonly message: string };

/**
 * The one start check (A1). In order, refusing before anything is written:
 * the locks (a Function's marks, the work's locks, or, with neither, the
 * request's words; nothing known fails closed), then the work type a person
 * picks, then whether the work waits for the business's first go-ahead.
 *
 * Work for a person ("person") is a decision, not work for an AI, so it is
 * not refused here. A record of finished work ("record") is checked for
 * locks only.
 *
 * SIDE EFFECT: Reads work records, the practice setting, Tasks and approval chains.
 */
export function checkTaskStart(input: TaskStartInput): TaskStartDecision {
  if (input.destination === "person") return { ok: true, holdForGoAhead: false };
  const locked = refuseWorkUnderLocks({
    workId: input.work?.id ?? input.workId,
    enterpriseId: input.enterpriseId,
    functionId: input.functionId,
    when: "create",
    request: input.request,
  });
  if (locked) return { ok: false, code: "work_locked", message: `${locked} ${NOTHING_STARTED}` };
  if (input.destination === "record") return { ok: true, holdForGoAhead: false };

  // A person picks the type of work an AI worker is given; a carried or
  // typed type is checked whoever started it.
  let workType: string | undefined;
  const typed = input.typeReference !== undefined || input.inheritedType !== undefined || input.work !== undefined;
  const typeChecked = (input.destination === "ai" && input.origin === "person" && !input.continuesRun) || typed;
  if (!typeChecked && !input.continuesRun && input.request !== undefined && input.request.trim() !== "") {
    // No person picked a type here (kernel dispatch, a deterministic worker,
    // an Arturo-started run): the request's words are still checked, so a
    // will never reaches an AI worker because nobody was asked its type.
    // A later step of a run already checked was checked at its start.
    const byWords = refuseRequestByWords(input.request);
    if (byWords) return { ok: false, code: "work_locked", message: `${byWords} ${NOTHING_STARTED}` };
  }
  if (typeChecked) {
    const origin: TaskStartOrigin =
      input.origin === "kernel" || input.origin === "arturo" ? "function-runtime" : input.origin;
    const choice = checkTaskWorkType({
      origin: input.destination === "ai" ? origin : "function-runtime",
      enterpriseId: input.enterpriseId ?? "",
      ...(input.work ? { work: input.work } : {}),
      ...(input.typeReference !== undefined ? { typeReference: input.typeReference } : {}),
      ...(input.inheritedType !== undefined ? { inheritedType: input.inheritedType } : {}),
      request: input.request ?? "",
    });
    if (!choice.ok) return { ok: false, code: choice.code, message: choice.message };
    if (choice.source === "type") workType = choice.typeId;
  }

  const holdForGoAhead = !input.continuesRun && needsFirstGoAhead(input.enterpriseId);
  return { ok: true, ...(workType ? { workType } : {}), holdForGoAhead };
}

/** What the person is told when the first Task waits. PURE. */
export function formatFirstGoAheadLines(taskId: string): string[] {
  return [
    "This is the first Task at this business, so it always needs a go-ahead before it starts. Nothing has gone to the AI worker yet.",
    `To give it: /approve ${taskId} --as "<your name>"`,
  ];
}

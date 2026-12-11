import {
  listHumanTasks,
} from "../runtime/humanTaskStore";
import { getJob } from "../runtime/jobQueue";
import { filterHumanTasksForActiveSession } from "./uiUserSession";

import {
  WorkStreamEntry,
} from "./uiState";

const MAX_HUMAN_TASK_REF_CHARS = 80;
const ANSI_ESCAPE_PATTERN =
  /\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)|[@-Z\\-_])/g;
const CONTROL_CHAR_PATTERN = /[\x00-\x1f\x7f-\x9f]+/g;

function formatTaskReference(jobId: string): string {
  const raw = getJob(jobId)?.task;
  if (!raw) return jobId;
  const clean = raw
    .replace(ANSI_ESCAPE_PATTERN, "")
    .replace(CONTROL_CHAR_PATTERN, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return jobId;
  return clean.length <= MAX_HUMAN_TASK_REF_CHARS
    ? clean
    : `${clean.slice(0, MAX_HUMAN_TASK_REF_CHARS - 1).trimEnd()}…`;
}

function formatHumanTaskPurpose(purpose: string): string {
  const trimmed = purpose.trim();
  if (trimmed === "circuit-breaker-escalation") return "Safety stop";
  if (trimmed === "oversight-random-audit") return "Random safety check";
  return trimmed;
}

type UiHumanTask =
  ReturnType<typeof listHumanTasks>[number];

/**
 * Purpose: Formats optional human task text for terminal display.
 *
 * Params:
 * - value: Optional text value.
 * - fallback: Text to use when value is missing.
 *
 * Returns:
 * - Display-safe text.
 *
 * PURE: No side effects.
 */
export function formatOptionalTaskText(
  value: string | undefined,
  fallback: string
): string {
  return value && value.trim().length > 0
    ? value
    : fallback;
}

/**
 * Purpose: Converts a human task into a UI work stream entry.
 *
 * Params:
 * - task: Human task record.
 *
 * Returns:
 * - Work stream entry representing the human task.
 *
 * PURE: No side effects.
 */
export function createHumanTaskWorkStreamEntry(
  task: UiHumanTask
): WorkStreamEntry {
  return {
    actor: task.owner ?? "Human task",
    label: `${task.id} · ${task.status}`,
    // Only rows that carry something. Purpose is no longer asked for in the
    // guided flow, and a Human Task the operator wrote has no source Task and
    // nobody who completed it — so all three read "none" on an open task, three
    // lines of nothing under the two that matter.
    body: [
      // The guided flow names a Human Task from what it asks for, so on most
      // records the title is the instructions truncated. Printing both then
      // says the same thing twice, the second time cut short.
      ...(task.instructions.startsWith(task.title.replace(/\.\.\.$/, ""))
        ? []
        : [`title: ${task.title}`]),
      ...(task.purpose?.trim()
        ? [`purpose: ${formatHumanTaskPurpose(task.purpose)}`]
        : []),
      `instructions: ${task.instructions}`,
      ...(task.sourceJobId
        ? [`source Task: ${formatTaskReference(task.sourceJobId)}`]
        : []),
      ...(task.handoverJobId
        ? [`work to act on: ${formatTaskReference(task.handoverJobId)}`]
        : []),
      ...(task.completedBy
        ? [`completed by: ${task.completedBy}`]
        : []),
    ].join("\n"),
  };
}

/**
 * Purpose: Converts human tasks into UI work stream entries.
 *
 * Params:
 * - tasks: Human task records.
 *
 * Returns:
 * - Work stream entries for human tasks, or an empty-state message.
 *
 * PURE: No side effects.
 */
export function createHumanTaskEntries(
  tasks: readonly UiHumanTask[]
): readonly WorkStreamEntry[] {
  if (tasks.length === 0) {
    return [
      {
        actor: "Arturo",
        label: "Human tasks",
        body: "No human tasks found.",
      },
    ];
  }

  return tasks
    .slice()
    .reverse()
    .map(
      createHumanTaskWorkStreamEntry
    );
}

/**
 * Purpose: Reads current human tasks for the terminal UI.
 *
 * Params:
 * - None.
 *
 * Returns:
 * - Work stream entries for current human tasks.
 *
 * SIDE EFFECT:
 * - Reads human task store.
 */
export function readHumanTaskEntries(): readonly WorkStreamEntry[] {
  return createHumanTaskEntries(
    filterHumanTasksForActiveSession(listHumanTasks())
  );
}

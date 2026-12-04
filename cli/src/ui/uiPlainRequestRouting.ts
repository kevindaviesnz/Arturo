/**
 * Plain-English auto-routing at the `arturo ›` prompt.
 *
 * When the business is already set up and staffed, an operator should be able
 * to type a work request directly (e.g. "Write a story about a taniwha")
 * without remembering `/task` or `/run` flags. Arturo routes it
 * deterministically — never bypassing locked-work checks, law-practice rules,
 * or the first-Task go-ahead:
 *
 *   1. If a saved planned Workflow matches the request's domain keywords, run
 *      that Workflow with the request as its run context.
 *   2. Otherwise, submit the request through the normal `/task` path, which
 *      infers the owning Business Function and triggers any `--pass-on-to`
 *      (including `--gate`) or `--route-step` chain attached to it.
 */

import { listWorkflows, type PlannedWorkflow } from "../control/workflows";
import { listEnterprises } from "../enterprise/enterpriseStore";
import { needsFirstGoAhead } from "../task/taskStartCheck";
import { getPracticeSetting } from "../work/practiceSetting";
import { isPickedTypeLocked } from "../work/workTypePick";
import { handleUiCommand } from "./uiCommandHandlers";
import { isReadyForWork, readSetupState } from "./uiSetupProgress";
import { isAffirmative, isNegative } from "./uiShortReply";
import type { WorkStreamEntry } from "./uiState";

const CONTROL_WORDS = new Set([
  "b",
  "q",
  "back",
  "quit",
  "exit",
  "skip",
  "cancel",
  "stop",
  "help",
  "clear",
  "wipe everything",
]);

const QUESTION_STARTERS =
  /^(?:what|how|why|where|when|who|which|is|are|can|could|does|do|did|will|would|should)\b/i;

const STOP_WORDS = new Set([
  "a",
  "an",
  "the",
  "for",
  "about",
  "with",
  "from",
  "into",
  "onto",
  "over",
  "under",
  "that",
  "this",
  "these",
  "those",
  "and",
  "but",
  "not",
  "all",
  "any",
  "one",
  "two",
  "new",
  "our",
  "your",
  "their",
  "please",
  "just",
  "make",
  "create",
  "give",
  "short",
  "simple",
  "good",
  "using",
]);

function stemToken(token: string): string {
  if (token.length > 4 && token.endsWith("ies")) {
    return `${token.slice(0, -3)}y`;
  }
  if (token.length > 4 && token.endsWith("ing")) {
    return token.slice(0, -3);
  }
  if (token.length > 3 && token.endsWith("s") && !token.endsWith("ss")) {
    return token.slice(0, -1);
  }
  return token;
}

function significantStems(text: string): Set<string> {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/[\s-]+/)
    .map((word) => word.trim())
    .filter((word) => word.length >= 3 && !STOP_WORDS.has(word));
  return new Set(words.map(stemToken));
}

/**
 * Returns true when unclaimed plain text looks like a work request rather than
 * a stray reply, bare number, control word, or help question. PURE.
 */
export function looksLikePlainWorkRequest(input: string): boolean {
  const trimmed = input.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (CONTROL_WORDS.has(lower)) return false;
  if (isAffirmative(trimmed) || isNegative(trimmed)) return false;
  if (/^\d+$/.test(trimmed)) return false;
  if (trimmed.endsWith("?") || QUESTION_STARTERS.test(trimmed)) return false;
  const words = trimmed.split(/\s+/).filter(Boolean);
  return words.length >= 2;
}

/**
 * Matches a plain-English request to a saved planned Workflow by keyword
 * overlap against the workflow's name and objective. Returns undefined when
 * nothing matches clearly or when two workflows tie for best match. PURE.
 */
export function matchSavedPlannedWorkflow(
  request: string,
  workflows: readonly ReturnType<typeof listWorkflows>[number][] = listWorkflows()
): PlannedWorkflow | undefined {
  const planned = workflows.filter(
    (workflow): workflow is PlannedWorkflow =>
      workflow.mode === "planned" && workflow.steps.length > 0
  );
  if (!planned.length) return undefined;

  const requestStems = significantStems(request);
  if (requestStems.size === 0) return undefined;

  let best: PlannedWorkflow | undefined;
  let bestScore = 0;
  let tied = false;

  for (const workflow of planned) {
    const workflowStems = significantStems(`${workflow.name} ${workflow.objective}`);
    let overlap = 0;
    for (const stem of requestStems) {
      if (workflowStems.has(stem)) overlap += 1;
    }
    if (overlap > bestScore) {
      best = workflow;
      bestScore = overlap;
      tied = false;
    } else if (overlap > 0 && overlap === bestScore) {
      tied = true;
    }
  }

  return bestScore > 0 && !tied ? best : undefined;
}

/**
 * Attempts to auto-route a plain-English request to a matching saved Workflow
 * or Business Function. Returns undefined when the input should fall through
 * to the standard unhandled-input helper.
 *
 * SIDE EFFECT: May start a saved Workflow or create a Task.
 */
export async function routePlainEnglishRequest(
  request: string
): Promise<readonly WorkStreamEntry[] | undefined> {
  const trimmed = request.trim();
  if (!looksLikePlainWorkRequest(trimmed)) return undefined;
  if (!isReadyForWork(readSetupState())) return undefined;

  const enterprises = listEnterprises();
  if (enterprises.length !== 1) return undefined;
  const enterprise = enterprises[0]!;

  const practice = getPracticeSetting(enterprise.id);
  const locked = isPickedTypeLocked("general", practice.customMatterTypes, trimmed);
  const requiresGuidedCheck =
    practice.lawPractice ||
    practice.typedWorkRequired ||
    locked ||
    needsFirstGoAhead(enterprise.id);

  if (requiresGuidedCheck) {
    return await handleUiCommand("/task", [trimmed]);
  }

  const matchedWorkflow = matchSavedPlannedWorkflow(trimmed);
  if (matchedWorkflow) {
    const chain = matchedWorkflow.steps
      .map((step) => {
        const assigned = step.instruction.match(/^Assigned Worker:\s*(.+)$/m)?.[1]?.trim();
        return assigned || step.archetype;
      })
      .join(" -> ");
    const runEntries = await handleUiCommand("/run", [
      matchedWorkflow.name,
      trimmed,
      "--enterprise",
      enterprise.name,
      "--type",
      "general",
    ]);
    return [
      {
        actor: "Arturo",
        label: "Auto-routed",
        body: `Matched saved Workflow: ${matchedWorkflow.name}\nSteps: ${chain}`,
      },
      ...runEntries,
    ];
  }

  return await handleUiCommand("/task", ["create", trimmed, "--type", "general"]);
}

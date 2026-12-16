/**
 * Pure `/ask` and workflow-plan result formatting helpers extracted from
 * `uiCommandHandlers.ts`.
 */

import type { AskWorkflowResult } from "../repl/askWorkflow";
import type { WorkStreamEntry } from "./uiState";

/** Extracts workflow step header lines from a planned AskWorkflowResult. PURE. */
export function formatWorkflowBusinessFunctionLines(
  result: AskWorkflowResult
): readonly string[] {
  const labels = result.enforcedPlan.steps
    .map((step) => step.instruction.split(":")[0]?.trim() ?? "")
    .filter((label) => label.length > 0);

  return labels.length === 0
    ? []
    : [
        `workflow steps: ${labels.length}`,
        "",
        ...labels.map((label, index) => `${index + 1}. ${label}`),
        "",
      ];
}

/** Creates an `/ask` command usage entry. PURE. */
export function createAskUsageEntry(): WorkStreamEntry {
  return {
    actor: "Arturo",
    label: "Usage",
    body: 'Use /ask "<request>" or /ask --auto-workers "<request>"',
  };
}

/** Creates an `/ask` workflow failure entry. PURE. */
export function createAskFailedEntry(error: unknown): WorkStreamEntry {
  return {
    actor: "Arturo",
    label: "Workflow failed",
    body: error instanceof Error ? error.message : "Unknown /ask failure.",
  };
}

/** Formats auto-created worker details for UI display. PURE. */
export function formatAutoWorkerSummary(result: AskWorkflowResult): string {
  if (!result.autoWorkers) return "disabled";
  if (result.autoCreatedWorkers.length === 0) return "enabled; created none";
  return `enabled; created ${result.autoCreatedWorkers
    .map((worker) => `${worker.kind}:${worker.name}(${worker.archetype})`)
    .join(", ")}`;
}

/** Formats the number of workers created for a workflow. PURE. */
export function formatCreatedWorkerCount(result: AskWorkflowResult): string {
  return result.autoWorkers
    ? `workers created: ${result.autoCreatedWorkers.length}`
    : "workers created: 0";
}

/** Converts an ask workflow result into UI work stream entries. PURE. */
export function createAskWorkflowResultEntries(
  result: AskWorkflowResult
): readonly WorkStreamEntry[] {
  return [
    {
      actor: "Planner",
      label: "Objective classified",
      body: [
        `objective: ${result.objective.description}`,
        `type: ${result.objective.type}`,
        `lifetime: ${result.objective.lifetime}`,
        ...(result.objective.businessPattern
          ? [`business pattern: ${result.objective.businessPattern}`]
          : []),
        `supported: ${result.objective.supported ? "yes" : "no"}`,
        ...(result.objective.reason ? [`reason: ${result.objective.reason}`] : []),
      ].join("\n"),
    },
    {
      actor: "Planner",
      label: "Workflow created",
      body: [
        `workflow objective: ${result.enforcedPlan.objective}`,
        `workflow run: ${result.workflowRunId}`,
        `steps planned: ${result.stepCount}`,
        ...formatWorkflowBusinessFunctionLines(result),
        `first worker: ${result.firstWorkerName ?? "none"}`,
        formatCreatedWorkerCount(result),
      ].join("\n"),
    },
    {
      actor: "Arturo",
      label: "Next",
      body: [
        "Plan is ready for review.",
        "",
        `The plan has ${result.stepCount} step${result.stepCount === 1 ? "" : "s"}. No Tasks exist yet, so /tasks will not show them.`,
        `Use /start ${result.workflowRunId} to create its Tasks and begin execution.`,
        'Then /tasks lists them, and /task inspect "<task-id>" reads one in full.',
        "",
        "Nothing runs until you start it.",
      ].join("\n"),
    },
  ];
}

import type {
  WorkflowPlan,
} from "../agents/workflowPlan";
import {
  clearPersistedWorkflows,
  loadSavedWorkflow,
  loadSavedWorkflows,
  savePersistedWorkflow,
} from "../storage/workflowRepository";

export type WorkflowMode =
  | "worker"
  | "capability"
  | "planned";

export type WorkerWorkflow = {
  readonly name: string;
  readonly steps: readonly string[];
  readonly mode: "worker";
};

export type CapabilityWorkflow = {
  readonly name: string;
  readonly steps: readonly string[];
  readonly mode: "capability";
};

export type PlannedWorkflow = {
  readonly name: string;
  readonly mode: "planned";
  readonly objective: string;
  readonly explanation?: string;
  readonly steps: WorkflowPlan["steps"];
};

export type Workflow =
  | WorkerWorkflow
  | CapabilityWorkflow
  | PlannedWorkflow;

/**
 * Creates or replaces a worker-based workflow definition.
 *
 * @param name Workflow name.
 * @param steps Ordered worker step names.
 * @returns void
 *
 * SIDE EFFECT:
 * - Persists the workflow definition to SQLite.
 */
export function createWorkflow(
  name: string,
  steps: readonly string[]
): void {
  savePersistedWorkflow({
    name,
    steps: [
      ...steps,
    ],
    mode: "worker",
  });
}

/**
 * Creates or replaces a capability-based workflow definition.
 *
 * @param name Workflow name.
 * @param capabilities Ordered capability step names.
 * @returns void
 *
 * SIDE EFFECT:
 * - Persists the workflow definition to SQLite.
 */
export function createCapabilityWorkflow(
  name: string,
  capabilities: readonly string[]
): void {
  savePersistedWorkflow({
    name,
    steps: [
      ...capabilities,
    ],
    mode: "capability",
  });
}

/**
 * Creates or replaces an AI-planned workflow definition.
 *
 * @param name Workflow name.
 * @param plan Generated workflow plan.
 * @returns void
 *
 * SIDE EFFECT:
 * - Persists the workflow definition to SQLite.
 */
export function createPlannedWorkflow(
  name: string,
  plan: WorkflowPlan
): void {
  savePersistedWorkflow({
    name,
    mode: "planned",
    objective: plan.objective,
    explanation: plan.explanation,
    steps: [
      ...plan.steps,
    ],
  });
}

/**
 * Looks up a workflow by name.
 *
 * @param name Workflow name.
 * @returns Workflow definition or undefined.
 *
 * SIDE EFFECT:
 * - Reads from SQLite.
 */
export function getWorkflow(
  name: string
): Workflow | undefined {
  return loadSavedWorkflow(name);
}

/**
 * Lists all workflow definitions.
 *
 * @returns Array of workflow definitions.
 *
 * SIDE EFFECT:
 * - Reads from SQLite.
 */
export function listWorkflows():
  Workflow[] {
  return loadSavedWorkflows();
}

/**
 * Clears all workflow definitions.
 *
 * @returns void
 *
 * SIDE EFFECT:
 * - Clears persisted workflow definitions from SQLite.
 */
export function clearWorkflows():
  void {
  clearPersistedWorkflows();
}
import { refuseStartIfNotReady } from "../business/staffCheck";
import {
  getJob,
  requestJobApproval,
} from "../runtime/jobQueue";
import {
  checkTaskStart,
  type TaskStartInput,
} from "../task/taskStartCheck";
import {
  startGatedJobOrThrow,
} from "../task/startGatedJob";

import {
  appendRunStep,
  createWorkflowRun,
} from "../runtime/workflowRunStore";

import type {
  WorkflowExecutionPlan,
} from "./workflowExecution";
import { inferReviewLoopMetadata } from "./reviewLoopInference";

export type ReviewLoopMetadata = {
  readonly loopId: string;
  readonly draftWorkerName: string;
  readonly criticWorkerName: string;
  readonly decisionWorkerName: string;
  readonly attempt: number;
  readonly maxAttempts: number;
};

/**
 * Creates initial review-loop metadata for a workflow step.
 *
 * @param plan Workflow execution plan.
 * @param workflowRunId Workflow run id.
 * @param workerName Worker name for the job being queued.
 * @returns Review-loop metadata or undefined.
 *
 * PURE: No side effects.
 */
export function createInitialReviewLoopMetadataForStep(
  plan: WorkflowExecutionPlan,
  workflowRunId: string,
  workerName: string
): ReviewLoopMetadata | undefined {
  return inferReviewLoopMetadata(
    plan.steps,
    workflowRunId,
    workerName
  );
}

/** What a person gave when starting a workflow run: their pick of work type. */
export type WorkflowStartChoice = {
  readonly typeReference?: string;
};

/**
 * The one start check for a workflow run (task/taskStartCheck.ts). A run
 * whose steps include any AI worker is work for an AI, so the person who
 * starts it picks its work type, its objective is checked for locks, and it
 * waits for the business's first go-ahead. PURE apart from the check's reads.
 */
export function workflowStartInput(
  plan: Pick<WorkflowExecutionPlan, "objective"> & { readonly steps: readonly { readonly archetype: string; readonly instruction: string }[] },
  enterpriseId: string | undefined,
  choice: WorkflowStartChoice = {}
): TaskStartInput {
  const firstStep = plan.steps[0];
  const anyAi = plan.steps.some((step) => step.archetype !== "operator");
  return {
    path: "workflow",
    origin: "person",
    destination: anyAi ? "ai" : "person",
    ...(enterpriseId ? { enterpriseId } : {}),
    request: plan.objective || firstStep?.instruction,
    ...(choice.typeReference !== undefined ? { typeReference: choice.typeReference } : {}),
  };
}

/**
 * Refuses a workflow run before anything is written, or undefined.
 * SIDE EFFECT: Reads what the start check reads.
 */
export function refuseWorkflowStart(
  plan: Parameters<typeof workflowStartInput>[0],
  enterpriseId: string | undefined,
  choice: WorkflowStartChoice = {}
): string | undefined {
  const decision = checkTaskStart(workflowStartInput(plan, enterpriseId, choice));
  return decision.ok ? undefined : decision.message;
}

/**
 * Queues the first job for an existing workflow run.
 *
 * @param workflowRunId Existing workflow run id.
 * @param plan Resolved workflow execution plan.
 * @returns Queued job ids.
 *
 * SIDE EFFECT:
 * - Enqueues the first workflow job.
 * - May request operator approval.
 * - Appends the first workflow run step.
 */
export function queueWorkflowExecutionForRun(
  workflowRunId: string,
  plan: WorkflowExecutionPlan,
  inputArtefactRefs: readonly string[] = [],
  enterpriseId?: string,
  choice: WorkflowStartChoice = {}
): readonly string[] {
  const firstStep =
    plan.steps[0];

  if (!firstStep) {
    throw new Error(
      "Workflow execution plan must contain at least one step"
    );
  }

  const isOperatorStep =
    firstStep.archetype === "operator";

  const startBlocked =
    refuseStartIfNotReady({
      enterpriseId,
    });
  if (startBlocked) {
    throw new Error(startBlocked);
  }

  // The one start check (task/taskStartCheck.ts), through the one gate.
  const { job: queued, heldForGoAhead } =
    startGatedJobOrThrow({
      task: firstStep.instruction,
      worker: firstStep.workerName,
      start: workflowStartInput(plan, enterpriseId, choice),
      routing: {
        requiredCapabilities:
          isOperatorStep
            ? [
                "human-review",
              ]
            : undefined,

        selectedWorker:
          firstStep.workerName,

        routingReason:
          `Planner selected ${firstStep.workerName}`,

        workflowRunId,

        workflowName:
          plan.objective,

        workflowStepIndex:
          0,

        workflowStepCount:
          plan.steps.length,

        workflowBaseTask:
          plan.objective,

        workflowPlan:
          plan,

        enterpriseId,

        // A Workflow step never searches: a plan may be written by a model,
        // and only a person's own words may be searched (S4).

        reviewLoop:
          createInitialReviewLoopMetadataForStep(
            plan,
            workflowRunId,
            firstStep.workerName
          ),

        requiredApprovals:
          isOperatorStep
            ? 1
            : undefined,

        inputArtefactRefs:
          inputArtefactRefs.length
            ? [
                ...inputArtefactRefs,
              ]
            : undefined,
      },
    });

  if (isOperatorStep && !heldForGoAhead) {
    requestJobApproval(
      queued.id
    );
  }
  const job = getJob(queued.id) ?? queued;

  appendRunStep(
    workflowRunId,
    {
      index:
        0,

      capability:
        firstStep.archetype,

      task:
        firstStep.instruction,

      jobId:
        job.id,

      worker:
        firstStep.workerName,

      status:
        isOperatorStep || heldForGoAhead
          ? "awaiting_approval"
          : "queued",
    }
  );

  return [
    job.id,
  ];
}

/**
 * Queues the first job for a workflow execution plan.
 *
 * @param plan Resolved workflow execution plan.
 * @returns Workflow run id and queued job ids.
 *
 * SIDE EFFECT:
 * - Creates a workflow run.
 * - Enqueues the first workflow job.
 * - May request operator approval.
 * - Appends the first workflow run step.
 */
export function queueWorkflowExecution(
  plan: WorkflowExecutionPlan,
  inputArtefactRefs: readonly string[] = [],
  enterpriseId?: string,
  choice: WorkflowStartChoice = {}
): {
  readonly workflowRunId: string;
  readonly jobIds: readonly string[];
} {
  const startBlocked =
    refuseStartIfNotReady({
      enterpriseId,
    }) ??
    refuseWorkflowStart(
      plan,
      enterpriseId,
      choice
    );
  if (startBlocked) {
    throw new Error(startBlocked);
  }

  const run =
    createWorkflowRun(
      plan.objective,
      plan.explanation
    );

  return {
    workflowRunId:
      run.id,

    jobIds:
      queueWorkflowExecutionForRun(
        run.id,
        plan,
        inputArtefactRefs,
        enterpriseId,
        choice
      ),
  };
}

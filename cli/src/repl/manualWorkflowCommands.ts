// src/repl/manualWorkflowCommands.ts

import {
  createCapabilityWorkflow,
  createWorkflow,
  getWorkflow,
} from "../control/workflows";

import {
  handlePlannedWorkflowRunCommand,
} from "./plannedWorkflowRunCommand";

import {
  compileWorkflowDefinition,
} from "../control/workflowCompiler";

import {
  runCompiledWorkflow,
} from "../control/runCompiledWorkflow";

import {
  appendRunStep,
  createWorkflowRun,
} from "../runtime/workflowRunStore";

import {
  checkTaskStart,
  type StartDestination,
} from "../task/taskStartCheck";

import {
  startGatedJob,
} from "../task/startGatedJob";

import {
  parseWorkerCapabilities,
  parseWorkerCapability,
  selectWorkerForCapabilities,
} from "../control/workers";

import {
  broadcastEvent,
} from "../runtime/runtimeEventPublisher";

/**
 * Handles the /workflow command.
 *
 * @param args Command arguments.
 * @returns void
 *
 * SIDE EFFECT:
 * - Creates a workflow definition.
 * - Broadcasts runtime event.
 * - Writes CLI output.
 */
export function handleWorkflowCommand(
  args: readonly string[]
): void {
  const [
    name,
    ...steps
  ] = args;

  if (
    !name ||
    steps.length === 0
  ) {
    console.log(
      "Usage: /workflow <name> <a> <b> <c>"
    );

    return;
  }

  createWorkflow(
    name,
    steps
  );

  console.log(
    `workflow created: ${name} → ${steps.join(" → ")}`
  );

  broadcastEvent(
    "workflow.registered",
    "info",
    `Workflow registered: ${name}`
  );
}

/**
 * Handles the /workflow-cap command.
 *
 * @param args Command arguments.
 * @returns void
 *
 * SIDE EFFECT:
 * - Creates a capability workflow definition.
 * - Broadcasts runtime event.
 * - Writes CLI output.
 */
export function handleWorkflowCapCommand(
  args: readonly string[]
): void {
  const [
    name,
    ...capabilities
  ] = args;

  if (
    !name ||
    capabilities.length === 0
  ) {
    console.log(
      "Usage: /workflow-cap <name> <capability...>"
    );

    return;
  }

  createCapabilityWorkflow(
    name,
    capabilities
  );

  console.log(
    `capability workflow created: ${name} → ${capabilities.join(" → ")}`
  );

  broadcastEvent(
    "workflow.registered",
    "info",
    `Capability workflow registered: ${name}`
  );
}

/**
 * Handles the /run-cap command.
 *
 * @param args Command arguments.
 * @returns void
 *
 * SIDE EFFECT:
 * - Creates a workflow run.
 * - Enqueues the first capability job.
 * - Appends workflow run step state.
 * - Broadcasts runtime event.
 * - Writes CLI output.
 */
export function handleRunCapCommand(
  args: readonly string[]
): void {
  const [
    wfName,
    ...allTaskParts
  ] = args;

  // --type <work type>: the person's pick, which the one start check needs
  // when an AI worker takes the first step (task/taskStartCheck.ts).
  const typeIndex =
    allTaskParts.indexOf("--type");
  const typeReference =
    typeIndex === -1
      ? undefined
      : allTaskParts[typeIndex + 1];
  const taskParts =
    typeIndex === -1
      ? allTaskParts
      : allTaskParts.filter(
          (_part, index) =>
            index !== typeIndex &&
            index !== typeIndex + 1
        );

  const task =
    taskParts.join(" ");

  if (
    !wfName ||
    !task ||
    (typeIndex !== -1 && !typeReference)
  ) {
    console.log(
      'Usage: /run-cap <workflow> "<task>" --type <work type>'
    );

    return;
  }

  const workflow =
    getWorkflow(
      wfName
    );

  if (!workflow) {
    console.log(
      `workflow not found: ${wfName}`
    );

    return;
  }

  if (workflow.mode === "planned") {
    console.log(
      `${wfName} is a planned workflow. Planned workflow execution is not enabled yet.`
    );

    return;
  }

  if (workflow.mode !== "capability") {
    console.log(
      `${wfName} is not a capability workflow`
    );

    return;
  }

  const [
    firstCapabilityRaw,
  ] = workflow.steps;

  if (!firstCapabilityRaw) {
    console.log(
      `capability workflow is empty: ${wfName}`
    );

    return;
  }

  const capability =
    parseWorkerCapability(
      firstCapabilityRaw
    );

  const worker =
    selectWorkerForCapabilities([
      capability,
    ]);

  if (!worker) {
    console.log(
      `no worker found for capability: ${capability}`
    );

    return;
  }

  // The one start check, before the run is written (task/taskStartCheck.ts).
  const destination: StartDestination =
    worker.kind === "human"
      ? "person"
      : worker.kind === "workflow"
        ? "workflow"
        : "ai";
  const start = {
    path: "workflow" as const,
    origin: "person" as const,
    destination,
    request: task,
    ...(typeReference !== undefined ? { typeReference } : {}),
  };
  const checked =
    checkTaskStart(start);
  if (!checked.ok) {
    console.log(checked.message);
    return;
  }

  const run =
    createWorkflowRun(
      workflow.name
    );

  console.log(
    `workflow run created: ${run.id}`
  );

  const stepTask =
    `[${workflow.name} step 1/${workflow.steps.length}: ${capability}] ${task}`;

  const outcome =
    startGatedJob({
      task: stepTask,
      worker: worker.name,
      routing: {
        requiredCapabilities: [
          capability,
        ],
        selectedWorker:
          worker.name,
        routingReason:
          `Workflow ${workflow.name} selected first worker matching: ${capability}`,
        workflowRunId:
          run.id,
        workflowName:
          workflow.name,
        workflowStepIndex:
          0,
        workflowStepCount:
          workflow.steps.length,
        workflowBaseTask:
          task,
        workflowCapabilities:
          parseWorkerCapabilities([
            ...workflow.steps,
          ]),
      },
      start,
    });
  if (!outcome.started) {
    console.log(outcome.message);
    return;
  }
  const job = outcome.job;

  appendRunStep(
    run.id,
    {
      index: 0,
      capability,
      task: stepTask,
      jobId: job.id,
      worker: worker.name,
      status: outcome.heldForGoAhead ? "awaiting_approval" : "queued",
    }
  );

  console.log(
    outcome.heldForGoAhead
      ? `step waiting for a go-ahead: ${capability} -> ${worker.displayName ?? worker.name}. This is the first Task at this business. To give it: /approve ${job.id} --as "<your name>"`
      : `step queued: ${capability} -> ${worker.displayName ?? worker.name}`
  );

  broadcastEvent(
    "workflow.run",
    "success",
    `Capability workflow run queued: ${workflow.name} ${run.id}`
  );
}

/**
 * Handles the /run command.
 *
 * @param args Command arguments.
 * @returns void
 *
 * SIDE EFFECT:
 * - Runs a compiled worker workflow.
 * - Broadcasts runtime event.
 * - Writes CLI output.
 */
export function handleRunCommand(
  args: readonly string[]
): void {
  const wfName =
    args[0] === "--auto-workers"
      ? args[1]
      : args[0];

  if (!wfName) {
    console.log(
      'Usage: /run [--auto-workers] <workflow> "<task>"'
    );

    return;
  }

  if (
    handlePlannedWorkflowRunCommand(
      args
    )
  ) {
    return;
  }

  try {
    const workflow =
      getWorkflow(
        wfName
      );

    if (!workflow) {
      console.log(
        `workflow not found: ${wfName}`
      );

      return;
    }

    if (workflow.mode === "planned") {
      console.log(
        `${wfName} is a planned workflow. Planned workflow execution is not enabled yet.`
      );

      return;
    }

    if (workflow.mode !== "worker") {
      console.log(
        `${wfName} is not a worker workflow`
      );

      return;
    }

    const compiled =
      compileWorkflowDefinition(
        workflow.name,
        [
          ...workflow.steps,
        ]
      );

    const run =
      runCompiledWorkflow(
        compiled
      );

    console.log(
      `running workflow: ${wfName}`
    );

    console.log(
      `# run created: ${run.id}`
    );

    broadcastEvent(
      "workflow.run",
      "success",
      `Workflow run completed: ${wfName} #${run.id}`
    );
  } catch (err: unknown) {
    console.log(
      `compile error: ${
        err instanceof Error
          ? err.message
          : String(err)
      }`
    );
  }
}
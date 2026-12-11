import {
  listJobs,
} from "../runtime/jobQueue";

import {
  listWorkers,
  type WorkerCapability,
} from "../control/workers";

import {
  WorkStreamEntry,
} from "./uiState";

import {
  getWorker,
} from "../control/workers";

import {
  filterWorkersByCapability,
  formatWorkerInspection,
  formatWorkersByCapability,
  resolveWorkerCapabilityFilter,
} from "../repl/workerInspectionCommands";

type UiWorker =
  ReturnType<typeof listWorkers>[number];

/** Above this count, bare `/workers` shows a summary-first fleet view (use `/workers all` for the full list). */
export const FLEET_SUMMARY_THRESHOLD = 20;

const ACTIVE_JOB_STATUSES: ReadonlySet<string> = new Set([
  "queued",
  "running",
  "awaiting_review",
  "awaiting_approval",
  "awaiting_human_task",
  "awaiting_artefact_approval",
  "awaiting_revision",
]);

const CANONICAL_ARCHETYPE_ORDER: readonly string[] = [
  "assistant",
  "analyst",
  "creator",
  "guardian",
  "observer",
  "reviewer",
  "researcher",
  "planner",
  "operator",
];

/**
 * Formats a human-to-AI oversight ratio cleanly without ever rounding to `1:0`.
 *
 * Params:
 * - humanCount: Number of registered Human Workers.
 * - aiCount: Number of registered AI Workers.
 *
 * Returns:
 * - Ratio label (e.g. `1:40 ratio` or `3:1 ratio`), or undefined if either side is 0.
 *
 * PURE: No side effects.
 */
export function formatHumanToAiRatio(
  humanCount: number,
  aiCount: number
): string | undefined {
  if (humanCount <= 0 || aiCount <= 0) return undefined;
  if (aiCount >= humanCount) {
    const perHuman = aiCount / humanCount;
    const formatted =
      perHuman >= 10 || Number.isInteger(perHuman)
        ? String(Math.round(perHuman))
        : String(Number(perHuman.toFixed(1)));
    return `1:${formatted} ratio`;
  }
  const perAi = humanCount / aiCount;
  const formatted =
    perAi >= 10 || Number.isInteger(perAi)
      ? String(Math.round(perAi))
      : String(Number(perAi.toFixed(1)));
  return `${formatted}:1 ratio`;
}

function buildActiveJobCountByWorker(): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  for (const job of listJobs()) {
    if (!job.worker || !ACTIVE_JOB_STATUSES.has(job.status)) continue;
    counts.set(job.worker, (counts.get(job.worker) ?? 0) + 1);
  }
  return counts;
}

/**
 * Purpose: Formats worker capabilities for compact terminal display.
 *
 * Params:
 * - capabilities: Worker capabilities.
 * - limit: Maximum number of capabilities to show.
 *
 * Returns:
 * - Compact capability summary.
 *
 * PURE: No side effects.
 */
export function formatWorkerCapabilities(
  capabilities: readonly string[] | undefined,
  limit: number
): string {
  if (!capabilities || capabilities.length === 0) {
    return "none";
  }

  const visible =
    capabilities.slice(
      0,
      limit
    );

  const remaining =
    capabilities.length - visible.length;

  if (remaining <= 0) {
    return visible.join(", ");
  }

  return `${visible.join(", ")} +${remaining} more`;
}

/**
 * Purpose: Formats worker refinement text for display.
 *
 * Params:
 * - refinement: Optional worker-specific refinement text.
 *
 * Returns:
 * - Display text for refinement.
 *
 * PURE: No side effects.
 */
export function formatWorkerRefinement(
  refinement: string | undefined
): string {
  return refinement && refinement.trim().length > 0
    ? refinement.trim()
    : "none";
}

/**
 * Purpose: Formats Worker availability as display status.
 *
 * Params:
 * - availability: Worker availability.
 *
 * Returns:
 * - Display status.
 *
 * PURE: No side effects.
 */
export function formatUiWorkerStatus(
  availability: string | undefined
): string {
  const value =
    availability ?? "available";

  return value
    .slice(
      0,
      1
    )
    .toUpperCase() +
    value.slice(
      1
    );
}

/**
 * Purpose: Counts current active Jobs assigned to a Worker.
 *
 * Params:
 * - worker: Worker to inspect.
 *
 * Returns:
 * - Current active Job count.
 *
 * SIDE EFFECT:
 * - Reads Job queue.
 */
export function countUiCurrentWorkerJobs(
  worker: UiWorker
): number {
  const workerName =
    worker.displayName ?? worker.name;

  return listJobs().filter(
    (job) =>
      job.worker === workerName &&
      ACTIVE_JOB_STATUSES.has(
        job.status
      )
  ).length;
}

/**
 * Purpose: Formats one Chapter 6 Worker item.
 *
 * Params:
 * - worker: Registered worker.
 * - index: Worker index.
 * - activeJobCount: Optional precomputed active Job count to avoid repeated queue scans.
 *
 * Returns:
 * - Worker list item.
 *
 * SIDE EFFECT:
 * - Reads Job queue for current Job count when `activeJobCount` is omitted.
 */
export function formatChapterWorkerItem(
  worker: UiWorker,
  index: number,
  activeJobCount?: number
): string {
  const currentTasks =
    activeJobCount ?? countUiCurrentWorkerJobs(worker);
  return [
    `${index + 1}.`,
    `  ${worker.displayName ?? worker.name}`,
    `  Type:         ${worker.kind === "human" ? "Human" : "AI"}`,
    // "none" rather than "unknown": a person added as "just do the tasks
    // they're given" is deliberately given no archetype, and Arturo knows that
    // perfectly well. "unknown" read as missing data in /workers.
    `  Archetype:    ${worker.archetype ?? "none"}`,
    ...(worker.kind === "human"
      ? [
          `  Participation: ${worker.humanMode ?? "task"}`,
          `  Email:        ${worker.email ?? "none"}`,
        ]
      : []),
    `  Availability: ${worker.availability ?? "available"}`,
    `  Status:       ${formatUiWorkerStatus(
      worker.availability
    )}`,
    `  Current Tasks: ${currentTasks}`,
  ].join("\n");
}

function compareArchetypes(a: string, b: string): number {
  const ai = CANONICAL_ARCHETYPE_ORDER.indexOf(a);
  const bi = CANONICAL_ARCHETYPE_ORDER.indexOf(b);
  if (ai !== -1 && bi !== -1) return ai - bi;
  if (ai !== -1) return -1;
  if (bi !== -1) return 1;
  return a.localeCompare(b);
}

/**
 * Formats a summary-first fleet view when more than `FLEET_SUMMARY_THRESHOLD`
 * Workers are registered: all Human Workers in full, AI Workers grouped by
 * single archetype with availability and `email-read` counts, and a pointer
 * to `/workers all` for the full untruncated roster.
 *
 * PURE: Uses precomputed active job counts.
 */
function formatFleetWorkerSummary(
  workers: readonly UiWorker[],
  activeCounts: ReadonlyMap<string, number>
): string {
  const humans = workers.filter((worker) => worker.kind === "human");
  const aiWorkers = workers.filter((worker) => worker.kind === "ai" || !worker.kind);
  const workflowWorkers = workers.filter((worker) => worker.kind === "workflow");

  const ratioLabel = formatHumanToAiRatio(humans.length, aiWorkers.length);
  const ratioPart = ratioLabel ? ` · ${ratioLabel}` : "";
  const headerCounts = [
    `${humans.length} human${humans.length === 1 ? "" : "s"}`,
    `${aiWorkers.length} AI`,
    ...(workflowWorkers.length > 0 ? [`${workflowWorkers.length} workflow`] : []),
  ].join(" · ");

  const lines: string[] = [
    `Workers — ${workers.length} total (${headerCounts}${ratioPart})`,
    "",
  ];

  lines.push(`Human Workers (${humans.length}):`);
  if (humans.length === 0) {
    lines.push("  none registered");
  } else {
    for (const human of humans) {
      const label = human.displayName ?? human.name;
      const mode = human.humanMode ?? "task";
      const status = formatUiWorkerStatus(human.availability);
      const taskCount = activeCounts.get(label) ?? 0;
      const emailReadTag = human.capabilities?.includes("email-read") ? " · email-read" : "";
      lines.push(
        `  ${label} · ${mode} · ${status}${emailReadTag} · ${taskCount} current task${taskCount === 1 ? "" : "s"}`
      );
    }
  }

  lines.push("");
  lines.push(`AI Workers (${aiWorkers.length}) by archetype:`);
  if (aiWorkers.length === 0) {
    lines.push("  none registered");
  } else {
    const groups = new Map<string, UiWorker[]>();
    for (const worker of aiWorkers) {
      const key = worker.archetype ?? "none";
      const list = groups.get(key);
      if (list) list.push(worker);
      else groups.set(key, [worker]);
    }
    const sortedKeys = [...groups.keys()].sort(compareArchetypes);
    for (const archetype of sortedKeys) {
      const group = groups.get(archetype)!;
      const available = group.filter((worker) => (worker.availability ?? "available") === "available").length;
      const emailRead = group.filter((worker) => worker.capabilities?.includes("email-read")).length;
      const emailReadNote = emailRead > 0 ? ` · ${emailRead} with email-read` : "";
      lines.push(`  ${archetype}: ${group.length} AI (${available} available${emailReadNote})`);
    }
  }

  if (workflowWorkers.length > 0) {
    lines.push("");
    lines.push(`Workflow Workers (${workflowWorkers.length}):`);
    for (const wf of workflowWorkers) {
      lines.push(`  ${wf.displayName ?? wf.name} · ${formatUiWorkerStatus(wf.availability)}`);
    }
  }

  const emailReadTotal = workers.filter((worker) => worker.capabilities?.includes("email-read")).length;
  lines.push("");
  lines.push(
    `email-read permission: ${emailReadTotal} of ${workers.length} Workers`
  );
  lines.push(
    'Run /workers all to list every Worker, or /workers inspect "<worker-name>" for one.'
  );

  return lines.join("\n");
}

/**
 * Purpose: Converts a runtime worker into a UI work stream entry.
 *
 * Params:
 * - worker: Runtime worker record.
 *
 * Returns:
 * - Work stream entry representing the worker.
 *
 * PURE: No side effects.
 */
export function createWorkerWorkStreamEntry(
  worker: UiWorker
): WorkStreamEntry {
  return {
    actor: worker.displayName ?? worker.name,
    label: `${worker.kind} · ${worker.archetype ?? "no archetype"}`,
    body: [
      `name: ${worker.name}`,
      `model: ${worker.model ?? "none"}`,
      `availability: ${worker.availability ?? "available"}`,
      `trusted: ${worker.trust ? "yes" : "no"}`,
      `capabilities: ${formatWorkerCapabilities(
        worker.capabilities,
        5
      )}`,
      `refinement: ${formatWorkerRefinement(
        worker.refinement
      )}`,
    ].join("\n"),
  };
}

export type WorkerListOptions = {
  readonly showAll?: boolean;
};

/**
 * Purpose: Converts workers into one Chapter 6 UI work stream entry.
 *
 * Params:
 * - workers: Runtime workers.
 * - options: Optional display controls (`showAll: true` bypasses fleet summary grouping).
 *
 * Returns:
 * - Work stream entries for workers, or an empty-state message.
 *
 * SIDE EFFECT:
 * - Reads Job queue for current Job counts.
 */
export function createWorkerEntries(
  workers: readonly UiWorker[],
  options: WorkerListOptions = {}
): readonly WorkStreamEntry[] {
  if (workers.length === 0) {
    return [
      {
        actor: "Arturo",
        label: "Workers",
        body: "No workers found.",
      },
    ];
  }

  const activeCounts = buildActiveJobCountByWorker();

  if (workers.length > FLEET_SUMMARY_THRESHOLD && !options.showAll) {
    return [
      {
        actor: "Arturo",
        label: "Workers",
        body: formatFleetWorkerSummary(workers, activeCounts),
      },
    ];
  }

  return [
    {
      actor: "Arturo",
      label: "Workers",
      body: [
        "Workers",
        "",
        workers
          .map((worker, index) =>
            formatChapterWorkerItem(
              worker,
              index,
              activeCounts.get(worker.displayName ?? worker.name) ?? 0
            )
          )
          .join("\n\n"),
      ].join("\n"),
    },
  ];
}

/**
 * Purpose: Reads current workers for the terminal UI.
 *
 * Params:
 * - options: Optional display controls (`showAll: true` bypasses fleet summary grouping).
 *
 * Returns:
 * - Work stream entries for current workers.
 *
 * SIDE EFFECT:
 * - Reads worker registry.
 */
export function readWorkerEntries(
  options: WorkerListOptions = {}
): readonly WorkStreamEntry[] {
  return createWorkerEntries(
    listWorkers(),
    options
  );
}

/**
 * Purpose: Reads one Worker inspection entry for the terminal UI.
 *
 * Params:
 * - args: Worker inspect command arguments.
 *
 * Returns:
 * - Work stream entry for Worker inspection, usage, or not-found.
 *
 * SIDE EFFECT:
 * - Reads worker registry.
 */
export function readWorkerInspectionEntry(
  args: readonly string[]
): WorkStreamEntry {
  const [
    name,
  ] = args;

  if (!name) {
    return {
      actor: "Arturo",
      label: "Usage",
      body: 'Use /workers inspect "<worker-name>"',
    };
  }

  const worker =
    getWorker(
      name
    );

  if (!worker) {
    return {
      actor: "Arturo",
      label: "Worker not found",
      body: `worker not found: ${name}`,
    };
  }

  return {
    actor: "Arturo",
    label: "Worker detail",
    body: formatWorkerInspection(
      worker
    ),
  };
}

/**
 * Purpose: Reads Workers filtered by capability for the terminal UI.
 *
 * Params:
 * - capabilityLabel: Human-facing capability label.
 *
 * Returns:
 * - Work stream entry containing matching Workers.
 *
 * SIDE EFFECT:
 * - Reads worker registry.
 */
export function readWorkersByCapabilityEntry(
  capabilityLabel: string
): WorkStreamEntry {
  let capability: WorkerCapability;
  try {
    capability =
      resolveWorkerCapabilityFilter(
        capabilityLabel
      );
  } catch (error) {
    return {
      actor: "Arturo",
      label: "Unknown capability",
      body: [
        error instanceof Error
          ? error.message
          : String(error),
        "Run /capabilities to list the accepted capability IDs.",
      ].join("\n"),
    };
  }

  return {
    actor: "Arturo",
    label: "Workers",
    body: formatWorkersByCapability(
      capabilityLabel,
      filterWorkersByCapability(
        listWorkers(),
        capability
      )
    ),
  };
}

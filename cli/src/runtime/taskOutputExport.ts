/**
 * Saves completed AI Task drafts as readable Markdown files in a clearly
 * quarantined unsigned-drafts folder (`~/Arturo drafts (unsigned)/`) so
 * operators can read drafts locally without confusing them with human-signed-off
 * exports (`~/Arturo signed-off/`).
 *
 * Default folder: `~/Arturo drafts (unsigned)/<business>/<function>/<YYYY-MM-DD> <task-id>.md`
 * Overridable with `ARTURO_OUTPUT_DIRECTORY`. Set `ARTURO_EXPORT_TASK_OUTPUTS=0`
 * to disable. During automated Vitest runs, draft saving only writes when
 * `ARTURO_OUTPUT_DIRECTORY` is explicitly supplied so tests never write to `~`.
 *
 * SIDE EFFECT: Writes one private Markdown draft atomically inside the resolved
 * drafts directory; never upgrades AI output to verified fact or signed export.
 */

import os from "node:os";
import path from "node:path";

import { getBusinessFunctionDefinition } from "../business/businessFunctionDefinitionStore";
import { formatNzTime } from "../core/nzTime";
import { getEnterprise } from "../enterprise/enterpriseStore";
import { sanitizedRecordSegment } from "../identity/ownerAuditRecord";
import { writePrivateFileAtomic } from "../storage/atomicFile";
import type { Job } from "./jobQueue";
import { passOnChecking, passOnOf } from "./passOnRules";
import { readResultSetAsideStanding } from "./resultSetAside";

/** Resolves the root folder where unsigned AI Task drafts are saved. PURE apart from env/homedir. */
export function resolveTaskOutputDirectory(
  environment: Readonly<Record<string, string | undefined>> = process.env
): string {
  const configured = environment.ARTURO_OUTPUT_DIRECTORY?.trim();
  return path.resolve(configured || path.join(os.homedir(), "Arturo drafts (unsigned)"));
}

/** Whether local file export is active for the current process environment. PURE. */
export function isTaskOutputExportEnabled(
  environment: Readonly<Record<string, string | undefined>> = process.env
): boolean {
  const flag = (environment.ARTURO_EXPORT_TASK_OUTPUTS ?? "").trim().toLowerCase();
  if (flag === "0" || flag === "false" || flag === "off") return false;
  if (environment.VITEST && !environment.ARTURO_OUTPUT_DIRECTORY?.trim()) return false;
  return true;
}

function dateStamp(timestamp: number): string {
  const date = new Date(timestamp);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Formats one completed Task as a provenance-labelled Markdown document. PURE. */
export function formatTaskOutputMarkdown(input: {
  readonly job: Job;
  readonly businessName: string;
  readonly functionLabel: string;
  readonly completedAt: number;
  readonly aiReviewNote?: string;
}): string {
  const title = input.job.task.replace(/\s+/g, " ").trim().slice(0, 120) || input.job.id;
  const worker = input.job.worker ?? input.job.selectedWorker ?? "Unassigned";
  const body = (input.job.rawOutput ?? input.job.output ?? "").trim();

  return [
    `# ${title}`,
    "",
    "> **UNSIGNED AI DRAFT — NOT SIGNED OFF OR EXPORTED FOR EXTERNAL USE**",
    "",
    `- **Business:** ${input.businessName}`,
    `- **Function:** ${input.functionLabel}`,
    `- **Worker:** ${worker}`,
    `- **Task ID:** ${input.job.id}`,
    `- **Completed:** ${formatNzTime(input.completedAt)}`,
    "- **Evidence status:** Unverified AI output — review before external use",
    ...(input.aiReviewNote ? [`- **AI review:** ${input.aiReviewNote}`] : []),
    "",
    "---",
    "",
    body,
    "",
  ].join("\n");
}

export type TaskOutputExportResult =
  | { readonly exported: true; readonly filePath: string }
  | { readonly exported: false; readonly reason: string };

/**
 * Exports one completed Task's result to a path-contained Markdown file under
 * the configured output folder. Never throws: returns `{ exported: false, reason }`
 * on any refusal or I/O error so Task completion is never disrupted.
 *
 * SIDE EFFECT: Writes one Markdown file on disk.
 */
export function exportCompletedTaskOutput(
  job: Job,
  environment: Readonly<Record<string, string | undefined>> = process.env,
  options: { readonly aiReviewNote?: string } = {}
): TaskOutputExportResult {
  if (!isTaskOutputExportEnabled(environment)) {
    return { exported: false, reason: "disabled" };
  }
  const content = (job.rawOutput ?? job.output ?? "").trim();
  if (job.status !== "completed" || !content) {
    return { exported: false, reason: "no-result" };
  }
  if (readResultSetAsideStanding(job).state === "set_aside") {
    return { exported: false, reason: "set-aside" };
  }
  // Gate checks record verdicts in Arturo rather than cluttering the outputs folder.
  if (passOnChecking(job.id)?.gate) {
    return { exported: false, reason: "gate-check" };
  }
  // A result awaiting or rejected by a low-risk AI gate is never exported; only
  // results the reviewer passed (or whose pass-on was stopped) are written.
  const delivery = passOnOf(job.id);
  if (delivery?.gate && !delivery.stopped && delivery.verdict !== "pass") {
    return {
      exported: false,
      reason: delivery.verdict === "reject" ? "gate-rejected" : "awaiting-gate",
    };
  }

  const rootDir = resolveTaskOutputDirectory(environment);
  const enterprise = job.enterpriseId ? getEnterprise(job.enterpriseId) : undefined;
  const businessName = enterprise?.name ?? job.enterpriseId ?? "General";
  const fnDef = job.businessFunctionId ? getBusinessFunctionDefinition(job.businessFunctionId) : undefined;
  const functionLabel = fnDef?.label ?? job.businessFunctionId ?? "Tasks";
  const completedAt = job.completedAt ?? Date.now();

  const businessSegment = sanitizedRecordSegment(businessName);
  const functionSegment = sanitizedRecordSegment(functionLabel);
  const taskSegment = sanitizedRecordSegment(job.id);
  const fileName = `${dateStamp(completedAt)} ${taskSegment}.md`;

  const resolvedRoot = path.resolve(rootDir);
  const resolvedFile = path.resolve(resolvedRoot, businessSegment, functionSegment, fileName);
  if (!resolvedFile.startsWith(`${resolvedRoot}${path.sep}`)) {
    return { exported: false, reason: "path-outside-root" };
  }

  const markdown = formatTaskOutputMarkdown({
    job,
    businessName,
    functionLabel,
    completedAt,
    aiReviewNote: options.aiReviewNote,
  });

  try {
    writePrivateFileAtomic(resolvedFile, markdown);
    return { exported: true, filePath: resolvedFile };
  } catch (error) {
    return {
      exported: false,
      reason: error instanceof Error ? error.message : String(error),
    };
  }
}

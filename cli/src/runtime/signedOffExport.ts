/**
 * Exports a Task's finished output to a dedicated signed-off folder ONLY after
 * a real human records a verified sign-off (`/task signoff`).
 *
 * Default folder: `~/Arturo signed-off/<business>/<function>/<YYYY-MM-DD> <task-id>.md`
 * Overridable via `ARTURO_SIGNED_OFF_DIRECTORY`. Set `ARTURO_EXPORT_SIGNED_OFF=0`
 * to disable. During Vitest runs, export only writes when
 * `ARTURO_SIGNED_OFF_DIRECTORY` is explicitly set so tests never touch `~`.
 *
 * External outbound bridges (such as `examples/email-outbound-bridge/`) watch
 * this folder — never `~/Arturo outputs/` — so unsigned AI drafts and AI-only
 * acceptances can never trigger an outbound draft or email.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { parseArtefactReference } from "../artefacts/artefact";
import { getArtefactVersion } from "../artefacts/artefactStore";
import { getBusinessFunctionDefinition } from "../business/businessFunctionDefinitionStore";
import { formatNzTime } from "../core/nzTime";
import { getEnterprise } from "../enterprise/enterpriseStore";
import { sanitizedRecordSegment } from "../identity/ownerAuditRecord";
import { writePrivateFileAtomic } from "../storage/atomicFile";
import { getJob, type Job } from "./jobQueue";
import { hashResult, readResultSignOffStanding } from "./resultSignOff";
import { getLocalApprovalSigningSecret } from "./runtimeSecrets";
import { withoutEvidenceBanner } from "./taskExecutor";

export type EmailSubmissionOrigin = {
  readonly from: string;
  readonly subject: string;
  readonly messageId?: string;
  readonly sourceArtefactRef: string;
};

/** Resolves the root folder where human-signed-off outputs are saved. PURE apart from env/homedir. */
export function resolveSignedOffOutputDirectory(
  environment: Readonly<Record<string, string | undefined>> = process.env
): string {
  const configured = environment.ARTURO_SIGNED_OFF_DIRECTORY?.trim();
  return path.resolve(configured || path.join(os.homedir(), "Arturo signed-off"));
}

/** Whether signed-off folder export is enabled for this process. PURE. */
export function isSignedOffExportEnabled(
  environment: Readonly<Record<string, string | undefined>> = process.env
): boolean {
  const flag = (environment.ARTURO_EXPORT_SIGNED_OFF ?? "").trim().toLowerCase();
  if (flag === "0" || flag === "false" || flag === "off") return false;
  if (environment.VITEST && !environment.ARTURO_SIGNED_OFF_DIRECTORY?.trim()) return false;
  return true;
}

function dateStamp(timestamp: number): string {
  const date = new Date(timestamp);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Parses the provenance header written by `examples/email-intake-bridge/`
 * from an intake Markdown file. Returns undefined if the text is not an
 * email-intake submission. PURE.
 */
export function parseEmailIntakeHeader(
  content: string,
  sourceArtefactRef: string
): EmailSubmissionOrigin | undefined {
  const head = content.slice(0, 4096);
  if (!/-\s+\*\*Source:\*\*\s+External email\b/i.test(head)) return undefined;
  const fromMatch = head.match(/^-\s+\*\*From:\*\*\s+(.+)$/m);
  if (!fromMatch?.[1]?.trim()) return undefined;
  const subjectMatch = head.match(/^#\s+(.+)$/m);
  const msgIdMatch = head.match(/^-\s+\*\*Message-ID:\*\*\s+(.+)$/m);
  return {
    from: fromMatch[1].trim(),
    subject: subjectMatch?.[1]?.trim() || "Your submission",
    ...(msgIdMatch?.[1]?.trim() ? { messageId: msgIdMatch[1].trim() } : {}),
    sourceArtefactRef,
  };
}

/**
 * Walks backward along `sourceTaskId` (e.g. Dialogue Polisher -> Fact Checker
 * -> Story Writer) to locate an originating email-submission Artefact if this
 * Task chain began from an emailed submission. Never follows symlinks.
 *
 * SIDE EFFECT: Reads job store, artefact store, and at most the header of one local file.
 */
export function traceEmailSubmissionOrigin(job: Job): EmailSubmissionOrigin | undefined {
  const visited = new Set<string>();
  let current: Job | undefined = job;

  for (let depth = 0; depth < 12 && current && !visited.has(current.id); depth += 1) {
    visited.add(current.id);
    for (const refText of current.inputArtefactRefs ?? []) {
      try {
        const ref = parseArtefactReference(refText);
        const version = getArtefactVersion(ref);
        if (!version?.localPath) continue;
        const stat = fs.lstatSync(version.localPath);
        if (stat.isSymbolicLink() || !stat.isFile()) continue;
        const text = fs.readFileSync(version.localPath, "utf8");
        const origin = parseEmailIntakeHeader(text, refText);
        if (origin) return origin;
      } catch {
        // Missing or unreadable source file never disrupts sign-off.
      }
    }
    current = current.sourceTaskId ? getJob(current.sourceTaskId) : undefined;
  }

  return undefined;
}

/** Computes SHA-256 over the trimmed exported body text. PURE. */
export function hashSignedOffBody(rawBody: string): string {
  return crypto.createHash("sha256").update(rawBody.trim(), "utf8").digest("hex");
}

/**
 * Computes the domain-separated HMAC-SHA256 over a signed-off export's routing,
 * attribution, and body hash so external bridges (such as
 * `examples/email-outbound-bridge/`) verify authenticity rather than trusting
 * folder contents. PURE.
 */
export function computeSignedOffExportHmac(
  fields: {
    readonly businessName: string;
    readonly functionLabel: string;
    readonly taskId: string;
    readonly signedOffBy: string;
    readonly signedAtText: string;
    readonly resultSha256: string;
    readonly bodySha256: string;
    readonly replyToFrom?: string;
    readonly originalSubject?: string;
    readonly inReplyTo?: string;
  },
  secret: string
): string {
  const payload = JSON.stringify({
    purpose: "signed-off-export",
    version: 1,
    businessName: fields.businessName,
    functionLabel: fields.functionLabel,
    taskId: fields.taskId,
    signedOffBy: fields.signedOffBy,
    signedAtText: fields.signedAtText,
    resultSha256: fields.resultSha256,
    bodySha256: fields.bodySha256,
    replyToFrom: fields.replyToFrom ?? null,
    originalSubject: fields.originalSubject ?? null,
    inReplyTo: fields.inReplyTo ?? null,
  });
  return crypto.createHmac("sha256", secret).update(payload, "utf8").digest("hex");
}

/** Formats one human-signed-off Task as a self-contained Markdown document. PURE. */
export function formatSignedOffMarkdown(input: {
  readonly job: Job;
  readonly businessName: string;
  readonly functionLabel: string;
  readonly signedOffBy: string;
  readonly signedAt: number;
  readonly resultSha256: string;
  readonly emailOrigin?: EmailSubmissionOrigin;
  readonly signingSecret?: string;
}): string {
  const title =
    input.emailOrigin?.subject ||
    input.job.task.replace(/\s+/g, " ").trim().slice(0, 120) ||
    input.job.id;
  const worker = input.job.worker ?? input.job.selectedWorker ?? "Unassigned";
  const rawBody = (input.job.rawOutput ?? withoutEvidenceBanner(input.job.output) ?? input.job.output ?? "").trim();
  const signedAtText = formatNzTime(input.signedAt);
  const bodySha256 = hashSignedOffBody(rawBody);
  const secret = input.signingSecret ?? getLocalApprovalSigningSecret();
  const exportHmac = computeSignedOffExportHmac(
    {
      businessName: input.businessName,
      functionLabel: input.functionLabel,
      taskId: input.job.id,
      signedOffBy: input.signedOffBy,
      signedAtText,
      resultSha256: input.resultSha256,
      bodySha256,
      replyToFrom: input.emailOrigin?.from,
      originalSubject: input.emailOrigin?.subject,
      inReplyTo: input.emailOrigin?.messageId,
    },
    secret
  );

  return [
    `# ${title}`,
    "",
    `- **Business:** ${input.businessName}`,
    `- **Function:** ${input.functionLabel}`,
    `- **Task ID:** ${input.job.id}`,
    `- **Worker:** ${worker}`,
    `- **Signed off by:** ${input.signedOffBy}`,
    `- **Signed off at:** ${signedAtText}`,
    `- **Result SHA-256:** ${input.resultSha256}`,
    `- **Export Body SHA-256:** ${bodySha256}`,
    `- **Export HMAC-SHA256:** ${exportHmac}`,
    ...(input.emailOrigin
      ? [
          `- **Reply-To-From:** ${input.emailOrigin.from}`,
          `- **Original-Subject:** ${input.emailOrigin.subject}`,
          ...(input.emailOrigin.messageId ? [`- **In-Reply-To:** ${input.emailOrigin.messageId}`] : []),
          `- **Source Artefact:** ${input.emailOrigin.sourceArtefactRef}`,
        ]
      : []),
    "",
    "---",
    "",
    rawBody,
    "",
  ].join("\n");
}

export type SignedOffExportResult =
  | { readonly exported: true; readonly filePath: string; readonly hasEmailOrigin: boolean }
  | { readonly exported: false; readonly reason: string };

/**
 * Exports one human-signed-off Task into `~/Arturo signed-off/`.
 * Refuses (fail-closed) unless `readResultSignOffStanding(job).state === "signed"`.
 * Never throws so sign-off recording is never disrupted.
 *
 * SIDE EFFECT: Writes one private Markdown file atomically inside the signed-off folder.
 */
export function exportSignedOffTaskOutput(
  input: {
    readonly job: Job;
    readonly signedOffBy: string;
    readonly signedAt?: number;
  },
  environment: Readonly<Record<string, string | undefined>> = process.env
): SignedOffExportResult {
  if (!isSignedOffExportEnabled(environment)) {
    return { exported: false, reason: "disabled" };
  }
  const standing = readResultSignOffStanding(input.job);
  if (standing.state !== "signed") {
    return { exported: false, reason: "not-human-signed-off" };
  }
  const content = (input.job.rawOutput ?? input.job.output ?? "").trim();
  if (!content) {
    return { exported: false, reason: "no-result" };
  }

  const rootDir = resolveSignedOffOutputDirectory(environment);
  const enterprise = input.job.enterpriseId ? getEnterprise(input.job.enterpriseId) : undefined;
  const businessName = enterprise?.name ?? input.job.enterpriseId ?? "General";
  const fnDef = input.job.businessFunctionId ? getBusinessFunctionDefinition(input.job.businessFunctionId) : undefined;
  const functionLabel = fnDef?.label ?? input.job.businessFunctionId ?? "Tasks";
  const signedAt = input.signedAt ?? standing.signOff.timestamp ?? Date.now();
  const resultSha256 = hashResult(input.job.output ?? input.job.rawOutput ?? "");
  const emailOrigin = traceEmailSubmissionOrigin(input.job);

  const businessSegment = sanitizedRecordSegment(businessName);
  const functionSegment = sanitizedRecordSegment(functionLabel);
  const taskSegment = sanitizedRecordSegment(input.job.id);
  const fileName = `${dateStamp(signedAt)} ${taskSegment}.md`;

  const resolvedRoot = path.resolve(rootDir);
  const resolvedFile = path.resolve(resolvedRoot, businessSegment, functionSegment, fileName);
  if (!resolvedFile.startsWith(`${resolvedRoot}${path.sep}`)) {
    return { exported: false, reason: "path-outside-root" };
  }

  const markdown = formatSignedOffMarkdown({
    job: input.job,
    businessName,
    functionLabel,
    signedOffBy: input.signedOffBy,
    signedAt,
    resultSha256,
    emailOrigin,
  });

  try {
    writePrivateFileAtomic(resolvedFile, markdown);
    return { exported: true, filePath: resolvedFile, hasEmailOrigin: Boolean(emailOrigin) };
  } catch (error) {
    return {
      exported: false,
      reason: error instanceof Error ? error.message : String(error),
    };
  }
}

import { formatNzTime } from "../core/nzTime";
import { getJob, listJobs, type Job } from "../runtime/jobQueue";
import { readResultSetAsideStanding } from "../runtime/resultSetAside";
import { formatSignerName, NO_PERSON_SIGNED, readAiAcceptanceStanding, readResultSignOffStanding } from "../runtime/resultSignOff";
import { loadAllResultAiAcceptances } from "../storage/resultAiAcceptanceRepository";
import type { WorkStreamEntry } from "../ui/uiState";
import { refuseAiSigner } from "./aiSignerGate";
import { getWorkerById } from "../control/workers";
import { listAiSignOffGrants } from "../business/signOffRules";
import { saveAiAcceptanceSeenAt } from "../storage/aiAcceptanceSeenRepository";

/**
 * What AI workers accepted, kept apart from people's sign-offs (worker
 * sign-off final, point 7, story 9): the weekly list, and the waiting line
 * "3 need a person · 2 an AI worker can accept".
 *
 * SIDE EFFECT: Reads Tasks, records and grants.
 */

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** Verified AI acceptances of current results since `since`, newest first. SIDE EFFECT: Reads records. */
export function listAiAcceptancesSince(since: number): Array<{ readonly job: Job; readonly at: number; readonly by: string; readonly personSigned: boolean }> {
  const rows: Array<{ job: Job; at: number; by: string; personSigned: boolean }> = [];
  for (const record of loadAllResultAiAcceptances()) {
    const job = getJob(record.jobId);
    if (!job) continue;
    const standing = readAiAcceptanceStanding(job);
    if (standing.state !== "signed" || standing.signOff.timestamp < since) continue;
    rows.push({ job, at: standing.signOff.timestamp, by: formatSignerName(standing.signOff), personSigned: readResultSignOffStanding(job).state === "signed" });
  }
  return rows.sort((a, b) => b.at - a.at);
}

/** "4 results were accepted by AI workers since you last looked." SIDE EFFECT: Reads records. */
export function describeAiAcceptancesSince(since: number): string | undefined {
  const count = listAiAcceptancesSince(since).length;
  if (!count) return undefined;
  return `${count} result${count === 1 ? " was" : "s were"} accepted by AI workers since you last looked.`;
}

/**
 * Returns every completed Task with output that still needs a human sign-off
 * (neither signed off by a person nor set aside).
 *
 * SIDE EFFECT: Reads Tasks and sign-off/set-aside records.
 */
export function listJobsWaitingForSignOff(): readonly Job[] {
  const waiting: Job[] = [];
  for (const job of listJobs()) {
    if (job.status !== "completed" || !job.output) continue;
    if (readResultSignOffStanding(job).state === "signed" || readResultSetAsideStanding(job).state === "set_aside") continue;
    waiting.push(job);
  }
  return waiting;
}

/**
 * Results waiting for a sign-off, split: those only a person can sign off,
 * and those an AI worker with a standing grant could accept now. A result an
 * AI worker has already accepted still needs a person and counts there.
 *
 * SIDE EFFECT: Reads Tasks, records and grants.
 */
export function countWaiting(now = Date.now()): { readonly person: number; readonly ai: number } {
  let person = 0;
  let ai = 0;
  for (const job of listJobsWaitingForSignOff()) {
    const grants = job.businessFunctionId ? listAiSignOffGrants(job.businessFunctionId).filter((one) => one.verified && one.grant && one.grant.effectiveAt <= now) : [];
    const canAi = readAiAcceptanceStanding(job).state !== "signed" && grants.some(({ grant }) => {
      const worker = getWorkerById(grant!.workerId);
      return worker && !refuseAiSigner({ job, signerWorkerId: worker.id, signerName: worker.name });
    });
    if (canAi) ai += 1;
    else person += 1;
  }
  return { person, ai };
}

/** PURE. */
export function formatWaitingLine(counts: { readonly person: number; readonly ai: number }): string {
  return `${counts.person} need${counts.person === 1 ? "s" : ""} a person \u00b7 ${counts.ai} an AI worker can accept`;
}

/** /task ai-accepted: the week's AI acceptances. SIDE EFFECT: Reads records. */
export function showAiAcceptancesThisWeek(now = Date.now()): WorkStreamEntry {
  const rows = listAiAcceptancesSince(now - WEEK_MS);
  saveAiAcceptanceSeenAt("terminal", now);
  const body = rows.length
    ? [
        `Accepted by AI workers in the last 7 days: ${rows.length}`,
        "",
        ...rows.map((row) => `${row.job.id}: accepted by ${row.by} at ${formatNzTime(row.at)}. ${row.personSigned ? "A person has since signed it off." : NO_PERSON_SIGNED}`),
        "",
        formatWaitingLine(countWaiting(now)),
      ].join("\n")
    : ["No results were accepted by AI workers in the last 7 days.", "", formatWaitingLine(countWaiting(now))].join("\n");
  return { actor: "Arturo", label: "Accepted by AI workers", body };
}

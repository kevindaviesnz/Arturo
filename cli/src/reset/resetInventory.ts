/**
 * What a wipe would destroy, counted from the stores themselves: for the
 * warning, the copy and the reset record (reset brief final, stories 3, 4
 * and 7). Signed records first. No client names or matter titles are kept
 * here; only counts, dates, business names and a fingerprint.
 *
 * SIDE EFFECT: Reads the runtime database and the event log.
 */

import crypto from "node:crypto";

import { listWorkers } from "../control/workers";
import { listEnterprises } from "../enterprise/enterpriseStore";
import { listApprovalChains } from "../runtime/approvalChainStore";
import { listJobs } from "../runtime/jobQueue";
import { listRuntimeEventStore } from "../runtime/runtimeEventStore";
import { listScheduledJobs } from "../runtime/scheduledJobStore";
import { listEventSchedules } from "../scheduling/eventScheduleStore";
import { loadEmailAcceptanceRows } from "../storage/emailAcceptanceRepository";
import { loadOffTerminalLinkRows } from "../storage/offTerminalLinkRepository";
import { loadPasskeyRows } from "../storage/passkeyRepository";
import { countSignOffsByKind, loadAllSignOffRecords } from "../runtime/resultSignOff";
import { loadAuthorityChanges } from "../storage/signInRepository";
import { getPracticeSetting } from "../work/practiceSetting";
import { isLockedMatterType } from "../work/workRecord";

export type ResetInventory = {
  readonly businesses: readonly string[];
  /** A person's sign-offs only (records with no kind are a person's). */
  readonly signOffs: number;
  /**
   * Results accepted by an AI worker, counted apart: they never count towards
   * the person total (worker sign-off final, point 7). A record whose kind
   * can't be read is counted here too, never as a person's.
   */
  readonly aiAcceptances: number;
  readonly signOffsOnLockedWork: number;
  readonly goAheads: number;
  readonly emailAcceptances: number;
  readonly events: number;
  readonly people: number;
  readonly aiWorkers: number;
  readonly tasks: number;
  readonly passkeys: number;
  readonly links: number;
  readonly datesAndReminders: number;
  /** Earliest and latest time on a sign-off, go-ahead or Event, if any. */
  readonly coveredFrom?: number;
  readonly coveredTo?: number;
  /**
   * SHA-256 over the Event history in order, the sign-offs, the go-aheads and
   * the head of the authority log. Arturo does not chain every Event yet
   * (owed later, brief section 8), so this is the fingerprint of the records
   * as they stood at the wipe.
   */
  readonly chainFingerprint: string;
};

/** Whether anything signed exists: the copy is offered only then. PURE. */
export function hasSignedRecords(inventory: ResetInventory): boolean {
  return inventory.signOffs + inventory.aiAcceptances + inventory.goAheads + inventory.emailAcceptances > 0;
}

/** SIDE EFFECT: Reads the stores. */
export function readResetInventory(): ResetInventory {
  const signOffs = loadAllSignOffRecords();
  const chains = listApprovalChains();
  const goAheads = chains.flatMap((chain) => chain.decisions.filter((one) => one.decision === "approved"));
  const events = listRuntimeEventStore();
  const authority = loadAuthorityChanges();
  const workers = listWorkers();
  const jobs = listJobs();
  const enterpriseOf = new Map(jobs.map((job) => [job.id, job.enterpriseId]));

  const lockedSignOffs = signOffs.filter((one) => {
    if (!one.work) return false;
    const enterpriseId = enterpriseOf.get(one.jobId);
    const custom = enterpriseId ? getPracticeSetting(enterpriseId).customMatterTypes : [];
    return isLockedMatterType(one.work.matterType ?? "", custom);
  }).length;

  const times = [
    ...signOffs.map((one) => one.timestamp),
    ...goAheads.map((one) => one.timestamp),
    ...events.map((one) => one.timestamp),
  ].filter((time) => Number.isFinite(time));

  const chainFingerprint = crypto
    .createHash("sha256")
    .update(JSON.stringify({
      events: events.map((one) => [one.sequence, one.id, one.type, one.timestamp, one.message]),
      signOffs: signOffs.map((one) => one.signature),
      goAheads: chains.map((chain) => [chain.jobId, chain.status, chain.decisions.map((one) => [one.worker, one.decision, one.timestamp])]),
      authorityHead: authority.length ? authority[authority.length - 1].signature : null,
    }))
    .digest("hex");

  return {
    businesses: listEnterprises().map((business) => business.name),
    signOffs: countSignOffsByKind(signOffs).person,
    aiAcceptances: countSignOffsByKind(signOffs).ai,
    signOffsOnLockedWork: lockedSignOffs,
    goAheads: goAheads.length,
    emailAcceptances: loadEmailAcceptanceRows().length,
    events: events.length,
    people: workers.filter((worker) => worker.kind === "human").length,
    aiWorkers: workers.filter((worker) => worker.kind !== "human" && !worker.system).length,
    tasks: jobs.length,
    passkeys: loadPasskeyRows().length,
    links: loadOffTerminalLinkRows().length,
    datesAndReminders: listEventSchedules().length + listScheduledJobs().length,
    ...(times.length ? { coveredFrom: Math.min(...times), coveredTo: Math.max(...times) } : {}),
    chainFingerprint,
  };
}

import crypto from "node:crypto";

import { getWorker, getWorkerById, type Worker } from "../control/workers";
import { loadTaskAuthor, saveTaskAuthor } from "../storage/taskAuthorRepository";
import type { Job } from "./jobQueue";

/**
 * Who did the work on a Task, recorded when its result was written.
 *
 * The author is the Worker recorded on the Task that produced the result
 * (worker sign-off final, Story 3): not, by itself, whoever gave the go-ahead
 * or started the Task. Recorded by stable Worker ID at the moment the result
 * is written, so a Worker removed and registered again under the same name
 * is not taken for the one that did the work.
 */
export type TaskAuthorRecord = {
  readonly jobId: string;
  readonly jobCreatedAt: number;
  /** The Worker's registry name on the Task when the result was written. */
  readonly workerName: string;
  /** Its stable ID then; absent when it was not registered (author unclear). */
  readonly workerId?: string;
  readonly kind?: string;
  /** SHA-256 of the result this record is for. */
  readonly resultSha256: string;
  readonly recordedAt: number;
};

export type TaskAuthor =
  | {
      readonly state: "known";
      readonly workerId: string;
      readonly workerName: string;
      /** Every name the author is known by, for the name check as well as the ID check. */
      readonly names: readonly string[];
    }
  | { readonly state: "unclear"; readonly reason: string };

type AuthoredJob = Pick<Job, "id" | "createdAt" | "output" | "worker" | "selectedWorker">;

const sha256 = (text: string): string => crypto.createHash("sha256").update(text).digest("hex");

/**
 * Records who wrote a Task's result. Called by `replaceJob` each time a
 * Task's result is written or changes.
 *
 * SIDE EFFECT: Reads the Worker registry and writes the runtime database.
 */
export function recordTaskAuthor(job: AuthoredJob, now = Date.now()): void {
  if (job.output === undefined || !job.worker) return;
  const worker = getWorker(job.worker);
  saveTaskAuthor({
    jobId: job.id,
    jobCreatedAt: job.createdAt,
    workerName: job.worker,
    ...(worker?.id ? { workerId: worker.id } : {}),
    ...(worker?.kind ? { kind: worker.kind } : {}),
    resultSha256: sha256(job.output),
    recordedAt: now,
  });
}

const namesOf = (worker: Pick<Worker<any, any>, "name" | "displayName"> | undefined, extra: readonly (string | undefined)[]): string[] =>
  [worker?.name, worker?.displayName, ...extra]
    .filter((name): name is string => Boolean(name && name.trim()))
    .map((name) => name.trim());

/**
 * Who did the work on a Task's current result, or why that can't be told.
 *
 * Fails closed (worker sign-off final, point 15 and Story 3): a Task with no
 * Worker, a Worker that is not registered, a record for another Task with the
 * same id or another version of the result, or a Task whose recorded and
 * selected Workers differ, is "unclear", and nobody may sign it off.
 *
 * A result written before authors were recorded falls back to the Worker now
 * registered under the Task's Worker name.
 *
 * SIDE EFFECT: Reads the runtime database and the Worker registry.
 */
export function resolveTaskAuthor(job: AuthoredJob): TaskAuthor {
  if (!job.worker) {
    return { state: "unclear", reason: "no Worker is recorded on it" };
  }
  if (job.selectedWorker && job.selectedWorker !== job.worker) {
    return { state: "unclear", reason: `it names two Workers, ${job.worker} and ${job.selectedWorker}` };
  }
  const record = loadTaskAuthor(job.id);
  const current = getWorker(job.worker);
  // A record for an earlier Task that had the same id says nothing about this one.
  if (record && record.jobId === job.id && record.jobCreatedAt === job.createdAt) {
    if (
      record.workerName !== job.worker ||
      job.output === undefined ||
      record.resultSha256 !== sha256(job.output)
    ) {
      return { state: "unclear", reason: "the record of who wrote this result does not match it" };
    }
    if (!record.workerId) {
      return { state: "unclear", reason: `${job.worker} was not a registered Worker when the result was written` };
    }
    const byId = getWorkerById(record.workerId);
    return {
      state: "known",
      workerId: record.workerId,
      workerName: record.workerName,
      names: namesOf(byId, [record.workerName, current?.displayName]),
    };
  }
  if (!current?.id) {
    return { state: "unclear", reason: `${job.worker} is no longer a registered Worker` };
  }
  return { state: "known", workerId: current.id, workerName: current.name, names: namesOf(current, []) };
}

/**
 * Whether a signer is the author: by stable ID, or by any name either is
 * known by. The name check is on top of the ID check, never instead of it,
 * so a Worker registered again under the author's name is refused too.
 *
 * PURE: No side effects.
 */
export function isAuthor(
  author: Extract<TaskAuthor, { state: "known" }>,
  signer: Pick<Worker<any, any>, "name" | "displayName" | "id">
): boolean {
  if (signer.id && signer.id === author.workerId) return true;
  const signerNames = namesOf(signer, []).map((name) => name.toLowerCase());
  return author.names.some((name) => signerNames.includes(name.toLowerCase()));
}

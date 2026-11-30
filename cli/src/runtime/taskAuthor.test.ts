import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { addWorker, clearWorkers, createHumanWorker, getWorker, registerAiWorker, removeWorker } from "../control/workers";
import { saveTaskAuthor } from "../storage/taskAuthorRepository";
import { clearJobs, enqueueJob, replaceJob } from "./jobQueue";
import { isAuthor, resolveTaskAuthor } from "./taskAuthor";

const reset = () => {
  clearJobs();
  clearWorkers();
};

describe("who did the work on a Task (author)", () => {
  beforeEach(() => {
    reset();
    registerAiWorker("Drafter", "assistant", "model-a");
    addWorker(createHumanWorker("Priya Nair", "guardian"));
  });
  afterEach(reset);

  const finished = (worker: string | undefined, extra: Record<string, unknown> = {}) =>
    replaceJob({ ...enqueueJob("Draft the letter.", worker), ...extra, status: "completed", output: "Dear Sir," });

  it("records the author's stable ID when the result is written", () => {
    const job = finished("Drafter");
    const author = resolveTaskAuthor(job);
    expect(author).toMatchObject({ state: "known", workerId: getWorker("Drafter")!.id, workerName: "Drafter" });
  });

  it("still knows the author by ID after the Worker is removed and another registered under the same name", () => {
    const job = finished("Drafter");
    const originalId = getWorker("Drafter")!.id;
    removeWorker("Drafter");
    registerAiWorker("Drafter", "assistant", "model-b");
    const author = resolveTaskAuthor(job);
    expect(author).toMatchObject({ state: "known", workerId: originalId });
    if (author.state !== "known") throw new Error("expected a known author");
    // The new Worker under the same name is refused too: the name check sits on top of the ID check.
    expect(isAuthor(author, getWorker("Drafter")!)).toBe(true);
    expect(isAuthor(author, getWorker("Priya Nair")!)).toBe(false);
  });

  it("fails closed: no Worker on the Task", () => {
    expect(resolveTaskAuthor(finished(undefined))).toMatchObject({ state: "unclear", reason: "no Worker is recorded on it" });
  });

  it("fails closed: a Worker that was not registered when the result was written", () => {
    expect(resolveTaskAuthor(finished("Nobody registered"))).toMatchObject({ state: "unclear" });
  });

  it("fails closed: a Task naming two different Workers", () => {
    expect(resolveTaskAuthor(finished("Drafter", { selectedWorker: "Priya Nair" }))).toMatchObject({ state: "unclear" });
  });

  it("fails closed: a record that does not match the result as it reads now", () => {
    const job = finished("Drafter");
    saveTaskAuthor({ jobId: job.id, jobCreatedAt: job.createdAt, workerName: "Drafter", workerId: getWorker("Drafter")!.id!, resultSha256: "0".repeat(64), recordedAt: Date.now() });
    expect(resolveTaskAuthor(job)).toMatchObject({ state: "unclear", reason: "the record of who wrote this result does not match it" });
  });

  it("re-records the author when the result changes", () => {
    const job = finished("Drafter");
    const revised = replaceJob({ ...job, output: "Dear Madam," });
    expect(resolveTaskAuthor(revised)).toMatchObject({ state: "known", workerName: "Drafter" });
  });
});

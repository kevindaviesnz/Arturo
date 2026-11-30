import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { addWorker, clearWorkers, createHumanWorker, getWorker, registerAiWorker, removeWorker } from "../control/workers";
import { clearJobs, enqueueJob, replaceJob } from "../runtime/jobQueue";
import { clearResultSignOffs, readResultSignOffStanding } from "../runtime/resultSignOff";
import { signOffTaskResult } from "./taskSignOff";

// Worker sign-off final, Story 3: nobody, person or AI, signs off their own
// work; an author Arturo can't tell apart fails closed; checked before any write.

const reset = () => {
  clearJobs();
  clearResultSignOffs();
  clearWorkers();
};

describe("nobody signs off their own work", () => {
  beforeEach(() => {
    reset();
    addWorker(createHumanWorker("Priya Nair", "guardian"));
    addWorker(createHumanWorker("Sam Okonjo", "guardian"));
    registerAiWorker("Drafter", "assistant", "model-a");
  });
  afterEach(reset);

  const finishedBy = (worker: string | undefined) =>
    replaceJob({ ...enqueueJob("Review the lease.", worker), status: "completed", output: "The lease is one-sided." });

  it("refuses the person who did the work, names them, lists who can, and records nothing", () => {
    const job = finishedBy("Priya Nair");
    const outcome = signOffTaskResult([job.id, "--as", "Priya Nair"]);
    expect(outcome).toMatchObject({ signedOff: false, code: "own_work" });
    expect(outcome.message).toBe(
      ["Priya Nair did this work, so Priya Nair can't sign it off. Nothing was recorded.", "Who can sign it off:", "  1. Sam Okonjo"].join("\n")
    );
    expect(readResultSignOffStanding(job).state).toBe("none");
  });

  it("refuses the author even when they are the only person who could sign", () => {
    removeWorker("Sam Okonjo");
    const job = finishedBy("Priya Nair");
    // --as added (demo 1 Dec 2026, must-fix 2): with no --as nobody is
    // chosen any more, so the author is named, as they would have to be.
    const outcome = signOffTaskResult([job.id, "--as", "Priya Nair"]);
    expect(outcome).toMatchObject({ signedOff: false, code: "own_work" });
    expect(outcome.message).toContain("Nobody else here can sign it off yet.");
    expect(readResultSignOffStanding(job).state).toBe("none");
    // And with no --as at all it is refused before anything is resolved.
    const unnamed = signOffTaskResult([job.id]);
    expect(unnamed.signedOff).toBe(false);
    expect(unnamed.message).toContain("Arturo doesn't guess who is at the keyboard");
    expect(readResultSignOffStanding(job).state).toBe("none");
  });

  it("refuses the author when --as uses their display name, case aside", () => {
    addWorker({ ...createHumanWorker("amy.w", "guardian"), displayName: "Amy Wise" });
    const job = finishedBy("amy.w");
    expect(signOffTaskResult([job.id, "--as", "amy wise"])).toMatchObject({ signedOff: false, code: "own_work" });
    expect(readResultSignOffStanding(job).state).toBe("none");
  });

  it("refuses a Worker registered again under the author's name", () => {
    const job = finishedBy("Priya Nair");
    const firstId = getWorker("Priya Nair")!.id;
    removeWorker("Priya Nair");
    addWorker(createHumanWorker("Priya Nair", "guardian"));
    expect(getWorker("Priya Nair")!.id).not.toBe(firstId);
    expect(signOffTaskResult([job.id, "--as", "Priya Nair"])).toMatchObject({ signedOff: false, code: "own_work" });
    expect(readResultSignOffStanding(job).state).toBe("none");
  });

  it("fails closed on a Task with no Worker, and on a Worker that is not registered", () => {
    for (const worker of [undefined, "Ghost writer"]) {
      const job = finishedBy(worker);
      const outcome = signOffTaskResult([job.id, "--as", "Sam Okonjo"]);
      expect(outcome).toMatchObject({ signedOff: false, code: "author_unclear" });
      expect(outcome.message).toContain("Nothing was recorded.");
      expect(readResultSignOffStanding(job).state).toBe("none");
      clearJobs();
    }
  });

  it("lets someone who did not do the work sign it off, as before", () => {
    const byAi = finishedBy("Drafter");
    expect(signOffTaskResult([byAi.id, "--as", "Priya Nair"])).toMatchObject({ signedOff: true });
    clearJobs();
    const byPriya = finishedBy("Priya Nair");
    expect(signOffTaskResult([byPriya.id, "--as", "Sam Okonjo"])).toMatchObject({ signedOff: true });
  });
});

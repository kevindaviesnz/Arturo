import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { addWorker, clearWorkers, createHumanWorker, registerAiWorker } from "../control/workers";
import { clearJobs, enqueueJob, replaceJob } from "../runtime/jobQueue";
import { clearResultSignOffs, readResultSignOffStanding } from "../runtime/resultSignOff";
import { signOffTaskResult } from "../task/taskSignOff";
import { refuseBotSignOff, refuseUnauthorisedApproval } from "./botDriver";
import { BOT_OPERATOR_NAME } from "./botOperator";
import { isBotSessionActive, markBotSessionActive, resetBotSessionForTests } from "./botSession";

// Worker sign-off final, section 1 point 10: bot mode, including --approve
// and --as, records no sign-off of any kind -- neither a person's sign-off
// nor an AI worker's acceptance.

const reset = () => {
  resetBotSessionForTests();
  clearJobs();
  clearResultSignOffs();
  clearWorkers();
};

describe("bot mode records no sign-off of any kind", () => {
  beforeEach(() => {
    reset();
    addWorker(createHumanWorker("Priya Nair", "guardian"));
    addWorker(createHumanWorker(BOT_OPERATOR_NAME, "guardian"));
    registerAiWorker("Drafter", "assistant", "model-a");
    registerAiWorker("Checker", "assistant", "model-b");
  });
  afterEach(reset);

  const finished = () =>
    replaceJob({
      ...enqueueJob("Review the lease.", "Drafter"),
      status: "completed",
      output: "The lease is one-sided.",
    });

  it("the driver turns a sign-off line down even in a run started with --approve", () => {
    for (const line of [
      "/task signoff task-1",
      '/task signoff task-1 --as "Priya Nair"',
      `/task signoff task-1 --as "${BOT_OPERATOR_NAME}"`,
      '/task signoff task-1 --as "Checker"',
      "  /TASK SIGNOFF task-1  ",
    ]) {
      expect(refuseBotSignOff(line)).toContain("Bot mode never signs a result off");
    }
    // A go-ahead is not a sign-off: --approve still governs it as before.
    expect(refuseBotSignOff("/approve task-1")).toBeUndefined();
    expect(refuseUnauthorisedApproval("/approve task-1", true)).toBeUndefined();
    expect(refuseBotSignOff("/task inspect task-1")).toBeUndefined();
  });

  it("refuses a person's sign-off in a bot-driven session, even named with --as, and writes nothing", () => {
    markBotSessionActive();
    const job = finished();
    for (const name of ["Priya Nair", BOT_OPERATOR_NAME]) {
      const outcome = signOffTaskResult([job.id, "--as", name]);
      expect(outcome).toMatchObject({ signedOff: false, code: "bot_mode" });
      expect(outcome.message).toContain("Bot mode never records a sign-off");
      expect(outcome.message).toContain("Nothing was recorded.");
    }
    expect(signOffTaskResult([job.id])).toMatchObject({ signedOff: false, code: "bot_mode" });
    expect(readResultSignOffStanding(job).state).toBe("none");
  });

  it("refuses an AI worker's acceptance in a bot-driven session, and writes nothing", () => {
    markBotSessionActive();
    const job = finished();
    const outcome = signOffTaskResult([job.id, "--as", "Checker"]);
    expect(outcome).toMatchObject({ signedOff: false, code: "bot_mode" });
    expect(readResultSignOffStanding(job).state).toBe("none");
  });

  it("stays on for the rest of the process once a bot has run", () => {
    expect(isBotSessionActive()).toBe(false);
    markBotSessionActive();
    expect(isBotSessionActive()).toBe(true);
  });

  it("outside bot mode a person's sign-off is recorded as before", () => {
    const job = finished();
    expect(signOffTaskResult([job.id, "--as", "Priya Nair"])).toMatchObject({ signedOff: true });
    expect(readResultSignOffStanding(job).state).toBe("signed");
  });
});

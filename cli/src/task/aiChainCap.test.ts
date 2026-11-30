import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { addWorker, clearWorkers, createHumanWorker, registerAiWorker } from "../control/workers";
import { clearJobs, enqueueJob, replaceJob, type Job } from "../runtime/jobQueue";
import { clearResultSignOffs } from "../runtime/resultSignOff";
import { aiActsInRow, refuseAiChain } from "./aiChainCap";
import { storeAiAcceptance, storePersonSignOff } from "./signOffTestHelpers";

// Worker sign-off final, point 6: at most 2 AI acts in a row over the
// built-on graph; only a person's verified sign-off resets the count;
// missing provenance counts as too many; work built on a result only an AI
// worker accepted needs a person.

const finished = (worker: string, output: string, sourceTaskId?: string): Job =>
  replaceJob({ ...enqueueJob("Do the step.", worker, sourceTaskId ? { sourceTaskId } : {}), status: "completed", output });

describe("the cap on AI acts in a row", () => {
  beforeEach(() => {
    clearJobs(); clearResultSignOffs(); clearWorkers();
    registerAiWorker("Drafter", "assistant", "model-a");
    registerAiWorker("Checker", "assistant", "model-b");
    addWorker(createHumanWorker("Priya Nair", "guardian"));
  });
  afterEach(() => { clearJobs(); clearResultSignOffs(); clearWorkers(); });

  it("allows an AI acceptance of one AI-written result with nothing before it", () => {
    const job = finished("Drafter", "First draft.");
    expect(aiActsInRow(job)).toBe(1);
    expect(refuseAiChain(job)).toBeUndefined();
  });

  it("refuses when it would make 3 AI acts in a row", () => {
    const first = finished("Drafter", "First draft.");
    const second = finished("Drafter", "Second draft.", first.id);
    expect(aiActsInRow(second)).toBe(2);
    expect(refuseAiChain(second)).toMatchObject({ code: "ai_chain_cap" });
    expect(refuseAiChain(second)!.message).toContain("3 AI steps in a row");
  });

  it("is reset only by a person's verified sign-off", () => {
    const first = finished("Drafter", "First draft.");
    storePersonSignOff(first, "Priya Nair");
    const second = finished("Drafter", "Second draft.", first.id);
    expect(aiActsInRow(second)).toBe(1);
    expect(refuseAiChain(second)).toBeUndefined();
  });

  it("does not reset for a person writing on top: the count carries through", () => {
    const first = finished("Drafter", "First draft.");
    const second = finished("Priya Nair", "My edit.", first.id);
    expect(aiActsInRow(second)).toBe(1);
    const third = finished("Drafter", "Final.", second.id);
    expect(refuseAiChain(third)).toMatchObject({ code: "ai_chain_cap" });
  });

  it("needs a person for anything built on a result only an AI worker accepted", () => {
    const first = finished("Priya Nair", "My notes.");
    storeAiAcceptance(first, "Checker");
    const second = finished("Priya Nair", "My letter.", first.id);
    expect(refuseAiChain(second)).toMatchObject({ code: "built_on_ai_accepted" });
    storePersonSignOff(first, "Priya Nair");
    expect(refuseAiChain(second)).toBeUndefined();
  });

  it("counts missing provenance as too many", () => {
    const orphan = finished("Drafter", "Draft.", "job-gone");
    expect(aiActsInRow(orphan)).toBe(Number.POSITIVE_INFINITY);
    expect(refuseAiChain(orphan)!.message).toContain("can't trace");
  });
});

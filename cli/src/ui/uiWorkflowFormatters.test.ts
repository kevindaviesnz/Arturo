import { describe, expect, it } from "vitest";

import type { AskWorkflowResult } from "../repl/askWorkflow";
import {
  createAskFailedEntry,
  createAskUsageEntry,
  createAskWorkflowResultEntries,
  formatAutoWorkerSummary,
  formatCreatedWorkerCount,
} from "./uiWorkflowFormatters";

describe("uiWorkflowFormatters", () => {
  it("formats /ask usage, failures, auto-worker summary, and planned entries", () => {
    expect(createAskUsageEntry().body).toContain("/ask");
    expect(createAskFailedEntry(new Error("model offline")).body).toBe("model offline");
    expect(createAskFailedEntry("bad").body).toBe("Unknown /ask failure.");

    const sample = {
      autoWorkers: true,
      autoCreatedWorkers: [{ kind: "ai", name: "Drafter", archetype: "drafter" }],
      objective: {
        description: "Draft renewal note",
        type: "bounded",
        lifetime: "one-off",
        supported: true,
      },
      enforcedPlan: {
        objective: "Draft renewal note",
        steps: [{ instruction: "Draft: Write first draft" }],
      },
      workflowRunId: "run-1",
      stepCount: 1,
      firstWorkerName: "Drafter",
    } as unknown as AskWorkflowResult;

    expect(formatAutoWorkerSummary(sample)).toBe("enabled; created ai:Drafter(drafter)");
    expect(formatCreatedWorkerCount(sample)).toBe("workers created: 1");
    const entries = createAskWorkflowResultEntries(sample);
    expect(entries).toHaveLength(3);
    expect(entries[1]?.body).toContain("workflow run: run-1");
    expect(entries[2]?.body).toContain("/start run-1");
  });
});

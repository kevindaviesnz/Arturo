import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  exportCompletedTaskOutput,
  isTaskOutputExportEnabled,
} from "./taskOutputExport";
import type { Job } from "./jobQueue";

function makeCompletedJob(overrides: Partial<Job> = {}): Job {
  return {
    id: "task-42",
    task: "Write a children's story about a kiwi in Auckland harbour",
    status: "completed",
    worker: "Content Creation drafter",
    enterpriseId: "story-house",
    businessFunctionId: "content-creation",
    rawOutput: "Once upon a time, a small kiwi named Koru looked out across the sparkling harbour.",
    output: "Once upon a time, a small kiwi named Koru looked out across the sparkling harbour.",
    createdAt: 1_700_000_000_000,
    completedAt: 1_700_000_010_000,
    ...overrides,
  } as Job;
}

describe("taskOutputExport", () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("stays disabled during Vitest runs unless ARTURO_OUTPUT_DIRECTORY is explicitly provided", () => {
    expect(isTaskOutputExportEnabled({ VITEST: "true" })).toBe(false);
    expect(isTaskOutputExportEnabled({ VITEST: "true", ARTURO_OUTPUT_DIRECTORY: "/tmp/out" })).toBe(true);
    expect(isTaskOutputExportEnabled({ ARTURO_EXPORT_TASK_OUTPUTS: "0", ARTURO_OUTPUT_DIRECTORY: "/tmp/out" })).toBe(false);
    expect(isTaskOutputExportEnabled({})).toBe(true);
  });

  it("writes a provenance-labelled Markdown file inside a sanitized, path-contained folder", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "arturo-export-"));
    tempDirs.push(dir);

    const outcome = exportCompletedTaskOutput(
      makeCompletedJob({
        id: "../../escape-42",
        enterpriseId: "../Story House",
        businessFunctionId: "../Content Creation",
      }),
      { ARTURO_OUTPUT_DIRECTORY: dir }
    );

    expect(outcome.exported).toBe(true);
    if (!outcome.exported) return;

    expect(path.resolve(outcome.filePath).startsWith(`${path.resolve(dir)}${path.sep}`)).toBe(true);
    expect(outcome.filePath).not.toContain("..");

    const content = fs.readFileSync(outcome.filePath, "utf8");
    expect(content).toContain("Evidence status:** Unverified AI output — review before external use");
    expect(content).toContain("Once upon a time, a small kiwi named Koru");
    expect(content).toContain("Content Creation drafter");
  });

  it("skips export for incomplete or empty-result jobs", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "arturo-export-"));
    tempDirs.push(dir);

    expect(
      exportCompletedTaskOutput(makeCompletedJob({ status: "running" }), { ARTURO_OUTPUT_DIRECTORY: dir })
    ).toEqual({ exported: false, reason: "no-result" });

    expect(
      exportCompletedTaskOutput(makeCompletedJob({ rawOutput: "   ", output: "   " }), { ARTURO_OUTPUT_DIRECTORY: dir })
    ).toEqual({ exported: false, reason: "no-result" });
  });
});

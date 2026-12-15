import { beforeEach, describe, expect, it } from "vitest";

import { clearJobs, completeJob, enqueueJob } from "../runtime/jobQueue";
import {
  formatSignOffTaskPreviewLines,
  shortSignOffTaskTitle,
  unsignedCompletedTasks,
} from "./uiSignOffResumeHelpers";

describe("uiSignOffResumeHelpers", () => {
  beforeEach(() => {
    clearJobs();
  });

  it("strips ANSI escapes and resolves nested review task titles cleanly", () => {
    const first = enqueueJob(
      "\x1b[31mDraft client renewal note for Acme Ltd\x1b[0m",
      "Client Assistant"
    );
    const review = enqueueJob(
      `Review the result of ${first.id} against your role and instructions`,
      "Reviewer"
    );

    expect(shortSignOffTaskTitle(first.id)).toBe("Draft client renewal note for Acme Ltd");
    expect(shortSignOffTaskTitle(review.id)).toBe(
      'Review "Draft client renewal note for Acme Ltd"'
    );
  });

  it("formats plain-English previews and strips ANSI codes from output", () => {
    const job = enqueueJob("Check supplier quote", "Finance Helper");
    completeJob(job.id, "\x1b[32mSummary line 1\x1b[0m\nLine 2");

    const lines = formatSignOffTaskPreviewLines(job.id).join("\n");
    expect(lines).toContain(`Task: Check supplier quote (${job.id})`);
    expect(lines).toContain("AI model — nobody has checked it yet");
    expect(lines).toContain("Summary line 1");
    expect(lines).not.toContain("\x1b[");
  });

  it("lists only unsigned completed tasks in reverse chronological order", () => {
    const queued = enqueueJob("Still queued", "Helper");
    const done1 = enqueueJob("Done first", "Helper");
    const done2 = enqueueJob("Done second", "Helper");
    completeJob(done1.id, "ok 1");
    completeJob(done2.id, "ok 2");

    const pending = unsignedCompletedTasks();
    expect(pending.map((j) => j.id)).toEqual([done2.id, done1.id]);
    expect(pending.some((j) => j.id === queued.id)).toBe(false);
  });
});

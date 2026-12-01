import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

import { describe, expect, it } from "vitest";

// Start-check work list A4 (1 Dec 2026): every way of starting work goes
// through the one start check (task/taskStartCheck.ts). Only createTask, the
// one gate (task/startGatedJob.ts) and the schedule command (which runs the
// check itself) may create a Task directly. A new direct caller fails here,
// in CI, before it can skip the work type, the locks or the first go-ahead.

const SOURCE_ROOT = join(__dirname, "..");

/** File (relative to src, with /) → how many direct calls it may make. */
const ALLOWED_CALLERS: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  "repl/taskRoutingCommands.ts": { enqueueJob: 1 },
  "task/startGatedJob.ts": { enqueueJob: 1 },
  "repl/scheduleCommands.ts": { enqueueScheduledJob: 1 },
};

const CREATORS = ["enqueueJob", "enqueueScheduledJob"] as const;

function sourceFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return name.endsWith(".ts") && !name.endsWith(".test.ts") && !name.endsWith(".d.ts") ? [path] : [];
  });
}

function withoutComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

function callsIn(text: string, creator: string): number {
  const code = withoutComments(text);
  const all = code.match(new RegExp(`\\b${creator}\\s*\\(`, "g"))?.length ?? 0;
  const definitions = code.match(new RegExp(`function\\s+${creator}\\s*\\(`, "g"))?.length ?? 0;
  return all - definitions;
}

describe("every way of starting work goes through the one start check", () => {
  const files = sourceFiles(SOURCE_ROOT).map((path) => ({
    name: relative(SOURCE_ROOT, path).split(sep).join("/"),
    text: readFileSync(path, "utf8"),
  }));

  it("the scan counts a direct call and ignores a definition and a comment", () => {
    expect(callsIn("export function enqueueJob(task) {}\n// enqueueJob(x)\nconst job = enqueueJob(\"x\");", "enqueueJob")).toBe(1);
  });

  it("finds the source tree", () => {
    expect(files.some((file) => file.name === "runtime/jobQueue.ts")).toBe(true);
  });

  it("has no direct Task creation outside createTask, the gate and the schedule command", () => {
    const unexpected: string[] = [];
    for (const file of files) {
      for (const creator of CREATORS) {
        const count = callsIn(file.text, creator);
        const allowed = ALLOWED_CALLERS[file.name]?.[creator] ?? 0;
        if (count > allowed) {
          unexpected.push(`${file.name}: ${count} ${creator}( call(s), ${allowed} allowed. Go through createTask or startGatedJob (task/startGatedJob.ts).`);
        }
      }
    }
    expect(unexpected).toEqual([]);
  });

  it("has no renamed import of a Task creator that the scan would miss", () => {
    const renamed = files.filter((file) => CREATORS.some((creator) => new RegExp(`\\b${creator}\\s+as\\s+`).test(withoutComments(file.text))));
    expect(renamed.map((file) => file.name)).toEqual([]);
  });

  it("has no other module importing a Task creator", () => {
    const importers = files
      .filter((file) => file.name !== "runtime/jobQueue.ts" && !(file.name in ALLOWED_CALLERS))
      .filter((file) => CREATORS.some((creator) => new RegExp(`import[^;]*\\b${creator}\\b[^;]*from`, "s").test(withoutComments(file.text))))
      .map((file) => file.name);
    expect(importers).toEqual([]);
  });

  it("keeps the allowed callers to the counts listed, so a second call in an allowed file is caught too", () => {
    for (const [name, creators] of Object.entries(ALLOWED_CALLERS)) {
      const file = files.find((one) => one.name === name);
      expect(file, name).toBeDefined();
      for (const [creator, count] of Object.entries(creators)) {
        expect(callsIn(file!.text, creator), `${name} ${creator}`).toBe(count);
      }
    }
  });

  it("has no caller of the retired compiled /run (runCompiledWorkflow) except its definition", () => {
    const unexpected: string[] = [];
    for (const file of files) {
      if (file.name === "control/runCompiledWorkflow.ts") continue;
      const count = callsIn(file.text, "runCompiledWorkflow");
      if (count > 0) unexpected.push(`${file.name}: ${count} runCompiledWorkflow( call(s). The compiled /run is retired; start work with /run --type.`);
    }
    expect(unexpected).toEqual([]);
  });
});

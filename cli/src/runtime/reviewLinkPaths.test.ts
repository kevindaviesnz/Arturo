/**
 * Guard: no print path uses getPublicBaseUrl alone, and token-bearing review
 * or Human Task URLs are built only through servedReviewLink (gap c, phase 4).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

import { describe, expect, it } from "vitest";

const SOURCE_ROOT = join(__dirname, "..");

function sourceFiles(directory: string): { name: string; text: string }[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    if (!name.endsWith(".ts") || name.endsWith(".test.ts") || name.endsWith(".d.ts")) return [];
    return [{ name: relative(SOURCE_ROOT, path).split(sep).join("/"), text: readFileSync(path, "utf8") }];
  });
}

function withoutComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

describe("review and Human Task print paths use the one link rule", () => {
  const files = sourceFiles(SOURCE_ROOT);

  it("no module besides publicUrl.ts imports getPublicBaseUrl", () => {
    const importers = files
      .filter((file) => file.name !== "config/publicUrl.ts")
      .filter((file) => /\bgetPublicBaseUrl\b/.test(withoutComments(file.text)))
      .map((file) => file.name);
    expect(importers).toEqual([]);
  });

  it("the URL builders go through servedReviewLink, and print sites use those builders", () => {
    const publicUrl = files.find((file) => file.name === "config/publicUrl.ts")!.text;
    const humanTaskLink = files.find((file) => file.name === "runtime/humanTaskLink.ts")!.text;
    expect(publicUrl).toContain("servedReviewLink");
    expect(humanTaskLink).toContain("servedReviewLink");
    expect(withoutComments(publicUrl)).not.toMatch(/buildReviewUrl[\s\S]*getPublicBaseUrl\s*\(/);
    expect(withoutComments(publicUrl)).not.toMatch(/buildHumanTaskUrl[\s\S]*getPublicBaseUrl\s*\(/);

    const prints = files.filter((file) =>
      /createHumanReviewUrl|createApprovalReviewUrl|buildHumanTaskUrl|buildReviewUrl/.test(withoutComments(file.text))
    );
    const unexpected = prints
      .filter((file) => !["config/publicUrl.ts", "runtime/humanTaskLink.ts", "runtime/workerRuntime.ts", "repl/humanTaskCommands.ts"].includes(file.name))
      .map((file) => file.name);
    expect(unexpected).toEqual([]);
  });
});

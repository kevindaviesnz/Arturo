import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { isMarkedTestFolder, writeTestFolderMarker } from "./testFolder";

describe("the test-folder marker", () => {
  const folders: string[] = [];
  afterEach(() => {
    while (folders.length) rmSync(folders.pop()!, { recursive: true, force: true });
  });

  it("is required, and an empty or missing marker does not count", () => {
    const folder = mkdtempSync(join(tmpdir(), "arturo-test-folder-"));
    folders.push(folder);
    expect(isMarkedTestFolder(folder)).toBe(false);
    writeTestFolderMarker(folder, "");
    expect(isMarkedTestFolder(folder)).toBe(false);
    writeTestFolderMarker(folder);
    expect(isMarkedTestFolder(folder)).toBe(true);
    expect(isMarkedTestFolder(join(folder, "does-not-exist"))).toBe(false);
  });
});

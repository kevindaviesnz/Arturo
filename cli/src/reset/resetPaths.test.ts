import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { isInside, looksSyncedOrCloud, refuseOutsideDirectory, resetStamp, resolveResetPaths } from "./resetPaths";

const made: string[] = [];
const temp = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "arturo-reset-paths-"));
  made.push(dir);
  return dir;
};

describe("where the reset record and copy go", () => {
  afterEach(() => {
    for (const dir of made.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
  });

  it("tells inside from outside", () => {
    expect(isInside("/a/b/c", "/a/b")).toBe(true);
    expect(isInside("/a/b", "/a/b")).toBe(true);
    expect(isInside("/a/bc", "/a/b")).toBe(false);
    expect(isInside("/x", "/a/b")).toBe(false);
  });

  it("refuses a folder inside the data directory, and one reached through a symlink", () => {
    const data = temp();
    const elsewhere = temp();
    expect(refuseOutsideDirectory(path.join(data, "copies"), data, ":memory:")).toContain("inside Arturo's data folder");
    const link = path.join(elsewhere, "sneaky");
    fs.symlinkSync(data, link);
    expect(refuseOutsideDirectory(path.join(link, "copies"), data, ":memory:")).toContain("inside Arturo's data folder");
    expect(refuseOutsideDirectory(path.join(elsewhere, "copies"), data, ":memory:")).toBeUndefined();
  });

  it("refuses a folder beside the runtime database", () => {
    const data = temp();
    const dbHome = temp();
    expect(refuseOutsideDirectory(path.join(dbHome, "copies"), data, path.join(dbHome, "worker-runtime.db"))).toContain("database");
  });

  it("uses ARTURO_RESET_COPY_DIRECTORY, or ~/Arturo copies", () => {
    expect(resolveResetPaths({ ARTURO_RESET_COPY_DIRECTORY: "/tmp/x", VITEST: "true" }).outsideDirectory).toBe(path.resolve("/tmp/x"));
    expect(resolveResetPaths({ VITEST: "true" }).outsideDirectory).toBe(path.join(os.homedir(), "Arturo copies"));
    expect(resolveResetPaths({ ARTURO_RESET_COPY_DIRECTORY: "/tmp/x", VITEST: "true" }).recordDirectory).toBe(path.join(path.resolve("/tmp/x"), "reset records"));
  });

  it("warns about synced or cloud folders", () => {
    expect(looksSyncedOrCloud("/Users/amy/Library/CloudStorage/OneDrive-Harbour/copies")).toBe(true);
    expect(looksSyncedOrCloud("/Users/amy/Dropbox/Arturo copies")).toBe(true);
    expect(looksSyncedOrCloud("/Users/amy/Arturo copies")).toBe(false);
  });

  it("stamps folders in NZ time with the zone", () => {
    expect(resetStamp(Date.parse("2026-11-26T18:46:05Z"))).toBe("27 Nov 2026 7-46-05 am NZDT");
  });
});

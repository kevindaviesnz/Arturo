import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { listWorkers } from "../control/workers";
import { runtimeDb } from "../storage/runtimeDatabase";
import { clearEverything, readResetMarker, removeResetMarker, RESET_REGISTRY, resetWords, writeResetMarker } from "./resetRegistry";

const storageDir = path.join(__dirname, "..", "storage");

/** Every table storage/database.ts creates. */
function declaredTables(): string[] {
  const text = fs.readFileSync(path.join(storageDir, "database.ts"), "utf8");
  return [...text.matchAll(/CREATE TABLE IF NOT EXISTS (\w+)/g)].map((match) => match[1]);
}

/** Every storage/*Repository.ts file, by name. */
function repositoryFiles(): string[] {
  return fs.readdirSync(storageDir)
    .filter((name) => name.endsWith("Repository.ts") && !name.endsWith(".test.ts"))
    .map((name) => name.replace(/\.ts$/, ""));
}

/** Puts one made-up row in a table, filling every column by its declared type. */
function insertDummyRow(table: string, n: number): void {
  const columns = runtimeDb.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string; type: string }>;
  const sql = (runtimeDb.prepare("SELECT sql FROM sqlite_master WHERE name = ?").get(table) as { sql: string }).sql;
  const allowed = (name: string) => new RegExp(`CHECK\\s*\\(\\s*${name}\\s+IN\\s*\\('([^']+)'`, "i").exec(sql)?.[1];
  const values = columns.map((column) => allowed(column.name) ?? (/INT|REAL|NUM/i.test(column.type) ? n : `x-${table}-${column.name}-${n}`));
  runtimeDb.pragma("foreign_keys = OFF");
  try {
    runtimeDb.prepare(`INSERT INTO ${table} (${columns.map((one) => `"${one.name}"`).join(",")}) VALUES (${columns.map(() => "?").join(",")})`).run(...values);
  } finally {
    runtimeDb.pragma("foreign_keys = ON");
  }
}

describe("the /reset registry", () => {
  afterEach(() => {
    removeResetMarker();
  });

  it("names every table in storage/database.ts exactly once", () => {
    const named = RESET_REGISTRY.flatMap((entry) => entry.tables);
    const missing = declaredTables().filter((table) => !named.includes(table));
    expect(missing).toEqual([]);
    expect(named.length).toBe(new Set(named).size);
  });

  it("has a clear-or-keep decision for every storage repository", () => {
    const named = RESET_REGISTRY.flatMap((entry) => entry.repositories);
    const missing = repositoryFiles().filter((repository) => !named.includes(repository));
    expect(missing).toEqual([]);
    for (const entry of RESET_REGISTRY) {
      if (entry.decision === "keep") expect(entry.why.length).toBeGreaterThan(20);
    }
  });

  it("empties every table, leaving only the default operator Worker", () => {
    const tables = declaredTables();
    tables.forEach((table, index) => insertDummyRow(table, index + 1));

    clearEverything();

    const left = tables
      .map((table) => ({ table, rows: (runtimeDb.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n }))
      .filter((one) => one.rows > 0 && one.table !== "workers");
    expect(left).toEqual([]);
    // The default operator Worker may be put back; the made-up one must be gone.
    expect(listWorkers().some((worker) => worker.name.startsWith("x-workers-"))).toBe(false);
  });

  it("gives the warning plain words for what it clears, signed records first", () => {
    const words = resetWords();
    expect(words[0]).toBe("sign-offs");
    expect(words).toContain("go-aheads");
    expect(words.join(" ")).not.toMatch(/Timeline store|Delegations store/);
  });

  it("writes and removes the in-progress marker", () => {
    writeResetMarker({ startedAt: 1, recordPath: "/x" });
    expect(readResetMarker()).toEqual({ startedAt: 1, recordPath: "/x" });
    removeResetMarker();
    expect(readResetMarker()).toBeUndefined();
  });
});

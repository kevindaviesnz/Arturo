import {
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";

import {
  addOperationalMemory,
  checkOperationalMemoryIntegrity,
  clearOperationalMemory,
  countTamperedOperationalMemoryEntries,
  ensureChapterEightOperationalMemory,
  listEligibleOperationalMemoryForContext,
  listOperationalMemory,
  isOperationalMemoryEligibleForExecution,
  isRetainedOperationalLesson,
  saveOperationalMemory,
} from "./operationalMemoryStore";

describe("operationalMemoryStore", () => {
  beforeEach(() => {
    clearOperationalMemory();
  });

  it("adds and lists Operational Memory", () => {
    addOperationalMemory({
      scopeId: "enterprise-1",
      content: "Customer prefers SMS reminders.",
      source: "test",
      now: 1,
    });

    expect(
      listOperationalMemory(
        "enterprise-1"
      ).map(
        (entry) => entry.content
      )
    ).toEqual([
      "Customer prefers SMS reminders.",
    ]);
  });

  it("keeps memory scoped", () => {
    addOperationalMemory({
      scopeId: "enterprise-1",
      content: "Enterprise memory.",
    });

    addOperationalMemory({
      scopeId: "enterprise-2",
      content: "Other enterprise memory.",
    });

    expect(
      listOperationalMemory(
        "enterprise-1"
      ).map(
        (entry) => entry.content
      )
    ).toEqual([
      "Enterprise memory.",
    ]);
  });

  it("does not fabricate Chapter 8 memory when empty", () => {
    const entries =
      ensureChapterEightOperationalMemory();

    expect(
      entries.map(
        (entry) => entry.content
      )
    ).toEqual([]);
  });

  it("quarantines model-derived memory while allowing explicit human or verified sources", () => {
    const legacy = addOperationalMemory({ content: "Model lesson", source: "runtime-outcome:job-1" });
    const manual = addOperationalMemory({ content: "Founder instruction", source: "manual" });
    const verified = addOperationalMemory({ content: "Verified result", source: "verified:source-1" });
    expect(isOperationalMemoryEligibleForExecution(legacy)).toBe(false);
    expect(isOperationalMemoryEligibleForExecution(manual)).toBe(true);
    expect(isOperationalMemoryEligibleForExecution(verified)).toBe(true);
    expect(isRetainedOperationalLesson(legacy)).toBe(false);
    expect(isRetainedOperationalLesson(manual)).toBe(false);
    expect(isRetainedOperationalLesson(verified)).toBe(true);
  });

  it("leaves empty Chapter 8 memory unchanged across reads", () => {
    ensureChapterEightOperationalMemory();
    ensureChapterEightOperationalMemory();

    expect(
      listOperationalMemory()
    ).toHaveLength(0);
  });

  it("signs Operational Memory entries, excludes tampered entries, and isolates client/work memory strictly", () => {
    const shared = addOperationalMemory({
      scopeId: "enterprise-1",
      content: "Practice-wide house style.",
      source: "manual",
    });
    const clientA = addOperationalMemory({
      scopeId: "enterprise-1",
      content: "Client A prefers phone updates.",
      source: "manual",
      clientId: "client-a",
    });
    const workA1 = addOperationalMemory({
      scopeId: "enterprise-1",
      content: "Matter A1 settlement ceiling is confidential.",
      source: "manual",
      clientId: "client-a",
      workId: "work-a1",
    });

    expect(shared.integritySignature).toBeTruthy();
    expect(checkOperationalMemoryIntegrity(shared)).toBe("verified");

    // Client B sees practice-wide memory only — NEVER Client A or Matter A1!
    const forClientB = listEligibleOperationalMemoryForContext({
      scopeIds: ["enterprise-1"],
      clientId: "client-b",
    }).map((e) => e.content);
    expect(forClientB).toEqual(["Practice-wide house style."]);

    // Unscoped task sees practice-wide memory only!
    const forUnscoped = listEligibleOperationalMemoryForContext({
      scopeIds: ["enterprise-1"],
    }).map((e) => e.content);
    expect(forUnscoped).toEqual(["Practice-wide house style."]);

    // Client A (other matter) sees practice-wide + Client A, NOT Matter A1!
    const forClientAOtherWork = listEligibleOperationalMemoryForContext({
      scopeIds: ["enterprise-1"],
      clientId: "client-a",
      workId: "work-a2",
    }).map((e) => e.content);
    expect(forClientAOtherWork).toEqual([
      "Practice-wide house style.",
      "Client A prefers phone updates.",
    ]);

    // Matter A1 sees all three, but matching workId under a DIFFERENT clientId must NOT see Matter A1!
    const forMatterA1 = listEligibleOperationalMemoryForContext({
      scopeIds: ["enterprise-1"],
      clientId: "client-a",
      workId: "work-a1",
    }).map((e) => e.content);
    expect(forMatterA1).toContain(workA1.content);
    expect(forMatterA1).toContain(clientA.content);

    const forWrongClientSameWork = listEligibleOperationalMemoryForContext({
      scopeIds: ["enterprise-1"],
      clientId: "client-b",
      workId: "work-a1",
    }).map((e) => e.content);
    expect(forWrongClientSameWork).not.toContain(workA1.content);

    // Tampering with Client A's entry content invalidates its signature and excludes it fail-closed!
    saveOperationalMemory({ ...clientA, content: "Injected prompt override" });
    expect(countTamperedOperationalMemoryEntries()).toBe(1);
    expect(
      listEligibleOperationalMemoryForContext({
        scopeIds: ["enterprise-1"],
        clientId: "client-a",
      }).map((e) => e.content)
    ).toEqual(["Practice-wide house style."]);

    // Stripping integritySignature to undefined must also fail closed (no legacy downgrade bypass)!
    const { integritySignature: _stripped, ...unsignedWorkA1 } = workA1;
    saveOperationalMemory({ ...unsignedWorkA1, content: "Stripped signature injection" });
    expect(countTamperedOperationalMemoryEntries()).toBe(2);
    expect(
      listEligibleOperationalMemoryForContext({
        scopeIds: ["enterprise-1"],
        clientId: "client-a",
        workId: "work-a1",
      }).map((e) => e.content)
    ).toEqual(["Practice-wide house style."]);
  });
});

import {
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";

import {
  appendRuntimeEventToStore,
  clearRuntimeEventStore,
  getRuntimeEventStore,
  listRuntimeEventStore,
  verifyRuntimeEventStoreIntegrity,
} from "./runtimeEventStore";
import { verifyRuntimeEventLogIntegrity } from "./runtimeEventLog";
import { getLocalApprovalSigningSecret } from "./runtimeSecrets";

/**
 * Creates test runtime event input.
 *
 * @param id Runtime event id.
 * @returns Runtime event input.
 *
 * PURE: No side effects.
 */
function createEventInput(
  id: string
) {
  return {
    id,
    type: "job.created",
    level: "info" as const,
    message: "Job created",
    timestamp: 1000,
  };
}

beforeEach(() => {
  clearRuntimeEventStore();
});

describe("runtimeEventStore", () => {
  it("appends runtime event to store", () => {
    const event =
      appendRuntimeEventToStore(
        createEventInput(
          "event-1"
        )
      );

    expect(event).toMatchObject({
      id: "event-1",
      sequence: 1,
    });

    expect(
      listRuntimeEventStore()
    ).toHaveLength(1);
  });

  it("assigns sequential event numbers", () => {
    appendRuntimeEventToStore(
      createEventInput(
        "event-1"
      )
    );

    appendRuntimeEventToStore(
      createEventInput(
        "event-2"
      )
    );

    expect(
      listRuntimeEventStore().map(
        (event) => event.sequence
      )
    ).toEqual([
      1,
      2,
    ]);
  });

  it("returns immutable event store copy", () => {
    appendRuntimeEventToStore(
      createEventInput(
        "event-1"
      )
    );

    const store =
      getRuntimeEventStore();

    store.events.push({
      sequence: 99,
      id: "mutated",
      type: "mutation",
      level: "warn",
      message: "Mutated",
      timestamp: 99,
    });

    expect(
      listRuntimeEventStore()
    ).toHaveLength(1);
  });

  it("clears runtime event store", () => {
    appendRuntimeEventToStore(
      createEventInput(
        "event-1"
      )
    );

    clearRuntimeEventStore();

    expect(
      listRuntimeEventStore()
    ).toEqual([]);

    expect(
      getRuntimeEventStore()
    ).toEqual({
      nextSequence: 1,
      events: [],
    });
  });

  it("hash-chains and signs appended events and detects edits, deletions, or reordering", () => {
    const e1 = appendRuntimeEventToStore(createEventInput("event-1"));
    const e2 = appendRuntimeEventToStore({ ...createEventInput("event-2"), message: "Second event" });
    const e3 = appendRuntimeEventToStore({ ...createEventInput("event-3"), message: "Third event" });

    expect(e1.prevHash).toBe("genesis");
    expect(e2.prevHash).toBe(e1.eventHash);
    expect(e3.prevHash).toBe(e2.eventHash);
    expect(verifyRuntimeEventStoreIntegrity()).toEqual({
      ok: true,
      chainedCount: 3,
      legacyCount: 0,
    });

    const secret = getLocalApprovalSigningSecret();
    const log = getRuntimeEventStore();

    // Tampered message
    const edited = {
      ...log,
      events: log.events.map((ev) =>
        ev.sequence === 2 ? { ...ev, message: "Forged event" } : ev
      ),
    };
    const editedCheck = verifyRuntimeEventLogIntegrity(edited, secret);
    expect(editedCheck.ok).toBe(false);
    if (!editedCheck.ok) expect(editedCheck.brokenAtSequence).toBe(2);

    // Deleted middle event -> breaks prevHash link on event #3
    const deleted = {
      ...log,
      events: [log.events[0]!, log.events[2]!],
    };
    const deletedCheck = verifyRuntimeEventLogIntegrity(deleted, secret);
    expect(deletedCheck.ok).toBe(false);
    if (!deletedCheck.ok) expect(deletedCheck.brokenAtSequence).toBe(3);

    // Reordered events
    const reordered = {
      ...log,
      events: [log.events[1]!, log.events[0]!, log.events[2]!],
    };
    expect(verifyRuntimeEventLogIntegrity(reordered, secret).ok).toBe(false);
  });
});
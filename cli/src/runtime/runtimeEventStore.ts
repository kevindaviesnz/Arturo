import {
  appendRuntimeEvent,
  listRuntimeEvents,
  verifyRuntimeEventLogIntegrity,
  type RuntimeEventInput,
  type RuntimeEventLog,
  type RuntimeEventLogIntegrityResult,
  type RuntimeEventRecord,
} from "./runtimeEventLog";

import {
  clearRuntimeEventLog,
  loadRuntimeEventLog,
  registerRuntimeEventRepositorySync,
  saveRuntimeEventLog,
} from "../storage/runtimeEventRepository";
import { getLocalApprovalSigningSecret } from "./runtimeSecrets";

let runtimeEventLog:
  RuntimeEventLog =
  loadRuntimeEventLog();

registerRuntimeEventRepositorySync({
  onClear: () => {
    runtimeEventLog = {
      nextSequence: 1,
      events: [],
    };
  },
  onSave: (saved) => {
    runtimeEventLog = saved;
  },
});

/**
 * Appends a runtime event to the shared runtime event store.
 *
 * @param input Runtime event input.
 * @returns Appended runtime event record.
 *
 * SIDE EFFECT:
 * - Mutates module-level runtime event log state.
 * - Persists runtime event log to disk.
 */
export function appendRuntimeEventToStore(
  input: RuntimeEventInput
): RuntimeEventRecord {
  const updated =
    appendRuntimeEvent(
      runtimeEventLog,
      input,
      getLocalApprovalSigningSecret()
    );

  runtimeEventLog =
    saveRuntimeEventLog(
      updated
    );

  return updated.events[
    updated.events.length - 1
  ];
}

/** Verifies the hash chain and HMAC signatures of the persisted runtime event log. */
export function verifyRuntimeEventStoreIntegrity(): RuntimeEventLogIntegrityResult {
  return verifyRuntimeEventLogIntegrity(
    runtimeEventLog,
    getLocalApprovalSigningSecret()
  );
}

/**
 * Lists runtime events from the shared runtime event store.
 *
 * @returns Runtime event records.
 *
 * SIDE EFFECT: Reads module-level runtime event log state.
 */
export function listRuntimeEventStore():
  RuntimeEventRecord[] {
  return listRuntimeEvents(
    runtimeEventLog
  );
}

/**
 * Gets current runtime event log state.
 *
 * @returns Runtime event log.
 *
 * SIDE EFFECT: Reads module-level runtime event log state.
 */
export function getRuntimeEventStore():
  RuntimeEventLog {
  return {
    nextSequence:
      runtimeEventLog.nextSequence,
    events: [
      ...runtimeEventLog.events,
    ],
  };
}

/**
 * Clears shared runtime event store and persisted event log.
 *
 * @returns void
 *
 * SIDE EFFECT:
 * - Mutates module-level runtime event log state.
 * - Deletes persisted runtime event log.
 */
export function clearRuntimeEventStore():
  void {
  clearRuntimeEventLog();

  runtimeEventLog = {
    nextSequence: 1,
    events: [],
  };
}
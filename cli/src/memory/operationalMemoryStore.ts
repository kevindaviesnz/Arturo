import {
  createOperationalMemoryEntry,
  isOperationalMemoryScopedForContext,
  signOperationalMemoryEntry,
  verifyOperationalMemoryIntegrity,
  type OperationalMemoryEntry,
  type OperationalMemoryScopeContext,
} from "./operationalMemory";
import { getLocalApprovalSigningSecret } from "../runtime/runtimeSecrets";

import {
  clearPersistedOperationalMemory,
  deletePersistedOperationalMemoryEntry,
  loadOperationalMemoryEntries,
  saveOperationalMemoryEntry,
} from "../storage/operationalMemoryRepository";

const operationalMemory: Record<string, OperationalMemoryEntry> =
  Object.fromEntries(
    loadOperationalMemoryEntries()
      .filter(
        (entry) => entry.source !== "chapter-8-seed"
      )
      .map(
      (entry) => [
        entry.id,
        entry,
      ]
    )
  );

export const DEFAULT_OPERATIONAL_MEMORY_SCOPE =
  "global";

/** Returns integrity status of one memory entry against the local signing key. */
export function checkOperationalMemoryIntegrity(
  entry: OperationalMemoryEntry
): "verified" | "legacy" | "tampered" {
  return verifyOperationalMemoryIntegrity(entry, getLocalApprovalSigningSecret());
}

/** Counts how many stored Operational Memory entries failed or lack tamper verification. */
export function countTamperedOperationalMemoryEntries(): number {
  return Object.values(operationalMemory).filter(
    (entry) => checkOperationalMemoryIntegrity(entry) !== "verified"
  ).length;
}

/** Returns whether provenance and integrity permit a memory entry to influence execution. */
export function isOperationalMemoryEligibleForExecution(
  entry: OperationalMemoryEntry
): boolean {
  if (checkOperationalMemoryIntegrity(entry) !== "verified") {
    return false;
  }
  return entry.source === "manual" ||
    entry.source?.startsWith("verified:") === true ||
    entry.source?.startsWith("human-approved:") === true;
}

/**
 * Lists eligible, tamper-checked Operational Memory entries across one or more
 * scopes while enforcing strict client/work boundary isolation.
 */
export function listEligibleOperationalMemoryForContext(input: {
  readonly scopeIds: readonly string[];
  readonly clientId?: string;
  readonly workId?: string;
}): readonly OperationalMemoryEntry[] {
  const scopeSet = new Set(input.scopeIds);
  const context: OperationalMemoryScopeContext = {
    ...(input.clientId ? { clientId: input.clientId } : {}),
    ...(input.workId ? { workId: input.workId } : {}),
  };
  return Object.values(operationalMemory).filter(
    (entry) =>
      scopeSet.has(entry.scopeId) &&
      isOperationalMemoryEligibleForExecution(entry) &&
      isOperationalMemoryScopedForContext(entry, context)
  );
}

/** Returns whether an eligible entry represents a verified learned lesson. */
export function isRetainedOperationalLesson(
  entry: OperationalMemoryEntry
): boolean {
  return entry.source?.startsWith("verified:") === true ||
    entry.source?.startsWith("human-approved:") === true;
}

/**
 * Purpose: Clears all Operational Memory.
 *
 * Params:
 * - None.
 *
 * Returns:
 * - void
 *
 * SIDE EFFECT:
 * - Mutates in-memory Operational Memory.
 * - Clears persisted Operational Memory.
 */
export function clearOperationalMemory(): void {
  Object.keys(
    operationalMemory
  ).forEach(
    (id) => {
      delete operationalMemory[id];
    }
  );

  clearPersistedOperationalMemory();
}

/**
 * Purpose: Lists Operational Memory entries for a scope.
 *
 * Params:
 * - scopeId: Memory scope id.
 *
 * Returns:
 * - Operational Memory entries for the scope.
 *
 * SIDE EFFECT:
 * - Reads in-memory Operational Memory.
 */
export function listOperationalMemory(
  scopeId: string = DEFAULT_OPERATIONAL_MEMORY_SCOPE
): readonly OperationalMemoryEntry[] {
  return Object.values(
    operationalMemory
  ).filter(
    (entry) =>
      entry.scopeId === scopeId
  );
}

/** Lists Operational Memory across all Business Function scopes. */
export function listAllOperationalMemory(): readonly OperationalMemoryEntry[] {
  return Object.values(operationalMemory)
    .slice()
    .sort((left, right) => left.createdAt - right.createdAt);
}

/**
 * Purpose: Saves an Operational Memory entry.
 *
 * Params:
 * - entry: Operational Memory entry.
 *
 * Returns:
 * - Saved Operational Memory entry.
 *
 * SIDE EFFECT:
 * - Mutates in-memory Operational Memory.
 * - Persists Operational Memory.
 */
export function saveOperationalMemory(
  entry: OperationalMemoryEntry
): OperationalMemoryEntry {
  operationalMemory[entry.id] =
    entry;

  saveOperationalMemoryEntry(
    entry
  );

  return entry;
}

/** Removes one Operational Memory entry from active and persisted state. */
export function removeOperationalMemory(id: string): boolean {
  if (!operationalMemory[id]) return false;
  delete operationalMemory[id];
  deletePersistedOperationalMemoryEntry(id);
  return true;
}

/**
 * Purpose: Adds an Operational Memory entry.
 *
 * Params:
 * - input: Memory creation input.
 *
 * Returns:
 * - Created Operational Memory entry.
 *
 * SIDE EFFECT:
 * - Mutates in-memory Operational Memory.
 * - Persists Operational Memory.
 */
export function addOperationalMemory(
  input: {
    readonly scopeId?: string;
    readonly content: string;
    readonly source?: string;
    readonly clientId?: string;
    readonly workId?: string;
    readonly now?: number;
  }
): OperationalMemoryEntry {
  const unsigned =
    createOperationalMemoryEntry({
      id:
        crypto.randomUUID(),
      scopeId:
        input.scopeId ?? DEFAULT_OPERATIONAL_MEMORY_SCOPE,
      content:
        input.content,
      source:
        input.source,
      clientId: input.clientId,
      workId: input.workId,
      now:
        input.now,
    });
  const entry: OperationalMemoryEntry = {
    ...unsigned,
    integritySignature: signOperationalMemoryEntry(
      unsigned,
      getLocalApprovalSigningSecret()
    ),
  };

  return saveOperationalMemory(
    entry
  );
}

/**
 * Purpose: Reads Chapter 8 Operational Memory without fabricating examples.
 *
 * Params:
 * - scopeId: Memory scope id.
 *
 * Returns:
 * - Operational Memory entries after seeding.
 *
 * SIDE EFFECT:
 * - Reads Operational Memory.
 */
export function ensureChapterEightOperationalMemory(
  scopeId: string = DEFAULT_OPERATIONAL_MEMORY_SCOPE
): readonly OperationalMemoryEntry[] {
  return listOperationalMemory(
    scopeId
  );
}

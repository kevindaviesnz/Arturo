/**
 * The wipe itself, in the order the reset brief final sets (story 7):
 *
 * 1. Write the reset record outside the wiped folders, and read it back.
 *    If that fails, nothing is wiped.
 * 2. Write the in-progress marker.
 * 3. Clear every store in the registry: the database in one transaction,
 *    then the files and in-memory state.
 * 4. Rotate the auto-provisioned signing key (an external key is kept).
 * 5. Write the reset Event, the first Event in the fresh log.
 * 6. Put back the default operator Worker, as today.
 * 7. Complete the record with the new key's fingerprint; remove the marker.
 *
 * If Arturo stops between 2 and 7, the marker is still there, and the next
 * start finishes the wipe (finishInterruptedReset). The owner has already
 * confirmed, and every clear can safely run twice.
 *
 * SIDE EFFECT: Deletes every record in the registry; writes the record.
 */

import { initializeDefaultWorkers } from "../control/workers";
import { listApprovalChains } from "../runtime/approvalChainStore";
import { broadcastEvent } from "../runtime/runtimeEventPublisher";
import { loadAllResultSignOffs } from "../storage/resultSignOffRepository";
import { readResetInventory } from "./resetInventory";
import type { ResetOperator } from "./resetOwner";
import { resolveResetPaths, type ResetPaths } from "./resetPaths";
import {
  buildResetRecord,
  completeResetRecord,
  describeResetRecordForEvent,
  writeResetRecord,
} from "./resetRecord";
import { clearRegistryStores, readResetMarker, removeResetMarker, writeResetMarker } from "./resetRegistry";
import { readSigningKeyStanding, rotateAutoProvisionedKey, type SigningKeyStanding } from "./resetSigningKey";
import type { SavedCopy } from "./resetCopy";

export type WipeOutcome =
  | { readonly wiped: true; readonly recordPath: string; readonly keyBefore: SigningKeyStanding; readonly keyAfter: SigningKeyStanding; readonly paths: ResetPaths }
  | { readonly wiped: false; readonly refused: string; readonly recordPath?: string };

/** Clears, rotates, records the Event and restores the default Worker. SIDE EFFECT: Deletes everything. */
function clearRotateAndRecord(eventText: string): SigningKeyStanding {
  clearRegistryStores();
  const keyAfter = rotateAutoProvisionedKey();
  broadcastEvent("runtime.reset", "success", eventText);
  initializeDefaultWorkers();
  return keyAfter;
}

/**
 * Runs a confirmed wipe. The caller has already checked the owner, the legal
 * hold, the copy rule and the typed names.
 *
 * SIDE EFFECT: Writes the record; deletes every record in the registry.
 */
export function runConfirmedWipe(input: {
  readonly operator: ResetOperator;
  readonly copy?: SavedCopy;
  readonly now?: number;
}): WipeOutcome {
  const at = input.now ?? Date.now();
  const paths = resolveResetPaths();
  const keyBefore = readSigningKeyStanding();
  const inventory = readResetInventory();
  const record = buildResetRecord({
    operator: input.operator,
    inventory,
    at,
    ...(input.copy ? { copy: { folder: input.copy.folder, manifestSha256: input.copy.manifestSha256, signingKeyExported: input.copy.signingKeyExported } } : {}),
    keySource: keyBefore.source.source,
    ...(keyBefore.fingerprint ? { keyBefore: keyBefore.fingerprint } : {}),
    paths,
  });
  const written = writeResetRecord(record, paths);
  if ("refused" in written) {
    return { wiped: false, refused: `Couldn't write the reset record, so nothing was deleted. ${written.refused}` };
  }
  try {
    writeResetMarker({ startedAt: at, recordPath: written.path });
  } catch (error) {
    return { wiped: false, recordPath: written.path, refused: `Couldn't mark the wipe as started, so nothing was deleted. ${error instanceof Error ? error.message : String(error)}` };
  }
  try {
    const keyAfter = clearRotateAndRecord(describeResetRecordForEvent(record, written.path));
    completeResetRecord(written.path, keyAfter.fingerprint);
    removeResetMarker();
    return { wiped: true, recordPath: written.path, keyBefore, keyAfter, paths };
  } catch (error) {
    return {
      wiped: false,
      recordPath: written.path,
      refused: `The wipe stopped part-way: ${error instanceof Error ? error.message : String(error)}. Arturo will finish it the next time it starts. The reset record is in ${written.path}.`,
    };
  }
}

/**
 * Finishes a wipe that stopped part-way, at the next start. Returns a line
 * to show, or undefined when no wipe was under way.
 *
 * SIDE EFFECT: May delete every record in the registry.
 */
export function finishInterruptedReset(): string | undefined {
  const marker = readResetMarker();
  if (!marker) return undefined;
  const keyAfter = clearRotateAndRecord(`A wipe that stopped part-way was finished.${marker.recordPath ? ` Reset record: ${marker.recordPath}.` : ""}`);
  if (marker.recordPath) completeResetRecord(marker.recordPath, keyAfter.fingerprint);
  removeResetMarker();
  return `A wipe that stopped part-way has been finished. Arturo's records were deleted.${marker.recordPath ? ` The reset record is in ${marker.recordPath}.` : ""}`;
}

/** The test-only route's refusal (reset brief final, story 8). */
export const DEMO_RESET_REFUSAL =
  "These records include sign-offs or go-aheads, so the demonstration will not wipe them. Nothing was deleted. Use a separate demo data folder (ARTURO_DATA_DIRECTORY), or wipe with /reset as the owner.";

/**
 * The test-only route for the demonstration seed (reset brief final, story 8,
 * section 8 question 2). It refuses whenever any sign-off or go-ahead exists,
 * so it can only ever empty data that holds no signed records. It still
 * writes the reset record first, and still rotates the key.
 *
 * SIDE EFFECT: May delete every record in the registry.
 */
export function resetForDemonstration(now = Date.now()): WipeOutcome {
  const signed = loadAllResultSignOffs().length > 0
    || listApprovalChains().some((chain) => chain.decisions.length > 0);
  if (signed) return { wiped: false, refused: DEMO_RESET_REFUSAL };
  return runConfirmedWipe({ operator: { name: "the demonstration seed", verifiedOwner: false }, now });
}

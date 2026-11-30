/**
 * The reset record (reset brief final, story 7). Written, and read back,
 * before any store is cleared, in a folder outside the data directory and
 * the database's folder; if that fails, nothing is wiped. After the wipe it
 * is updated with the new key's fingerprint, and it is also the first Event
 * in the fresh log.
 *
 * It names who ran the wipe and whether they were verified as the owner,
 * when (NZ time, with the zone), the business names, counts of what was
 * destroyed and the dates they covered, the fingerprint of the records, the
 * copy (if any) with its digest, and the signing-key fingerprints before and
 * after. It holds no client names or matter titles (Amy).
 *
 * SIDE EFFECT: Writes and reads files outside the data directory.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { formatNzTime } from "../core/nzTime";
import { writePrivateFileAtomic } from "../storage/atomicFile";
import type { ResetInventory } from "./resetInventory";
import type { ResetOperator } from "./resetOwner";
import { refuseOutsideDirectory, resetStamp, type ResetPaths } from "./resetPaths";

export type ResetRecord = {
  readonly kind: "arturo-reset-record";
  readonly version: 1;
  readonly ranBy: string;
  readonly ranByUserId?: string;
  readonly verifiedOwner: boolean;
  readonly at: number;
  readonly atNz: string;
  readonly businesses: readonly string[];
  readonly destroyed: {
    readonly signOffs: number;
    /** Results accepted by AI workers, apart from a person's sign-offs. */
    readonly aiAcceptances: number;
    readonly signOffsOnLockedWork: number;
    readonly goAheads: number;
    readonly emailAcceptances: number;
    readonly events: number;
    readonly tasks: number;
    readonly passkeys: number;
  };
  readonly coveredFromNz?: string;
  readonly coveredToNz?: string;
  readonly chainFingerprint: string;
  readonly copy: { readonly taken: false } | { readonly taken: true; readonly folder: string; readonly manifestSha256: string; readonly signingKeyExported: boolean };
  readonly signingKey: {
    readonly source: "auto" | "file" | "environment";
    readonly fingerprintBefore: string | null;
    /** null until the wipe has rotated (or kept) the key. */
    readonly fingerprintAfter: string | null;
  };
  readonly dataDirectory: string;
  readonly databaseFile: string;
};

/** Builds the record from what is about to be destroyed. PURE. */
export function buildResetRecord(input: {
  readonly operator: ResetOperator;
  readonly inventory: ResetInventory;
  readonly at: number;
  readonly copy?: { readonly folder: string; readonly manifestSha256: string; readonly signingKeyExported: boolean };
  readonly keySource: "auto" | "file" | "environment";
  readonly keyBefore?: string;
  readonly paths: ResetPaths;
}): ResetRecord {
  const { inventory } = input;
  return {
    kind: "arturo-reset-record",
    version: 1,
    ranBy: input.operator.name,
    ...(input.operator.userId ? { ranByUserId: input.operator.userId } : {}),
    verifiedOwner: input.operator.verifiedOwner,
    at: input.at,
    atNz: formatNzTime(input.at),
    businesses: [...inventory.businesses],
    destroyed: {
      signOffs: inventory.signOffs,
      aiAcceptances: inventory.aiAcceptances,
      signOffsOnLockedWork: inventory.signOffsOnLockedWork,
      goAheads: inventory.goAheads,
      emailAcceptances: inventory.emailAcceptances,
      events: inventory.events,
      tasks: inventory.tasks,
      passkeys: inventory.passkeys,
    },
    ...(inventory.coveredFrom !== undefined ? { coveredFromNz: formatNzTime(inventory.coveredFrom) } : {}),
    ...(inventory.coveredTo !== undefined ? { coveredToNz: formatNzTime(inventory.coveredTo) } : {}),
    chainFingerprint: inventory.chainFingerprint,
    copy: input.copy ? { taken: true, ...input.copy } : { taken: false },
    signingKey: { source: input.keySource, fingerprintBefore: input.keyBefore ?? null, fingerprintAfter: null },
    dataDirectory: input.paths.dataDirectory,
    databaseFile: input.paths.databaseFile,
  };
}

/** One line for the fresh log's first Event. PURE. */
export function describeResetRecordForEvent(record: ResetRecord, recordPath: string): string {
  return [
    `Arturo was wiped by ${record.ranBy}${record.verifiedOwner ? " (signed in as the owner)" : " (no business yet; no owner to check)"} at ${record.atNz}.`,
    `Destroyed: ${record.destroyed.signOffs} sign-offs by a person, ${record.destroyed.aiAcceptances ?? 0} acceptances by AI workers, ${record.destroyed.goAheads} go-aheads, ${record.destroyed.events} Events.`,
    record.copy.taken ? `Copy: ${record.copy.folder} (manifest SHA-256 ${record.copy.manifestSha256}).` : "No copy was saved.",
    `Reset record: ${recordPath}.`,
  ].join(" ");
}

/**
 * Writes the record outside the wiped folders and reads it back. Returns
 * the path, or a refusal: if this fails, the caller wipes nothing.
 *
 * SIDE EFFECT: Writes one file.
 */
export function writeResetRecord(record: ResetRecord, paths: ResetPaths): { readonly path: string } | { readonly refused: string } {
  const outside = refuseOutsideDirectory(paths.recordDirectory, paths.dataDirectory, paths.databaseFile);
  if (outside) return { refused: outside };
  const filePath = path.join(paths.recordDirectory, `${resetStamp(record.at)}.json`);
  const text = `${JSON.stringify(record, null, 2)}\n`;
  try {
    writePrivateFileAtomic(filePath, text);
    const back = fs.readFileSync(filePath, "utf8");
    if (sha256(back) !== sha256(text)) return { refused: "The reset record did not read back as written." };
  } catch (error) {
    return { refused: error instanceof Error ? error.message : String(error) };
  }
  return { path: filePath };
}

/**
 * Adds the key's fingerprint after the wipe. If this fails the record still
 * stands, with "after" unknown.
 *
 * SIDE EFFECT: Rewrites one file.
 */
export function completeResetRecord(filePath: string, fingerprintAfter: string | undefined): boolean {
  try {
    const record = JSON.parse(fs.readFileSync(filePath, "utf8")) as ResetRecord;
    writePrivateFileAtomic(filePath, `${JSON.stringify({ ...record, signingKey: { ...record.signingKey, fingerprintAfter: fingerprintAfter ?? null } }, null, 2)}\n`);
    return true;
  } catch {
    return false;
  }
}

/** PURE. */
export function sha256(text: string | Buffer): string {
  return crypto.createHash("sha256").update(text).digest("hex");
}

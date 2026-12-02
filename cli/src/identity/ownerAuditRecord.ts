/**
 * Shared signing, reason validation, and outside-data-folder audit record
 * helpers for owner handover (THREAT_MODEL item 4) and owner recovery
 * (THREAT_MODEL item 36).
 *
 * Keeps HMAC payload signing, constant-time signature checks, own-words
 * reason validation, and path-contained outside record writes in one place
 * so neither flow can drift.
 *
 * SIDE EFFECT: Reads the signing secret and environment; writes outside audit files.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { resetStamp, resolveResetPaths, refuseOutsideDirectory } from "../reset/resetPaths";
import { WEB_SEARCH_REASON_MAX_CHARS } from "../runtime/chainLimits";
import { getLocalApprovalSigningSecret } from "../runtime/runtimeSecrets";
import { writePrivateFileAtomic } from "../storage/atomicFile";

const YES_ONLY = new Set(["y", "yes", "ok", "okay"]);
export const OWNER_NOTHING_CHANGED = "Nothing was changed.";

export type OwnerAuditRefusal = { readonly refused: string };

/** Signs a structured identity payload with the local approval signing secret. SIDE EFFECT: Reads the signing secret. */
export function signIdentityPayload(purpose: string, fields: Record<string, unknown>): string {
  return crypto
    .createHmac("sha256", getLocalApprovalSigningSecret())
    .update(JSON.stringify({ purpose, ...fields }))
    .digest("hex");
}

/** Constant-time comparison between an expected hex HMAC and a stored value. PURE. */
export function verifyIdentitySignature(expectedHex: string, actual: string | undefined): boolean {
  const expected = Buffer.from(expectedHex);
  const got = Buffer.from(String(actual ?? ""));
  return expected.length === got.length && crypto.timingSafeEqual(expected, got);
}

/** Validates a human-typed loosening reason in their own words. PURE. */
export function validateOwnWordsReason(reason: string): string | undefined {
  const trimmed = reason.trim();
  if (!trimmed || YES_ONLY.has(trimmed.toLowerCase())) return "Say why, in your own words, not only yes.";
  if (trimmed.length > WEB_SEARCH_REASON_MAX_CHARS) return `Keep the reason under ${WEB_SEARCH_REASON_MAX_CHARS} characters.`;
  return undefined;
}

/**
 * Strips path separators and unsafe characters from an identifier used inside
 * an outside-data-folder audit filename. PURE.
 */
export function sanitizedRecordSegment(value: string): string {
  const cleaned = value
    .replace(/[^A-Za-z0-9_-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return cleaned || "unknown";
}

/**
 * Verifies that an outside record directory lies outside Arturo's data folder
 * and database file. Returns a refusal string or undefined.
 *
 * SIDE EFFECT: Reads the environment and file system.
 */
export function refuseOutsideRecordFolder(directory: string, subject: string): string | undefined {
  const paths = resolveResetPaths();
  const outside = refuseOutsideDirectory(directory, paths.dataDirectory, paths.databaseFile);
  return outside ? `${outside} The record of ${subject} must outlive /reset. ${OWNER_NOTHING_CHANGED}` : undefined;
}

/**
 * Writes one JSON audit record outside the data folder, enforces strict
 * directory containment after path resolution, and reads the file back to
 * confirm byte-for-byte persistence.
 *
 * SIDE EFFECT: Writes and reads one file.
 */
export function writeOutsideIdentityRecord(input: {
  readonly directory: string;
  readonly subject: string;
  readonly step: string;
  readonly enterpriseId: string;
  readonly record: Record<string, unknown>;
  readonly at: number;
}): OwnerAuditRefusal | undefined {
  const folderProblem = refuseOutsideRecordFolder(input.directory, input.subject);
  if (folderProblem) return { refused: folderProblem };

  const safeStep = sanitizedRecordSegment(input.step);
  const safeEnterprise = sanitizedRecordSegment(input.enterpriseId);
  const fileName = `${resetStamp(input.at)} ${safeStep} ${safeEnterprise} ${crypto.randomBytes(3).toString("hex")}.json`;
  const resolvedDir = path.resolve(input.directory);
  const resolvedFile = path.resolve(resolvedDir, fileName);
  if (!resolvedFile.startsWith(`${resolvedDir}${path.sep}`)) {
    return { refused: `The record of ${input.subject} resolved outside its record folder. ${OWNER_NOTHING_CHANGED}` };
  }

  const text = `${JSON.stringify(input.record, null, 2)}\n`;
  try {
    writePrivateFileAtomic(resolvedFile, text);
    if (fs.readFileSync(resolvedFile, "utf8") !== text) {
      return { refused: `The record of ${input.subject} did not read back as written. ${OWNER_NOTHING_CHANGED}` };
    }
  } catch (error) {
    return {
      refused: `The record of ${input.subject} could not be written (${error instanceof Error ? error.message : String(error)}). ${OWNER_NOTHING_CHANGED}`,
    };
  }
  return undefined;
}

/**
 * The signing key on a wipe (reset brief final, story 7). The auto-provisioned
 * key in the data directory is rotated: deleted, and a new one provisioned,
 * so old signatures cannot be passed off as new records, or the reverse. A
 * key supplied from outside (APPROVAL_SIGNING_SECRET_FILE, or the environment)
 * is never touched, and the warning and the result say it survives.
 *
 * Fingerprints are the first 16 hex characters of the key's SHA-256: enough
 * to tell two keys apart, and no help to anyone trying to forge.
 *
 * SIDE EFFECT: Reads, deletes and provisions the local key file.
 */

import crypto from "node:crypto";
import fs from "node:fs";

import {
  describeApprovalSigningSecretSource,
  getLocalApprovalSigningSecret,
  type ApprovalSigningSecretSource,
} from "../runtime/runtimeSecrets";

export type SigningKeyStanding = {
  readonly source: ApprovalSigningSecretSource;
  /** Undefined when the auto-provisioned key has not been created yet. */
  readonly fingerprint?: string;
};

/** PURE. */
export function keyFingerprint(key: string): string {
  return crypto.createHash("sha256").update(key.trim()).digest("hex").slice(0, 16);
}

/** Reads the key's fingerprint without creating one. SIDE EFFECT: Reads the key. */
export function readSigningKeyStanding(env: NodeJS.ProcessEnv = process.env): SigningKeyStanding {
  const source = describeApprovalSigningSecretSource(env);
  if (source.source === "auto" && !fs.existsSync(source.path)) {
    return { source };
  }
  return { source, fingerprint: keyFingerprint(getLocalApprovalSigningSecret(env)) };
}

/** Whether the key will survive the wipe. PURE. */
export function keySurvivesWipe(standing: SigningKeyStanding): boolean {
  return standing.source.source !== "auto";
}

/**
 * The line the warning and the result use when the key survives. PURE.
 */
export function survivingKeyLine(standing: SigningKeyStanding): string | undefined {
  if (standing.source.source === "file") {
    return `The signing key file ${standing.source.path} is kept. Anyone who holds it can still check, and forge, the old signatures.`;
  }
  if (standing.source.source === "environment") {
    return "The signing key set in APPROVAL_SIGNING_SECRET is kept. Anyone who holds it can still check, and forge, the old signatures.";
  }
  return undefined;
}

/**
 * Rotates the auto-provisioned key: deletes it and provisions a new one. An
 * external key is left as it is. Returns the fingerprint after.
 *
 * SIDE EFFECT: May delete and create the key file.
 */
export function rotateAutoProvisionedKey(env: NodeJS.ProcessEnv = process.env): SigningKeyStanding {
  const source = describeApprovalSigningSecretSource(env);
  if (source.source === "auto" && fs.existsSync(source.path)) {
    fs.unlinkSync(source.path);
  }
  return { source, fingerprint: keyFingerprint(getLocalApprovalSigningSecret(env)) };
}

/** The old key's text, for the separately warned export only. SIDE EFFECT: Reads the key. */
export function readSigningKeyForExport(env: NodeJS.ProcessEnv = process.env): string {
  return getLocalApprovalSigningSecret(env);
}

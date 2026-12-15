/**
 * Local per-person Ed25519 asymmetric signing keys with owner-confirmed
 * enrolment, password-encrypted private key storage (scrypt + AES-256-GCM),
 * and key rotation that preserves verification of historical signed records.
 *
 * Security invariants:
 * - Private keys are NEVER stored in plaintext on disk; they are encrypted
 *   with a per-key random salt via scrypt + AES-256-GCM using the person's
 *   sign-in password and unlocked only in process memory for the active session.
 * - Each registry record (public key, person, enterprise, status, validity
 *   timestamps) is HMAC-signed with `purpose: "person-signing-key", version: 1`
 *   so an attacker with SQLite write access cannot swap a public key or
 *   un-revoke a revoked key.
 * - Retired keys remain verifiable for historical decisions signed before
 *   rotation; revoked keys cannot sign new decisions and are explicitly
 *   flagged during inspection.
 */

import crypto from "node:crypto";

import { getLocalApprovalSigningSecret } from "../runtime/runtimeSecrets";
import {
  clearPersistedPersonSigningKeys,
  listPersonSigningKeyRows,
  loadPersonSigningKeyRow,
  savePersonSigningKeyRow,
} from "../storage/personSigningKeyRepository";
import { isOwner, signInOn } from "./companySignIn";

export type PersonSigningKeyStatus = "active" | "retired" | "revoked";

export type ScryptCostParams = {
  readonly N: number;
  readonly r: number;
  readonly p: number;
};

export type EncryptedPrivateKeyEnvelope = {
  readonly algorithm: "scrypt-aes-256-gcm";
  readonly saltHex: string;
  readonly ivHex: string;
  readonly tagHex: string;
  readonly ciphertextHex: string;
  /** Stored KDF parameters so future cost upgrades keep older keys readable. */
  readonly scryptParams?: ScryptCostParams;
  /** True when AES-GCM AAD binds the ciphertext to (keyId, enterpriseId, personName). */
  readonly aadBound?: boolean;
};

const CURRENT_SCRYPT_PARAMS: ScryptCostParams = { N: 32768, r: 8, p: 1 };
const LEGACY_SCRYPT_PARAMS: ScryptCostParams = { N: 16384, r: 8, p: 1 };

export type PersonSigningKeyRecord = {
  readonly keyId: string;
  readonly enterpriseId: string;
  readonly personName: string;
  readonly algorithm: "ed25519";
  readonly publicKeyPem: string;
  readonly encryptedPrivateKey: EncryptedPrivateKeyEnvelope;
  readonly status: PersonSigningKeyStatus;
  readonly enrolledBy: string;
  readonly enrolledAt: number;
  readonly retiredAt?: number;
  readonly revokedAt?: number;
  readonly revokedBy?: string;
  readonly revokeReason?: string;
  readonly registrySignature: string;
};

export type VerifiedPersonSigningKey =
  | { readonly verified: true; readonly record: PersonSigningKeyRecord }
  | { readonly verified: false; readonly keyId: string; readonly reason: string };

export type PersonalSignatureVerification =
  | {
      readonly ok: true;
      readonly keyId: string;
      readonly personName: string;
      readonly keyStatus: "active" | "retired";
      readonly enrolledAt: number;
      readonly retiredAt?: number;
    }
  | {
      readonly ok: false;
      readonly keyId: string;
      readonly reason: string;
      readonly keyStatus?: PersonSigningKeyStatus;
    };

type UnlockedKeyEntry = {
  readonly keyId: string;
  readonly enterpriseId: string;
  readonly personName: string;
  readonly privateKey: crypto.KeyObject;
};

const unlockedKeys = new Map<string, UnlockedKeyEntry>();

function unlockMapKey(enterpriseId: string, personName: string): string {
  return `${enterpriseId.trim().toLowerCase()}::${personName.trim().toLowerCase()}`;
}

function registryPayloadOf(
  record: Omit<PersonSigningKeyRecord, "registrySignature">
): string {
  return JSON.stringify({
    purpose: "person-signing-key",
    version: 1,
    keyId: record.keyId,
    enterpriseId: record.enterpriseId,
    personName: record.personName,
    algorithm: record.algorithm,
    publicKeyPem: record.publicKeyPem,
    encryptedPrivateKey: record.encryptedPrivateKey,
    status: record.status,
    enrolledBy: record.enrolledBy,
    enrolledAt: record.enrolledAt,
    retiredAt: record.retiredAt ?? null,
    revokedAt: record.revokedAt ?? null,
    revokedBy: record.revokedBy ?? null,
    revokeReason: record.revokeReason ?? null,
  });
}

function signRegistryRecord(
  record: Omit<PersonSigningKeyRecord, "registrySignature">
): string {
  return crypto
    .createHmac("sha256", getLocalApprovalSigningSecret())
    .update(registryPayloadOf(record), "utf8")
    .digest("hex");
}

function verifyRegistryRecord(raw: unknown, fallbackKeyId: string): VerifiedPersonSigningKey {
  if (!raw || typeof raw !== "object") {
    return { verified: false, keyId: fallbackKeyId, reason: "Invalid signing-key record." };
  }
  const candidate = raw as PersonSigningKeyRecord;
  if (
    typeof candidate.keyId !== "string" ||
    typeof candidate.enterpriseId !== "string" ||
    typeof candidate.personName !== "string" ||
    typeof candidate.publicKeyPem !== "string" ||
    typeof candidate.registrySignature !== "string"
  ) {
    return { verified: false, keyId: fallbackKeyId, reason: "Signing-key record is missing required fields." };
  }
  const { registrySignature, ...unsigned } = candidate;
  const expected = Buffer.from(signRegistryRecord(unsigned), "utf8");
  const actual = Buffer.from(registrySignature, "utf8");
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    return {
      verified: false,
      keyId: candidate.keyId,
      reason: "Signing-key record FAILED HMAC integrity check.",
    };
  }
  return { verified: true, record: candidate };
}

function deriveWrappingKey(
  password: string,
  salt: Buffer,
  params: ScryptCostParams = CURRENT_SCRYPT_PARAMS
): Buffer {
  return crypto.scryptSync(password, salt, 32, {
    N: params.N,
    r: params.r,
    p: params.p,
    maxmem: Math.max(64 * 1024 * 1024, 128 * params.N * params.r * 2),
  });
}

function wrappingAad(keyId: string, enterpriseId: string, personName: string): Buffer {
  return Buffer.from(
    JSON.stringify({
      purpose: "person-signing-key-wrap",
      version: 1,
      keyId,
      enterpriseId,
      personName: personName.trim().toLowerCase(),
    }),
    "utf8"
  );
}

function encryptPrivateKeyPem(
  privateKeyPem: string,
  password: string,
  binding: { readonly keyId: string; readonly enterpriseId: string; readonly personName: string }
): EncryptedPrivateKeyEnvelope {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = deriveWrappingKey(password, salt, CURRENT_SCRYPT_PARAMS);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(wrappingAad(binding.keyId, binding.enterpriseId, binding.personName));
  const ciphertext = Buffer.concat([
    cipher.update(privateKeyPem, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return {
    algorithm: "scrypt-aes-256-gcm",
    saltHex: salt.toString("hex"),
    ivHex: iv.toString("hex"),
    tagHex: tag.toString("hex"),
    ciphertextHex: ciphertext.toString("hex"),
    scryptParams: CURRENT_SCRYPT_PARAMS,
    aadBound: true,
  };
}

function decryptPrivateKeyPem(
  envelope: EncryptedPrivateKeyEnvelope,
  password: string,
  binding: { readonly keyId: string; readonly enterpriseId: string; readonly personName: string }
): string | undefined {
  try {
    const salt = Buffer.from(envelope.saltHex, "hex");
    const iv = Buffer.from(envelope.ivHex, "hex");
    const tag = Buffer.from(envelope.tagHex, "hex");
    const ciphertext = Buffer.from(envelope.ciphertextHex, "hex");
    const params = envelope.scryptParams ?? LEGACY_SCRYPT_PARAMS;
    const key = deriveWrappingKey(password, salt, params);
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    if (envelope.aadBound) {
      decipher.setAAD(wrappingAad(binding.keyId, binding.enterpriseId, binding.personName));
    }
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  } catch {
    return undefined;
  }
}

function allocateUniqueKeyId(): string {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const candidate = `key-${crypto.randomBytes(6).toString("hex")}`;
    if (!loadPersonSigningKeyRow(candidate)) {
      return candidate;
    }
  }
  throw new Error("Could not allocate a unique personal signing key ID.");
}

function persistSignedRecord(
  unsigned: Omit<PersonSigningKeyRecord, "registrySignature">
): PersonSigningKeyRecord {
  const signed: PersonSigningKeyRecord = {
    ...unsigned,
    registrySignature: signRegistryRecord(unsigned),
  };
  savePersonSigningKeyRow({
    keyId: signed.keyId,
    enterpriseId: signed.enterpriseId,
    personName: signed.personName,
    status: signed.status,
    recordJson: JSON.stringify(signed),
    enrolledAt: signed.enrolledAt,
  });
  return signed;
}

/**
 * Lists and verifies all personal signing keys (optionally scoped to one business).
 *
 * @param enterpriseId Optional business ID filter.
 * @returns Verified or failed-check personal signing key records.
 *
 * SIDE EFFECT: Reads SQLite and APPROVAL_SIGNING_SECRET.
 */
export function listPersonSigningKeys(
  enterpriseId?: string
): readonly VerifiedPersonSigningKey[] {
  return listPersonSigningKeyRows(enterpriseId).map((row) => {
    try {
      return verifyRegistryRecord(JSON.parse(row.recordJson), row.keyId);
    } catch {
      return {
        verified: false as const,
        keyId: row.keyId,
        reason: "Unreadable signing-key JSON.",
      };
    }
  });
}

/**
 * Reads and verifies one personal signing key by keyId.
 *
 * @param keyId Key identifier.
 * @returns Verified or failed-check record, or undefined when absent.
 *
 * SIDE EFFECT: Reads SQLite and APPROVAL_SIGNING_SECRET.
 */
export function getPersonSigningKey(keyId: string): VerifiedPersonSigningKey | undefined {
  const row = loadPersonSigningKeyRow(keyId);
  if (!row) return undefined;
  try {
    return verifyRegistryRecord(JSON.parse(row.recordJson), row.keyId);
  } catch {
    return { verified: false, keyId: row.keyId, reason: "Unreadable signing-key JSON." };
  }
}

/**
 * Enrols (or rotates) a personal Ed25519 signing key for a registered person.
 * When sign-in is enabled on the business, only the business Owner may confirm
 * enrolment or rotation. Retires any existing active key for that person so
 * older signatures remain verifiable.
 *
 * @param input Enrolment parameters including person name, password, and owner confirmation.
 * @returns Newly enrolled key record or a plain-English refusal.
 *
 * SIDE EFFECT: Writes SQLite, reads APPROVAL_SIGNING_SECRET, and unlocks key in process memory.
 */
export function enrollPersonSigningKey(input: {
  readonly enterpriseId: string;
  readonly personName: string;
  readonly password: string;
  readonly confirmedBy: string;
  readonly now?: number;
}): { readonly ok: true; readonly record: PersonSigningKeyRecord } | { readonly ok: false; readonly reason: string } {
  const enterpriseId = input.enterpriseId.trim();
  const personName = input.personName.trim();
  const confirmedBy = input.confirmedBy.trim();
  if (!enterpriseId || !personName || !confirmedBy) {
    return { ok: false, reason: "Business, person name, and owner confirmation are required." };
  }
  if (!input.password || input.password.length < 8) {
    return { ok: false, reason: "Password must be at least 8 characters to protect your personal signing key." };
  }
  if (signInOn(enterpriseId) && !isOwner(enterpriseId, confirmedBy)) {
    return {
      ok: false,
      reason: `Only the business owner can confirm personal signing-key enrolment (${confirmedBy} is not the owner).`,
    };
  }

  const now = input.now ?? Date.now();
  // Retire any currently active key for this person (preserving its public key for historical verification).
  for (const existing of listPersonSigningKeys(enterpriseId)) {
    if (
      existing.verified &&
      existing.record.personName.toLowerCase() === personName.toLowerCase() &&
      existing.record.status === "active"
    ) {
      const { registrySignature: _oldSig, ...unsigned } = existing.record;
      persistSignedRecord({
        ...unsigned,
        status: "retired",
        retiredAt: now,
      });
    }
  }

  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  const publicKeyPem = publicKey.export({ type: "spki", format: "pem" }).toString();
  const privateKeyPem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  const keyId = allocateUniqueKeyId();

  const record = persistSignedRecord({
    keyId,
    enterpriseId,
    personName,
    algorithm: "ed25519",
    publicKeyPem,
    encryptedPrivateKey: encryptPrivateKeyPem(privateKeyPem, input.password, {
      keyId,
      enterpriseId,
      personName,
    }),
    status: "active",
    enrolledBy: confirmedBy,
    enrolledAt: now,
  });

  // Unlock immediately for the current in-process session.
  unlockedKeys.set(unlockMapKey(enterpriseId, personName), {
    keyId: record.keyId,
    enterpriseId,
    personName,
    privateKey,
  });

  return { ok: true, record };
}

/** Rotates a person's Ed25519 key while keeping the retired key verifiable for past records. */
export function rotatePersonSigningKey(input: {
  readonly enterpriseId: string;
  readonly personName: string;
  readonly newPassword: string;
  readonly confirmedBy: string;
  readonly now?: number;
}): { readonly ok: true; readonly record: PersonSigningKeyRecord } | { readonly ok: false; readonly reason: string } {
  return enrollPersonSigningKey({
    enterpriseId: input.enterpriseId,
    personName: input.personName,
    password: input.newPassword,
    confirmedBy: input.confirmedBy,
    now: input.now,
  });
}

/** Marks a personal signing key revoked (owner-only when sign-in is on) and evicts it from memory. */
export function revokePersonSigningKey(input: {
  readonly enterpriseId: string;
  readonly keyId: string;
  readonly revokedBy: string;
  readonly reason: string;
  readonly now?: number;
}): { readonly ok: true; readonly record: PersonSigningKeyRecord } | { readonly ok: false; readonly reason: string } {
  const existing = getPersonSigningKey(input.keyId);
  if (!existing) {
    return { ok: false, reason: `Personal signing key not found: ${input.keyId}` };
  }
  if (!existing.verified) {
    return { ok: false, reason: existing.reason };
  }
  if (existing.record.enterpriseId !== input.enterpriseId) {
    return { ok: false, reason: "Signing key belongs to a different business." };
  }
  if (signInOn(input.enterpriseId) && !isOwner(input.enterpriseId, input.revokedBy)) {
    return { ok: false, reason: "Only the business owner may revoke a personal signing key." };
  }

  const { registrySignature: _sig, ...unsigned } = existing.record;
  const revoked = persistSignedRecord({
    ...unsigned,
    status: "revoked",
    revokedAt: input.now ?? Date.now(),
    revokedBy: input.revokedBy.trim(),
    revokeReason: input.reason.trim() || "Revoked by owner",
  });

  const mapKey = unlockMapKey(revoked.enterpriseId, revoked.personName);
  if (unlockedKeys.get(mapKey)?.keyId === revoked.keyId) {
    unlockedKeys.delete(mapKey);
  }
  return { ok: true, record: revoked };
}

/**
 * Unlocks a person's active Ed25519 private key in process memory using their password.
 *
 * @param input Enterprise ID, person name, and key password.
 * @returns Unlocked keyId or a plain-English failure reason.
 *
 * SIDE EFFECT: Reads SQLite and stores the decrypted KeyObject in process memory.
 */
export function unlockPersonSigningKey(input: {
  readonly enterpriseId: string;
  readonly personName: string;
  readonly password: string;
}): { readonly ok: true; readonly keyId: string } | { readonly ok: false; readonly reason: string } {
  const match = listPersonSigningKeys(input.enterpriseId).find(
    (item) =>
      item.verified &&
      item.record.personName.toLowerCase() === input.personName.trim().toLowerCase() &&
      item.record.status === "active"
  );
  if (!match || !match.verified) {
    return { ok: false, reason: "No active personal signing key is enrolled for this person." };
  }
  const pem = decryptPrivateKeyPem(match.record.encryptedPrivateKey, input.password, {
    keyId: match.record.keyId,
    enterpriseId: match.record.enterpriseId,
    personName: match.record.personName,
  });
  if (!pem) {
    return { ok: false, reason: "Incorrect password for personal signing key." };
  }
  const privateKey = crypto.createPrivateKey(pem);
  unlockedKeys.set(unlockMapKey(input.enterpriseId, match.record.personName), {
    keyId: match.record.keyId,
    enterpriseId: input.enterpriseId,
    personName: match.record.personName,
    privateKey,
  });
  return { ok: true, keyId: match.record.keyId };
}

/** Locks (evicts from memory) a person's unlocked Ed25519 key on sign-out. */
export function lockPersonSigningKey(enterpriseId: string, personName: string): void {
  unlockedKeys.delete(unlockMapKey(enterpriseId, personName));
}

/** Clears all unlocked Ed25519 keys from process memory. */
export function clearUnlockedPersonKeys(): void {
  unlockedKeys.clear();
}

/** Returns the unlocked active keyId for a person in this session, if any. */
export function getUnlockedPersonalKeyId(
  enterpriseId: string | undefined,
  personName: string
): string | undefined {
  if (!enterpriseId) return undefined;
  return unlockedKeys.get(unlockMapKey(enterpriseId, personName))?.keyId;
}

/**
 * Returns the earliest enrolment timestamp of an active personal signing key
 * for a person within a business (or undefined when none is active).
 * Used by approval gates to prevent signature-stripping downgrade attacks.
 *
 * SIDE EFFECT: Reads SQLite and APPROVAL_SIGNING_SECRET.
 */
export function getActivePersonalKeyEnrolledAt(
  enterpriseId: string | undefined,
  personName: string
): number | undefined {
  if (!enterpriseId?.trim() || !personName.trim()) return undefined;
  const target = personName.trim().toLowerCase();
  const keys = listPersonSigningKeys(enterpriseId);
  let hasActive = false;
  let earliest: number | undefined;
  for (const item of keys) {
    if (!item.verified) continue;
    if (item.record.personName.trim().toLowerCase() !== target) continue;
    if (item.record.status === "active") {
      hasActive = true;
    }
    if (earliest === undefined || item.record.enrolledAt < earliest) {
      earliest = item.record.enrolledAt;
    }
  }
  return hasActive ? earliest : undefined;
}

/**
 * Signs a canonical payload with the person's unlocked active Ed25519 key, if unlocked.
 *
 * @param enterpriseId Business ID.
 * @param personName Signer name.
 * @param payload Canonical UTF-8 payload to sign.
 * @returns Key ID and hex Ed25519 signature, or undefined if not unlocked.
 *
 * SIDE EFFECT: Reads SQLite to re-verify live key status before signing.
 */
export function signPayloadWithPersonalKey(
  enterpriseId: string | undefined,
  personName: string,
  payload: string
): { readonly keyId: string; readonly signature: string } | undefined {
  if (!enterpriseId) return undefined;
  const unlocked = unlockedKeys.get(unlockMapKey(enterpriseId, personName));
  if (!unlocked) return undefined;
  // Re-check live registry status so a revoked key can never sign even if previously unlocked.
  const current = getPersonSigningKey(unlocked.keyId);
  if (!current || !current.verified || current.record.status !== "active") {
    unlockedKeys.delete(unlockMapKey(enterpriseId, personName));
    return undefined;
  }
  const sig = crypto.sign(null, Buffer.from(payload, "utf8"), unlocked.privateKey);
  return { keyId: unlocked.keyId, signature: sig.toString("hex") };
}

/**
 * Verifies an Ed25519 personal signature against the tamper-checked key registry.
 * Active and retired keys verify historical records; revoked, cross-business,
 * or tampered keys fail closed.
 *
 * @param keyId Personal signing key ID.
 * @param payload Canonical payload that was signed.
 * @param signatureHex Hex-encoded Ed25519 signature.
 * @param expectedPersonName Optional signer name that must own the key.
 * @param expectedEnterpriseId Optional business ID that must own the key.
 * @returns Verification result with key status on success or refusal reason on failure.
 *
 * SIDE EFFECT: Reads SQLite and APPROVAL_SIGNING_SECRET.
 */
export function verifyPersonalKeySignature(
  keyId: string,
  payload: string,
  signatureHex: string,
  expectedPersonName?: string,
  expectedEnterpriseId?: string
): PersonalSignatureVerification {
  const entry = getPersonSigningKey(keyId);
  if (!entry) {
    return { ok: false, keyId, reason: `Personal signing key ${keyId} not found.` };
  }
  if (!entry.verified) {
    return { ok: false, keyId, reason: entry.reason };
  }
  const { record } = entry;
  if (
    expectedEnterpriseId &&
    record.enterpriseId !== expectedEnterpriseId
  ) {
    return {
      ok: false,
      keyId,
      keyStatus: record.status,
      reason: `Personal key ${keyId} belongs to a different business.`,
    };
  }
  if (
    expectedPersonName &&
    record.personName.toLowerCase() !== expectedPersonName.trim().toLowerCase()
  ) {
    return {
      ok: false,
      keyId,
      keyStatus: record.status,
      reason: `Personal key ${keyId} belongs to ${record.personName}, not ${expectedPersonName}.`,
    };
  }
  if (record.status === "revoked") {
    return {
      ok: false,
      keyId,
      keyStatus: "revoked",
      reason: `Personal key ${keyId} was revoked${record.revokeReason ? ` (${record.revokeReason})` : ""}.`,
    };
  }
  try {
    const publicKey = crypto.createPublicKey(record.publicKeyPem);
    const valid = crypto.verify(
      null,
      Buffer.from(payload, "utf8"),
      publicKey,
      Buffer.from(signatureHex, "hex")
    );
    if (!valid) {
      return {
        ok: false,
        keyId,
        keyStatus: record.status,
        reason: `Personal Ed25519 signature verification failed for ${keyId}.`,
      };
    }
    return {
      ok: true,
      keyId,
      personName: record.personName,
      keyStatus: record.status,
      enrolledAt: record.enrolledAt,
      ...(record.retiredAt !== undefined ? { retiredAt: record.retiredAt } : {}),
    };
  } catch {
    return {
      ok: false,
      keyId,
      keyStatus: record.status,
      reason: `Could not verify personal key ${keyId}.`,
    };
  }
}

function shortDate(timestamp: number): string {
  return new Date(timestamp).toISOString().slice(0, 10);
}

/** Plain-English personal key summary for `/me` (per UX Spec Recommendation 1). */
export function formatPersonalKeySummaryForAccount(
  enterpriseId: string,
  personName: string
): string {
  const keys = listPersonSigningKeys(enterpriseId);
  const tampered = keys.find((k) => !k.verified);
  if (tampered && !tampered.verified) {
    return `[ALERT] Personal signing key registry failed tamper check (${tampered.keyId}).`;
  }
  const mine = keys
    .filter(
      (k): k is { readonly verified: true; readonly record: PersonSigningKeyRecord } =>
        k.verified && k.record.personName.toLowerCase() === personName.trim().toLowerCase()
    )
    .map((k) => k.record);

  const active = mine.find((k) => k.status === "active");
  if (active) {
    return `Active (${active.keyId}, enrolled ${shortDate(active.enrolledAt)}) — your approvals are signed with your own key.`;
  }
  const revoked = mine.filter((k) => k.status === "revoked").at(-1);
  if (revoked) {
    return `[ALERT] Personal key ${revoked.keyId} was revoked on ${shortDate(revoked.revokedAt ?? revoked.enrolledAt)}.`;
  }
  return "Not set up — approvals use the shared computer key (tamper-checked, not personal-key signed).";
}

/** Clears both persisted and unlocked personal signing keys (tests and /reset). */
export function clearPersonSigningKeys(): void {
  unlockedKeys.clear();
  clearPersistedPersonSigningKeys();
}

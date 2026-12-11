/**
 * SQLite-persisted registry of HMAC-signed, version-immutable Procedures
 * (`proc-<id>@<version>`).
 *
 * Immutable by version: a given `proc-<id>@<version>` can be registered once
 * and never overwritten — a changed procedure must be published as a new
 * version so a Task reference always resolves to the exact instructions it was
 * authored against. Reading directly from SQLite ensures any storage tampering
 * is caught immediately by fail-closed HMAC verification.
 */

import crypto from "node:crypto";

import { getWorker } from "../control/workers";
import { maySignOff } from "../identity/companySignIn";
import { appendRuntimeEventToStore } from "../runtime/runtimeEventStore";
import { getLocalApprovalSigningSecret } from "../runtime/runtimeSecrets";
import {
  clearPersistedProcedures,
  hasProcedureRecord,
  listProcedureEntries,
  loadProcedureEntry,
  loadProcedureRecord,
  saveProcedureRecord,
  type PersistedProcedureEntry,
} from "../storage/procedureRepository";
import {
  formatProcedureReference,
  validateProcedureDocument,
  type ProcedureDocument,
  type ProcedureReference,
} from "./procedure";
import {
  createSignedProcedure,
  verifyProcedureSignature,
  type SignedProcedure,
} from "./procedureSigning";

export type PublishProcedureInput = {
  readonly document: ProcedureDocument;
  readonly enterpriseId: string;
  readonly publishedBy: string;
  readonly now?: number;
  readonly secret?: string;
};

export type PublishProcedureResult =
  | { readonly ok: true; readonly reference: string; readonly signed: SignedProcedure }
  | { readonly ok: false; readonly reason: string };

export type ProcedureStatusEntry = {
  readonly reference: string;
  readonly signed?: SignedProcedure;
  readonly verified: boolean;
  readonly corrupted?: boolean;
};

/**
 * Registers, signs, and persists a new Procedure version in SQLite.
 * Low-level registration API (also used by existing unit tests with explicit secrets).
 * For human-governed publishing, use `publishProcedure`.
 *
 * Params:
 * - document: Procedure document to validate and sign.
 * - secret: HMAC signing secret.
 *
 * Returns:
 * - Signed Procedure envelope.
 *
 * SIDE EFFECT: Writes one immutable row to the `procedures` SQLite table.
 */
export function registerProcedure(
  document: ProcedureDocument,
  secret: string
): SignedProcedure {
  const validationError = validateProcedureDocument(document);
  if (validationError) {
    throw new Error(validationError);
  }

  const key = formatProcedureReference({
    procedureId: document.procedureId,
    version: document.version,
  });

  if (hasProcedureRecord(key)) {
    throw new Error(
      `Procedure ${key} already exists. Publish a new version instead of overwriting an existing one.`
    );
  }

  const signed = createSignedProcedure(document, secret);
  saveProcedureRecord(key, signed);
  return signed;
}

/**
 * Human-governed publishing of a new immutable Procedure version.
 * Enforces that the publisher is a registered Human Worker who `maySignOff`
 * before mutating SQLite (fail-closed for AI Workers and `task`-only humans).
 *
 * Params:
 * - input: Procedure document, Enterprise ID, publisher name, optional timestamp and secret.
 *
 * Returns:
 * - `{ ok: true, reference, signed }` or `{ ok: false, reason }`.
 *
 * SIDE EFFECT: Writes an immutable signed Procedure row and appends a runtime event.
 */
export function publishProcedure(
  input: PublishProcedureInput
): PublishProcedureResult {
  const actor = input.publishedBy.trim();
  if (!actor) {
    return {
      ok: false,
      reason: 'Say who is publishing this Procedure with --as "<your name>". Nothing was published.',
    };
  }

  const worker = getWorker(actor);
  if (!worker || worker.kind !== "human") {
    return {
      ok: false,
      reason: `Only a registered Human Worker may publish a Procedure. "${actor}" is not a registered person. Nothing was published.`,
    };
  }

  if (!maySignOff(input.enterpriseId, actor)) {
    return {
      ok: false,
      reason: `Only someone who can sign off work at this business may publish a Procedure. ${actor} cannot. Nothing was published.`,
    };
  }

  const now = input.now ?? Date.now();
  const stampedDocument: ProcedureDocument = {
    ...input.document,
    publishedBy: actor,
    publishedAt: now,
  };

  const validationError = validateProcedureDocument(stampedDocument);
  if (validationError) {
    return { ok: false, reason: validationError };
  }

  const reference = formatProcedureReference({
    procedureId: stampedDocument.procedureId,
    version: stampedDocument.version,
  });
  if (hasProcedureRecord(reference)) {
    return {
      ok: false,
      reason: `Procedure ${reference} already exists. Publish a new version instead of overwriting an existing one.`,
    };
  }

  const secret = input.secret ?? getLocalApprovalSigningSecret();
  const signed = createSignedProcedure(stampedDocument, secret);
  saveProcedureRecord(reference, signed);

  appendRuntimeEventToStore({
    id: crypto.randomUUID(),
    type: "runtime.procedure.published",
    level: "info",
    message: `${actor} published signed ${stampedDocument.mode} Procedure ${reference}.`,
    timestamp: now,
    payload: {
      reference,
      mode: stampedDocument.mode,
      requiredCapabilities: stampedDocument.requiredCapabilities,
      publishedBy: actor,
    },
  });

  return { ok: true, reference, signed };
}

/**
 * Gets a persisted signed Procedure by exact-version reference.
 *
 * Params:
 * - reference: Parsed `{ procedureId, version }` reference.
 *
 * Returns:
 * - Persisted SignedProcedure or undefined.
 *
 * SIDE EFFECT: Reads the `procedures` SQLite table.
 */
export function getProcedure(
  reference: ProcedureReference
): SignedProcedure | undefined {
  return loadProcedureRecord<SignedProcedure>(formatProcedureReference(reference));
}

/**
 * Lists all parseable persisted Procedures ordered by exact-version reference.
 *
 * Returns:
 * - Array of persisted SignedProcedure records.
 *
 * SIDE EFFECT: Reads the `procedures` SQLite table.
 */
export function listProcedures(): SignedProcedure[] {
  return listProcedureEntries<SignedProcedure>()
    .filter((entry): entry is PersistedProcedureEntry<SignedProcedure> & { record: SignedProcedure } =>
      Boolean(entry.record)
    )
    .map((entry) => entry.record);
}

function verifyPersistedEntry(
  entry: PersistedProcedureEntry<SignedProcedure>,
  secret: string
): ProcedureStatusEntry {
  if (entry.parseError || !entry.record) {
    return {
      reference: entry.procedureRef,
      verified: false,
      corrupted: true,
    };
  }
  let verified = false;
  try {
    const expectedRef = formatProcedureReference({
      procedureId: entry.record.document.procedureId,
      version: entry.record.document.version,
    });
    verified =
      expectedRef === entry.procedureRef &&
      verifyProcedureSignature(entry.record, secret) &&
      validateProcedureDocument(entry.record.document) === undefined;
  } catch {
    verified = false;
  }
  return {
    reference: entry.procedureRef,
    signed: entry.record,
    verified,
  };
}

/**
 * Loads and HMAC-verifies one persisted Procedure by exact-version reference
 * without scanning the entire `procedures` table.
 *
 * Params:
 * - reference: Parsed `{ procedureId, version }` reference.
 * - secret: Optional HMAC signing secret (defaults to local approval signing secret).
 *
 * Returns:
 * - Status entry (`verified: false` on tamper or corrupted JSON), or undefined when absent.
 *
 * SIDE EFFECT: Reads one row from SQLite and the local signing secret.
 */
export function getProcedureStatus(
  reference: ProcedureReference,
  secret: string = getLocalApprovalSigningSecret()
): ProcedureStatusEntry | undefined {
  const entry = loadProcedureEntry<SignedProcedure>(formatProcedureReference(reference));
  if (!entry) return undefined;
  return verifyPersistedEntry(entry, secret);
}

/**
 * Lists all persisted Procedures together with their fail-closed HMAC
 * verification status (catching both signature tampering and corrupted JSON).
 *
 * Params:
 * - secret: Optional HMAC signing secret (defaults to local approval signing secret).
 *
 * Returns:
 * - Ordered array of `{ reference, signed?, verified, corrupted? }` entries.
 *
 * SIDE EFFECT: Reads SQLite and the local signing secret.
 */
export function listProcedureStatuses(
  secret: string = getLocalApprovalSigningSecret()
): readonly ProcedureStatusEntry[] {
  return listProcedureEntries<SignedProcedure>().map((entry) =>
    verifyPersistedEntry(entry, secret)
  );
}

/**
 * Clears all persisted Procedures (used by `/reset` and tests).
 *
 * SIDE EFFECT: Truncates the `procedures` SQLite table.
 */
export function clearProcedures(): void {
  clearPersistedProcedures();
}

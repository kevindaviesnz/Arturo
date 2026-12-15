import crypto from "node:crypto";

export type RuntimeEventLevel =
  | "info"
  | "success"
  | "warn"
  | "error";

export type RuntimeEventRecord = {
  sequence: number;
  id: string;
  type: string;
  level: RuntimeEventLevel;
  message: string;
  timestamp: number;
  payload?: unknown;
  /** Hash of the preceding chained event (or `"genesis"` for the first chained event). */
  prevHash?: string;
  /** Canonical SHA-256 hash of this event record including `prevHash`. */
  eventHash?: string;
  /** Domain-separated HMAC-SHA256 over `eventHash`. */
  signature?: string;
};

export type RuntimeEventLogIntegrityResult =
  | {
      readonly ok: true;
      readonly chainedCount: number;
      readonly legacyCount: number;
    }
  | {
      readonly ok: false;
      readonly brokenAtSequence: number;
      readonly reason: string;
      readonly chainedCount: number;
      readonly legacyCount: number;
    };

export type RuntimeEventLog = {
  nextSequence: number;
  events: RuntimeEventRecord[];
};

export type RuntimeEventInput = {
  id: string;
  type: string;
  level: RuntimeEventLevel;
  message: string;
  timestamp: number;
  payload?: unknown;
};

/**
 * Creates an empty runtime event log.
 *
 * @returns Empty runtime event log.
 *
 * PURE: No side effects.
 */
export function createRuntimeEventLog():
  RuntimeEventLog {
  return {
    nextSequence: 1,
    events: [],
  };
}

/**
 * Creates a runtime event record from input and sequence.
 *
 * @param sequence Event sequence number.
 * @param input Event input data.
 * @returns Runtime event record.
 *
 * PURE: No side effects.
 */
export function createRuntimeEventRecord(
  sequence: number,
  input: RuntimeEventInput
): RuntimeEventRecord {
  return {
    sequence,
    id: input.id,
    type: input.type,
    level: input.level,
    message: input.message,
    timestamp: input.timestamp,
    payload: input.payload,
  };
}

function canonicalizeJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeJsonValue(item));
  }
  if (value !== null && typeof value === "object") {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      sorted[key] = canonicalizeJsonValue((value as Record<string, unknown>)[key]);
    }
    return sorted;
  }
  return value;
}

/**
 * Computes the domain-separated SHA-256 content hash for one runtime event
 * linked to `prevHash`, recursively canonicalizing nested payload keys.
 *
 * @param record Core event fields to hash.
 * @param prevHash Preceding chained event hash (or `"genesis"`).
 * @returns Hex-encoded SHA-256 digest.
 *
 * PURE: No side effects.
 */
export function computeRuntimeEventHash(
  record: Pick<
    RuntimeEventRecord,
    "sequence" | "id" | "type" | "level" | "message" | "timestamp" | "payload"
  >,
  prevHash: string
): string {
  const canonical = JSON.stringify({
    purpose: "runtime-event",
    version: 1,
    sequence: record.sequence,
    id: record.id,
    type: record.type,
    level: record.level,
    message: record.message,
    timestamp: record.timestamp,
    payload:
      record.payload === undefined ? null : canonicalizeJsonValue(record.payload),
    prevHash,
  });
  return crypto.createHash("sha256").update(canonical, "utf8").digest("hex");
}

/**
 * Computes the domain-separated HMAC-SHA256 (`runtime-event:v1:<eventHash>`)
 * over a runtime event's content hash.
 *
 * @param eventHash Hex SHA-256 hash produced by `computeRuntimeEventHash`.
 * @param secret Local approval/runtime signing secret.
 * @returns Hex-encoded HMAC-SHA256 signature.
 *
 * PURE: No side effects.
 */
export function signRuntimeEventHash(eventHash: string, secret: string): string {
  return crypto
    .createHmac("sha256", secret)
    .update(`runtime-event:v1:${eventHash}`, "utf8")
    .digest("hex");
}

/**
 * Verifies the hash chain and HMAC signatures across a runtime event log.
 * Leading pre-chain legacy records (without `eventHash`/`signature`) are
 * tolerated; once chaining begins, every subsequent event must link cleanly
 * and carry a valid HMAC signature.
 *
 * PURE: No side effects.
 */
export function verifyRuntimeEventLogIntegrity(
  log: RuntimeEventLog,
  secret: string
): RuntimeEventLogIntegrityResult {
  let seenChained = false;
  let expectedPrevHash = "genesis";
  let previousSequence = 0;
  let chainedCount = 0;
  let legacyCount = 0;

  for (const event of log.events) {
    if (
      !Number.isInteger(event.sequence) ||
      event.sequence <= previousSequence
    ) {
      return {
        ok: false,
        brokenAtSequence: event.sequence,
        reason: `Event #${event.sequence} has a non-monotonic sequence number after #${previousSequence}.`,
        chainedCount,
        legacyCount,
      };
    }
    previousSequence = event.sequence;

    const hasChainFields =
      event.eventHash !== undefined ||
      event.prevHash !== undefined ||
      event.signature !== undefined;

    if (!hasChainFields) {
      if (seenChained) {
        return {
          ok: false,
          brokenAtSequence: event.sequence,
          reason: `Event #${event.sequence} is missing hash-chain fields after chained events began.`,
          chainedCount,
          legacyCount,
        };
      }
      legacyCount += 1;
      continue;
    }

    seenChained = true;
    if (event.prevHash !== expectedPrevHash) {
      return {
        ok: false,
        brokenAtSequence: event.sequence,
        reason: `Event #${event.sequence} prevHash link is broken (possible deletion or reordering).`,
        chainedCount,
        legacyCount,
      };
    }

    const expectedHash = computeRuntimeEventHash(event, expectedPrevHash);
    if (event.eventHash !== expectedHash) {
      return {
        ok: false,
        brokenAtSequence: event.sequence,
        reason: `Event #${event.sequence} content hash does not match recorded eventHash.`,
        chainedCount,
        legacyCount,
      };
    }

    const expectedSig = Buffer.from(signRuntimeEventHash(expectedHash, secret), "utf8");
    const actualSig = Buffer.from(String(event.signature ?? ""), "utf8");
    if (
      expectedSig.length !== actualSig.length ||
      !crypto.timingSafeEqual(expectedSig, actualSig)
    ) {
      return {
        ok: false,
        brokenAtSequence: event.sequence,
        reason: `Event #${event.sequence} HMAC signature failed verification.`,
        chainedCount,
        legacyCount,
      };
    }

    expectedPrevHash = expectedHash;
    chainedCount += 1;
  }

  return { ok: true, chainedCount, legacyCount };
}

/**
 * Appends an event to a runtime event log. When `signingSecret` is provided,
 * links the event into the hash chain and attaches an HMAC-SHA256 signature.
 *
 * PURE: No side effects.
 */
export function appendRuntimeEvent(
  log: RuntimeEventLog,
  input: RuntimeEventInput,
  signingSecret?: string
): RuntimeEventLog {
  const baseEvent =
    createRuntimeEventRecord(
      log.nextSequence,
      input
    );

  let event: RuntimeEventRecord = baseEvent;
  if (signingSecret) {
    const previous = log.events[log.events.length - 1];
    const prevHash = previous?.eventHash ?? "genesis";
    const eventHash = computeRuntimeEventHash(baseEvent, prevHash);
    const signature = signRuntimeEventHash(eventHash, signingSecret);
    event = {
      ...baseEvent,
      prevHash,
      eventHash,
      signature,
    };
  }

  return {
    nextSequence:
      log.nextSequence + 1,
    events: [
      ...log.events,
      event,
    ],
  };
}

/**
 * Lists runtime events in sequence order.
 *
 * @param log Runtime event log.
 * @returns Runtime event records.
 *
 * PURE: No side effects.
 */
export function listRuntimeEvents(
  log: RuntimeEventLog
): RuntimeEventRecord[] {
  return [
    ...log.events,
  ];
}

/**
 * Gets the latest event from a runtime event log.
 *
 * @param log Runtime event log.
 * @returns Latest event or undefined.
 *
 * PURE: No side effects.
 */
export function getLatestRuntimeEvent(
  log: RuntimeEventLog
): RuntimeEventRecord | undefined {
  return log.events[
    log.events.length - 1
  ];
}

/**
 * Serializes runtime event log.
 *
 * @param log Runtime event log.
 * @returns Serialized JSON string.
 *
 * PURE: No side effects.
 */
export function serializeRuntimeEventLog(
  log: RuntimeEventLog
): string {
  return JSON.stringify(
    log,
    null,
    2
  );
}

/**
 * Parses serialized runtime event log.
 *
 * @param value Serialized runtime event log JSON.
 * @returns Parsed runtime event log.
 *
 * PURE: No side effects.
 */
export function parseRuntimeEventLog(
  value: string
): RuntimeEventLog {
  return JSON.parse(
    value
  );
}
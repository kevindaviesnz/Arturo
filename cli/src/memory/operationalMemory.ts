import crypto from "node:crypto";

export type OperationalMemoryEntry = {
  readonly id: string;
  readonly scopeId: string;
  readonly content: string;
  readonly source: string | undefined;
  readonly clientId?: string;
  readonly workId?: string;
  readonly integritySignature?: string;
  readonly createdAt: number;
  readonly updatedAt: number;
};

export type OperationalMemoryScopeContext = {
  readonly clientId?: string;
  readonly workId?: string;
};

/**
 * Computes the domain-separated HMAC-SHA256 over an Operational Memory entry.
 * PURE: No side effects.
 */
export function signOperationalMemoryEntry(
  entry: Omit<OperationalMemoryEntry, "integritySignature">,
  secret: string
): string {
  const canonical = JSON.stringify({
    purpose: "operational-memory",
    version: 1,
    id: entry.id,
    scopeId: entry.scopeId,
    content: entry.content,
    source: entry.source ?? null,
    clientId: entry.clientId ?? null,
    workId: entry.workId ?? null,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
  });
  return crypto.createHmac("sha256", secret).update(canonical, "utf8").digest("hex");
}

/**
 * Verifies an Operational Memory entry's integrity signature when present.
 * Legacy unsigned entries without `integritySignature` return `"legacy"`;
 * signed entries return `"verified"` or `"tampered"`.
 *
 * PURE: No side effects.
 */
export function verifyOperationalMemoryIntegrity(
  entry: OperationalMemoryEntry,
  secret: string
): "verified" | "legacy" | "tampered" {
  if (entry.integritySignature === undefined) {
    return "legacy";
  }
  const { integritySignature, ...unsigned } = entry;
  const expected = Buffer.from(signOperationalMemoryEntry(unsigned, secret), "utf8");
  const actual = Buffer.from(String(integritySignature), "utf8");
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    return "tampered";
  }
  return "verified";
}

/**
 * Enforces strict client and work isolation so memory tagged to Client A or
 * Work A never crosses into prompts for Client B, Work B, or unscoped work.
 * When both `workId` and `clientId` are set on an entry, BOTH must match.
 *
 * PURE: No side effects.
 */
export function isOperationalMemoryScopedForContext(
  entry: OperationalMemoryEntry,
  context: OperationalMemoryScopeContext
): boolean {
  if (entry.workId !== undefined && context.workId !== entry.workId) {
    return false;
  }
  if (entry.clientId !== undefined && context.clientId !== entry.clientId) {
    return false;
  }
  return true;
}

/**
 * Purpose: Creates an Operational Memory entry.
 *
 * Params:
 * - input: Memory entry creation input.
 *
 * Returns:
 * - Operational Memory entry.
 *
 * PURE: No side effects.
 */
export function createOperationalMemoryEntry(
  input: {
    readonly id: string;
    readonly scopeId: string;
    readonly content: string;
    readonly source?: string;
    readonly clientId?: string;
    readonly workId?: string;
    readonly integritySignature?: string;
    readonly now?: number;
  }
): OperationalMemoryEntry {
  const now =
    input.now ?? Date.now();

  return {
    id:
      input.id,
    scopeId:
      input.scopeId,
    content:
      input.content,
    source:
      input.source,
    ...(input.clientId !== undefined ? { clientId: input.clientId } : {}),
    ...(input.workId !== undefined ? { workId: input.workId } : {}),
    ...(input.integritySignature !== undefined
      ? { integritySignature: input.integritySignature }
      : {}),
    createdAt:
      now,
    updatedAt:
      now,
  };
}
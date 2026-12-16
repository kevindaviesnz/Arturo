/**
 * Canonical SHA-256 tool pinning and anti-rug-pull drift detection for
 * governed Model Context Protocol (MCP) tools.
 *
 * Security invariants:
 * - Tool descriptors are canonicalized recursively (sorted object keys) before
 *   SHA-256 hashing so harmless key reordering never causes false positives,
 *   while any change to `name`, `title`, `description`, `inputSchema`, or
 *   `annotations` immediately changes the hash.
 * - In v0.8.0 (read-only client phase), any tool declaring
 *   `annotations.readOnlyHint === false` or `annotations.destructiveHint === true`
 *   is refused during pinning and invocation.
 */

import crypto from "node:crypto";

export type McpToolAnnotations = {
  readonly readOnlyHint?: boolean;
  readonly destructiveHint?: boolean;
  readonly idempotentHint?: boolean;
  readonly openWorldHint?: boolean;
};

export type McpToolDescriptor = {
  readonly name: string;
  readonly title?: string;
  readonly description?: string;
  readonly inputSchema?: Readonly<Record<string, unknown>>;
  readonly annotations?: McpToolAnnotations;
};

export type McpToolAccessMode = "read-only" | "write";

export type PinnedMcpTool = {
  readonly name: string;
  readonly title?: string;
  readonly descriptionSummary: string;
  readonly sha256: string;
  /** Defaults to `"read-only"` when omitted (v0.8.x backwards compatibility). */
  readonly accessMode?: McpToolAccessMode;
  readonly destructive?: boolean;
  readonly pinnedAt: number;
  readonly pinnedBy: string;
};

/** Returns the effective access mode for a pinned tool (defaults to read-only). PURE. */
export function effectivePinnedAccessMode(pinned: PinnedMcpTool): McpToolAccessMode {
  return pinned.accessMode === "write" ? "write" : "read-only";
}

/**
 * Recursively sorts plain-object keys for deterministic canonical hashing.
 *
 * PURE: No side effects.
 */
export function canonicalizeJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalizeJsonValue);
  }
  if (value && typeof value === "object") {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const child = (value as Record<string, unknown>)[key];
      if (child !== undefined) {
        sorted[key] = canonicalizeJsonValue(child);
      }
    }
    return sorted;
  }
  return value;
}

/**
 * Computes the canonical SHA-256 hex digest of an MCP tool descriptor.
 *
 * @param tool Remote MCP tool descriptor from `tools/list`.
 * @returns Lowercase 64-char SHA-256 hex digest.
 *
 * PURE: No side effects.
 */
export function computeMcpToolPinHash(tool: McpToolDescriptor): string {
  const canonical = canonicalizeJsonValue({
    purpose: "mcp-tool-pin",
    version: 1,
    name: tool.name,
    title: tool.title ?? null,
    description: tool.description ?? null,
    inputSchema: tool.inputSchema ?? null,
    annotations: tool.annotations ?? null,
  });
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(canonical), "utf8")
    .digest("hex");
}

/**
 * Returns a short, screen-reader-friendly 8-character fingerprint for UI output.
 *
 * PURE: No side effects.
 */
export function shortPinFingerprint(sha256: string): string {
  return sha256.slice(0, 8);
}

/**
 * Truncates a remote tool description to one scannable plain-text line (~120 chars),
 * stripping newlines and control characters so terminal UI stays clean and safe.
 *
 * PURE: No side effects.
 */
export function summarizeMcpToolDescription(description?: string): string {
  const cleaned = (description ?? "")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "(no description)";
  if (cleaned.length <= 120) return cleaned;
  return `${cleaned.slice(0, 117)}...`;
}

/**
 * Enforces Arturo v0.8.0 fail-closed read-only policy on MCP tools before
 * pinning or calling. Under the MCP specification `readOnlyHint` defaults to
 * `false` when omitted, so tools MUST explicitly declare `readOnlyHint: true`
 * and must not declare `destructiveHint: true`.
 *
 * PURE: No side effects.
 */
export function isToolAllowedForReadOnlyPinning(
  tool: McpToolDescriptor
): { readonly ok: true } | { readonly ok: false; readonly reason: string } {
  const name = typeof tool.name === "string" ? tool.name.trim() : "";
  if (!name || !/^[A-Za-z0-9._:-]{1,128}$/.test(name)) {
    return {
      ok: false,
      reason: "Tool name is missing or contains unsupported characters.",
    };
  }
  if (tool.annotations?.destructiveHint === true) {
    return {
      ok: false,
      reason: `Tool "${name}" is marked destructive. Arturo v0.8.0 allows read-only MCP tools only.`,
    };
  }
  if (tool.annotations?.readOnlyHint !== true) {
    return {
      ok: false,
      reason: `Tool "${name}" does not explicitly declare readOnlyHint: true. Arturo v0.8.0 allows read-only MCP tools only.`,
    };
  }
  return { ok: true };
}

/**
 * Enforces Arturo v0.9.0 explicit single-tool write pinning rules.
 * Requires a valid tool name; refuses `destructiveHint: true` unless
 * `allowDestructive` is explicitly true.
 *
 * PURE: No side effects.
 */
export function isToolAllowedForWritePinning(
  tool: McpToolDescriptor,
  options: { readonly allowDestructive?: boolean } = {}
): { readonly ok: true; readonly destructive: boolean } | { readonly ok: false; readonly reason: string } {
  const name = typeof tool.name === "string" ? tool.name.trim() : "";
  if (!name || !/^[A-Za-z0-9._:-]{1,128}$/.test(name)) {
    return {
      ok: false,
      reason: "Tool name is missing or contains unsupported characters.",
    };
  }
  const destructive = tool.annotations?.destructiveHint === true;
  if (destructive && !options.allowDestructive) {
    return {
      ok: false,
      reason: [
        `Tool "${name}" is marked destructive. Nothing was locked.`,
        `If you truly intend to allow it behind human /approve gates, re-run with --allow-write --allow-destructive.`,
      ].join("\n"),
    };
  }
  return { ok: true, destructive };
}

/**
 * Creates a PinnedMcpTool entry from a validated MCP tool descriptor.
 * Preserves minimal v0.8.x shape for read-only tools and records explicit
 * `accessMode: "write"` (plus `destructive` when applicable) for write tools.
 *
 * PURE: No side effects.
 */
export function createPinnedMcpTool(input: {
  readonly tool: McpToolDescriptor;
  readonly pinnedBy: string;
  readonly accessMode?: McpToolAccessMode;
  readonly destructive?: boolean;
  readonly pinnedAt?: number;
}): PinnedMcpTool {
  return {
    name: input.tool.name.trim(),
    ...(input.tool.title?.trim() ? { title: input.tool.title.trim() } : {}),
    descriptionSummary: summarizeMcpToolDescription(input.tool.description),
    sha256: computeMcpToolPinHash(input.tool),
    ...(input.accessMode === "write" ? { accessMode: "write" as const } : {}),
    ...(input.destructive === true ? { destructive: true } : {}),
    pinnedAt: input.pinnedAt ?? Date.now(),
    pinnedBy: input.pinnedBy.trim(),
  };
}

/**
 * Verifies a live remote tool descriptor against its owner-pinned SHA-256 digest
 * and pinned access mode (`read-only` vs. `write` / `destructive`).
 * Fails closed with a plain-English `[ALERT]` drift message matching 02-UX-SPEC.md.
 *
 * PURE: No side effects.
 */
export function verifyPinnedMcpTool(input: {
  readonly serverName: string;
  readonly pinned: PinnedMcpTool;
  readonly remoteTool: McpToolDescriptor;
}):
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly expectedHash: string;
      readonly actualHash: string;
      readonly reason: string;
    } {
  const mode = effectivePinnedAccessMode(input.pinned);
  if (mode === "read-only") {
    const readOnlyCheck = isToolAllowedForReadOnlyPinning(input.remoteTool);
    if (!readOnlyCheck.ok) {
      return {
        ok: false,
        expectedHash: input.pinned.sha256,
        actualHash: computeMcpToolPinHash(input.remoteTool),
        reason: `[ALERT] Tool "${input.pinned.name}" on "${input.serverName}" is no longer read-only (${readOnlyCheck.reason}). Nothing was run.`,
      };
    }
  } else {
    const writeCheck = isToolAllowedForWritePinning(input.remoteTool, {
      allowDestructive: input.pinned.destructive === true,
    });
    if (!writeCheck.ok) {
      return {
        ok: false,
        expectedHash: input.pinned.sha256,
        actualHash: computeMcpToolPinHash(input.remoteTool),
        reason: `[ALERT] Write tool "${input.pinned.name}" on "${input.serverName}" changed safety level (${writeCheck.reason}). Nothing was run.`,
      };
    }
  }

  const actualHash = computeMcpToolPinHash(input.remoteTool);
  const expectedBuf = Buffer.from(input.pinned.sha256, "utf8");
  const actualBuf = Buffer.from(actualHash, "utf8");
  if (
    expectedBuf.length !== actualBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, actualBuf)
  ) {
    return {
      ok: false,
      expectedHash: input.pinned.sha256,
      actualHash,
      reason: [
        `[ALERT] Tool "${input.pinned.name}" on "${input.serverName}" changed since it was locked (expected ${shortPinFingerprint(input.pinned.sha256)}, saw ${shortPinFingerprint(actualHash)}). Nothing was run.`,
        `Check the change with /mcp inspect "${input.serverName}", or lock the new version as the owner with /mcp pin "${input.serverName}".`,
      ].join("\n"),
    };
  }
  return { ok: true };
}

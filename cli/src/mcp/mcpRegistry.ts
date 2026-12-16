/**
 * HMAC-signed per-business registry of enrolled remote HTTPS MCP servers and
 * their SHA-256 pinned read-only tools.
 *
 * Security invariants:
 * - Every server row is signed with domain-separated HMAC-SHA256
 *   (`purpose: "mcp-server", version: 1`) verified via `crypto.timingSafeEqual`.
 * - Any corrupted or tampered row fails closed (`state: "tampered"`), blocking
 *   all MCP tool calls for that server and emitting `[ALERT]` in `/mcp`,
 *   `/governance`, and `/overview`.
 * - Enrolment validates the server URL through Arturo's HTTPS-only +
 *   `ARTURO_HTTP_ALLOWED_HOSTS` boundary (`validateHttpCapabilityRequest`).
 * - Secrets are referenced only by `secretName` (loaded at call time from
 *   Arturo's encrypted `apiSecretStore`) — never stored in `mcp_servers`.
 * - When business sign-in is enabled, only the business Owner may add, pin, or
 *   remove MCP servers.
 */

import crypto from "node:crypto";

import { isOwner, signInOn } from "../identity/companySignIn";
import {
  createHttpPostRequest,
  validateHttpCapabilityRequest,
} from "../integrations/httpCapabilityAdapter";
import { getLocalApprovalSigningSecret } from "../runtime/runtimeSecrets";
import {
  clearPersistedMcpServers,
  deleteMcpServerRow,
  listAllMcpServerRows,
  listMcpServerRowsForEnterprise,
  loadMcpServerRow,
  saveMcpServerRow,
} from "../storage/mcpServerRepository";
import {
  canonicalizeJsonValue,
  createPinnedMcpTool,
  isToolAllowedForReadOnlyPinning,
  isToolAllowedForWritePinning,
  type McpToolDescriptor,
  type PinnedMcpTool,
} from "./mcpToolPinning";

const SERVER_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const SECRET_NAME_PATTERN = /^[A-Za-z0-9._-]{1,64}$/;

export type McpServerRecord = {
  readonly enterpriseId: string;
  readonly name: string;
  readonly url: string;
  readonly secretName?: string;
  readonly pinnedTools: readonly PinnedMcpTool[];
  readonly updatedBy: string;
  readonly updatedAt: number;
  readonly signature: string;
};

export type McpServerStanding =
  | { readonly state: "none" }
  | { readonly state: "verified"; readonly server: McpServerRecord }
  | {
      readonly state: "tampered";
      readonly enterpriseId: string;
      readonly serverName: string;
      readonly reason: string;
    };

function payloadOf(unsigned: Omit<McpServerRecord, "signature">): string {
  return JSON.stringify(
    canonicalizeJsonValue({
      purpose: "mcp-server",
      version: 1,
      enterpriseId: unsigned.enterpriseId,
      name: unsigned.name,
      url: unsigned.url,
      secretName: unsigned.secretName ?? null,
      pinnedTools: unsigned.pinnedTools,
      updatedBy: unsigned.updatedBy,
      updatedAt: unsigned.updatedAt,
    })
  );
}

function signServer(unsigned: Omit<McpServerRecord, "signature">): string {
  return crypto
    .createHmac("sha256", getLocalApprovalSigningSecret())
    .update(payloadOf(unsigned), "utf8")
    .digest("hex");
}

function isValidPinnedTool(raw: unknown): raw is PinnedMcpTool {
  if (!raw || typeof raw !== "object") return false;
  const candidate = raw as PinnedMcpTool;
  return (
    typeof candidate.name === "string" &&
    candidate.name.trim().length > 0 &&
    typeof candidate.descriptionSummary === "string" &&
    typeof candidate.sha256 === "string" &&
    /^[a-f0-9]{64}$/.test(candidate.sha256) &&
    typeof candidate.pinnedAt === "number" &&
    Number.isFinite(candidate.pinnedAt) &&
    typeof candidate.pinnedBy === "string" &&
    candidate.pinnedBy.trim().length > 0 &&
    (candidate.title === undefined || typeof candidate.title === "string") &&
    (candidate.accessMode === undefined ||
      candidate.accessMode === "read-only" ||
      candidate.accessMode === "write") &&
    (candidate.destructive === undefined || typeof candidate.destructive === "boolean")
  );
}

function verifyParsedServer(
  raw: unknown,
  expectedEnterpriseId: string,
  expectedServerName: string
): McpServerStanding {
  if (!raw || typeof raw !== "object") {
    return {
      state: "tampered",
      enterpriseId: expectedEnterpriseId,
      serverName: expectedServerName,
      reason: "MCP server record is not a valid JSON object.",
    };
  }
  const candidate = raw as McpServerRecord;
  if (
    candidate.enterpriseId !== expectedEnterpriseId ||
    candidate.name !== expectedServerName ||
    typeof candidate.url !== "string" ||
    !candidate.url.startsWith("https://") ||
    typeof candidate.updatedBy !== "string" ||
    typeof candidate.updatedAt !== "number" ||
    !Number.isFinite(candidate.updatedAt) ||
    typeof candidate.signature !== "string" ||
    (candidate.secretName !== undefined && typeof candidate.secretName !== "string") ||
    !Array.isArray(candidate.pinnedTools) ||
    !candidate.pinnedTools.every(isValidPinnedTool)
  ) {
    return {
      state: "tampered",
      enterpriseId: expectedEnterpriseId,
      serverName: expectedServerName,
      reason: "MCP server record failed schema validation.",
    };
  }

  const { signature, ...unsigned } = candidate;
  const expected = Buffer.from(signServer(unsigned), "utf8");
  const actual = Buffer.from(signature, "utf8");
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    return {
      state: "tampered",
      enterpriseId: expectedEnterpriseId,
      serverName: expectedServerName,
      reason: "MCP server record failed HMAC integrity verification.",
    };
  }

  return { state: "verified", server: candidate };
}

/**
 * Validates and normalizes an MCP server name.
 *
 * PURE: No side effects.
 */
export function normalizeMcpServerName(name: string): string {
  return name.trim().toLowerCase();
}

/**
 * Reads and verifies one enrolled MCP server record.
 *
 * SIDE EFFECT: Reads SQLite and APPROVAL_SIGNING_SECRET.
 */
export function getMcpServerStanding(
  enterpriseId: string,
  serverName: string
): McpServerStanding {
  const normalizedName = normalizeMcpServerName(serverName);
  const rawJson = loadMcpServerRow(enterpriseId, normalizedName);
  if (rawJson === undefined) return { state: "none" };
  try {
    return verifyParsedServer(JSON.parse(rawJson), enterpriseId, normalizedName);
  } catch {
    return {
      state: "tampered",
      enterpriseId,
      serverName: normalizedName,
      reason: "MCP server record contains corrupted JSON.",
    };
  }
}

function verifyPersistedServerRow(row: {
  readonly enterpriseId: string;
  readonly serverName: string;
  readonly recordJson: string;
}): Exclude<McpServerStanding, { readonly state: "none" }> {
  try {
    const verified = verifyParsedServer(
      JSON.parse(row.recordJson),
      row.enterpriseId,
      row.serverName
    );
    if (verified.state === "none") {
      return {
        state: "tampered",
        enterpriseId: row.enterpriseId,
        serverName: row.serverName,
        reason: "Unexpected empty MCP server standing.",
      };
    }
    return verified;
  } catch {
    return {
      state: "tampered",
      enterpriseId: row.enterpriseId,
      serverName: row.serverName,
      reason: "MCP server record contains corrupted JSON.",
    };
  }
}

/** Lists verified/tampered standings for all MCP servers enrolled for one business. SIDE EFFECT: Reads SQLite. */
export function listMcpServerStandings(
  enterpriseId: string
): readonly Exclude<McpServerStanding, { readonly state: "none" }>[] {
  return listMcpServerRowsForEnterprise(enterpriseId).map(verifyPersistedServerRow);
}

/** Lists verified/tampered standings across all Enterprises (for `/governance` and `/overview`). SIDE EFFECT: Reads SQLite. */
export function listAllMcpServerStandings(): readonly Exclude<
  McpServerStanding,
  { readonly state: "none" }
>[] {
  return listAllMcpServerRows().map(verifyPersistedServerRow);
}

/**
 * Enrols or updates a remote HTTPS MCP server for one business.
 * Enforces owner-only edits when sign-in is on, plus HTTPS + host-allowlist validation.
 *
 * SIDE EFFECT: Writes SQLite and reads sign-in state + `ARTURO_HTTP_ALLOWED_HOSTS` + signing secret.
 */
export function enrollMcpServer(input: {
  readonly enterpriseId: string;
  readonly name: string;
  readonly url: string;
  readonly secretName?: string;
  readonly updatedBy: string;
  readonly now?: number;
}):
  | { readonly ok: true; readonly server: McpServerRecord }
  | { readonly ok: false; readonly reason: string } {
  const enterpriseId = input.enterpriseId.trim();
  const name = normalizeMcpServerName(input.name);
  const rawUrl = input.url.trim();
  const updatedBy = input.updatedBy.trim();
  const secretName = input.secretName?.trim() || undefined;

  if (!enterpriseId || !updatedBy) {
    return { ok: false, reason: "Business and actor name are required to add an MCP server." };
  }
  if (signInOn(enterpriseId) && !isOwner(enterpriseId, updatedBy)) {
    return {
      ok: false,
      reason: "Only the business owner can add, lock, or remove external tool servers.",
    };
  }
  if (!SERVER_NAME_PATTERN.test(name)) {
    return {
      ok: false,
      reason:
        "Server name must start with a letter or number and use only letters, numbers, dots, underscores, or hyphens.",
    };
  }
  if (secretName && !SECRET_NAME_PATTERN.test(secretName)) {
    return {
      ok: false,
      reason: "Secret name may use only letters, numbers, dots, underscores, or hyphens.",
    };
  }

  let url: string;
  try {
    const parsedUrl = new URL(rawUrl);
    if (parsedUrl.protocol !== "https:") {
      return {
        ok: false,
        reason: "MCP server URL must start with https:// (plain HTTP is blocked).",
      };
    }
    url = parsedUrl.toString();
  } catch {
    return {
      ok: false,
      reason: "MCP server URL is not a valid https:// URL.",
    };
  }

  // Enforce HTTPS-only + ARTURO_HTTP_ALLOWED_HOSTS + no credentials in URL.
  const urlCheck = validateHttpCapabilityRequest(
    createHttpPostRequest(url, { jsonrpc: "2.0" }, 10_000)
  );
  if (urlCheck) {
    return {
      ok: false,
      reason: `MCP server URL refused (${urlCheck.error}). Add its hostname to ARTURO_HTTP_ALLOWED_HOSTS and use https://.`,
    };
  }

  // Preserve existing verified pins only if the URL did not change; a URL change
  // clears pinned tools so the owner must explicitly re-pin the new endpoint.
  const existing = getMcpServerStanding(enterpriseId, name);
  const keptPins: readonly PinnedMcpTool[] =
    existing.state === "verified" && existing.server.url === url
      ? existing.server.pinnedTools
      : [];

  const unsigned: Omit<McpServerRecord, "signature"> = {
    enterpriseId,
    name,
    url,
    ...(secretName ? { secretName } : {}),
    pinnedTools: keptPins,
    updatedBy,
    updatedAt: input.now ?? Date.now(),
  };
  const signed: McpServerRecord = {
    ...unsigned,
    signature: signServer(unsigned),
  };
  saveMcpServerRow(enterpriseId, name, JSON.stringify(signed));
  return { ok: true, server: signed };
}

/**
 * Locks (pins) one or more validated read-only MCP tools to an enrolled server
 * using canonical SHA-256 digests and re-signs the server record.
 *
 * SIDE EFFECT: Reads/writes SQLite and reads sign-in state + signing secret.
 */
export function pinMcpServerTools(input: {
  readonly enterpriseId: string;
  readonly serverName: string;
  readonly tools: readonly McpToolDescriptor[];
  readonly pinnedBy: string;
  readonly replaceExisting?: boolean;
  readonly allowWrite?: boolean;
  readonly allowDestructive?: boolean;
  readonly now?: number;
}):
  | {
      readonly ok: true;
      readonly server: McpServerRecord;
      readonly pinnedCount: number;
      readonly pinnedWriteCount: number;
      readonly skippedWriteTools: readonly { readonly name: string; readonly reason: string }[];
    }
  | { readonly ok: false; readonly reason: string } {
  const enterpriseId = input.enterpriseId.trim();
  const serverName = normalizeMcpServerName(input.serverName);
  const pinnedBy = input.pinnedBy.trim();

  if (!enterpriseId || !serverName || !pinnedBy) {
    return { ok: false, reason: "Business, server name, and owner name are required to lock tools." };
  }
  if (signInOn(enterpriseId) && !isOwner(enterpriseId, pinnedBy)) {
    return {
      ok: false,
      reason: "Only the business owner can add, lock, or remove external tool servers.",
    };
  }
  if (input.allowDestructive && !input.allowWrite) {
    return {
      ok: false,
      reason: "--allow-destructive also requires --allow-write and a single named --tool.",
    };
  }
  if (input.allowWrite && input.tools.length !== 1) {
    return {
      ok: false,
      reason:
        "Write tools must be locked one at a time. Name one specific tool with --tool \"<tool-name>\" --allow-write.",
    };
  }

  const standing = getMcpServerStanding(enterpriseId, serverName);
  if (standing.state === "none") {
    return { ok: false, reason: `External tool server "${serverName}" is not connected.` };
  }
  if (standing.state === "tampered") {
    return {
      ok: false,
      reason: `[ALERT] External tool server "${serverName}" failed tamper check (${standing.reason}). Remove and re-add it before locking tools.`,
    };
  }

  const now = input.now ?? Date.now();
  const skippedWriteTools: { readonly name: string; readonly reason: string }[] = [];
  const nextByName = new Map<string, PinnedMcpTool>();

  if (!input.replaceExisting) {
    for (const existing of standing.server.pinnedTools) {
      nextByName.set(existing.name, existing);
    }
  }

  let pinnedCount = 0;
  let pinnedWriteCount = 0;
  for (const tool of input.tools) {
    const readOnlyCheck = isToolAllowedForReadOnlyPinning(tool);
    if (readOnlyCheck.ok) {
      const pinned = createPinnedMcpTool({
        tool,
        pinnedBy,
        accessMode: "read-only",
        pinnedAt: now,
      });
      nextByName.set(pinned.name, pinned);
      pinnedCount += 1;
      continue;
    }

    if (input.allowWrite) {
      const writeCheck = isToolAllowedForWritePinning(tool, {
        allowDestructive: input.allowDestructive === true,
      });
      if (!writeCheck.ok) {
        return { ok: false, reason: writeCheck.reason };
      }
      const pinned = createPinnedMcpTool({
        tool,
        pinnedBy,
        accessMode: "write",
        destructive: writeCheck.destructive,
        pinnedAt: now,
      });
      nextByName.set(pinned.name, pinned);
      pinnedCount += 1;
      pinnedWriteCount += 1;
      continue;
    }

    skippedWriteTools.push({
      name: typeof tool.name === "string" && tool.name.trim() ? tool.name.trim() : "(unnamed)",
      reason: readOnlyCheck.reason,
    });
  }

  if (pinnedCount === 0 && input.tools.length > 0 && skippedWriteTools.length > 0) {
    return {
      ok: false,
      reason: skippedWriteTools[0]!.reason,
    };
  }

  const sortedPins = [...nextByName.values()].sort((a, b) => a.name.localeCompare(b.name));
  const unsigned: Omit<McpServerRecord, "signature"> = {
    enterpriseId: standing.server.enterpriseId,
    name: standing.server.name,
    url: standing.server.url,
    ...(standing.server.secretName ? { secretName: standing.server.secretName } : {}),
    pinnedTools: sortedPins,
    updatedBy: pinnedBy,
    updatedAt: now,
  };
  const signed: McpServerRecord = {
    ...unsigned,
    signature: signServer(unsigned),
  };
  saveMcpServerRow(enterpriseId, serverName, JSON.stringify(signed));

  return {
    ok: true,
    server: signed,
    pinnedCount,
    pinnedWriteCount,
    skippedWriteTools,
  };
}

/**
 * Removes an enrolled MCP server (owner-only when sign-in is enabled).
 *
 * SIDE EFFECT: Deletes one row in SQLite.
 */
export function removeMcpServer(input: {
  readonly enterpriseId: string;
  readonly serverName: string;
  readonly removedBy: string;
}):
  | { readonly ok: true; readonly removed: boolean }
  | { readonly ok: false; readonly reason: string } {
  const enterpriseId = input.enterpriseId.trim();
  const serverName = normalizeMcpServerName(input.serverName);
  const removedBy = input.removedBy.trim();

  if (!enterpriseId || !serverName || !removedBy) {
    return { ok: false, reason: "Business, server name, and owner name are required to remove a server." };
  }
  if (signInOn(enterpriseId) && !isOwner(enterpriseId, removedBy)) {
    return {
      ok: false,
      reason: "Only the business owner can add, lock, or remove external tool servers.",
    };
  }
  return { ok: true, removed: deleteMcpServerRow(enterpriseId, serverName) };
}

/** Clears all persisted MCP server records (tests and /reset). SIDE EFFECT: Writes SQLite. */
export function clearMcpServers(): void {
  clearPersistedMcpServers();
}

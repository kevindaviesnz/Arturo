/**
 * Zero-dependency Streamable HTTP Model Context Protocol (MCP) JSON-RPC 2.0
 * client for Arturo v0.8.0 (read-only phase).
 *
 * Security invariants:
 * - Every outbound request travels through Arturo's hardened
 *   `executeBoundedHttpRequest` (`httpCapabilityAdapter.ts`): HTTPS-only,
 *   `ARTURO_HTTP_ALLOWED_HOSTS` allowlist, DNS IP pinning, IPv4-mapped IPv6 &
 *   loopback/private-IP SSRF blocking, manual redirect refusal, timeout, and
 *   strict streaming byte cap (`MAX_MCP_RESPONSE_BYTES = 256 KB`).
 * - Optional bearer authentication loads secrets exclusively from Arturo's
 *   encrypted `ApiSecretStore` via `createAuthenticatedFetchOptions`.
 * - Before invoking `tools/call`, the client verifies the enrolled server's
 *   HMAC signature, confirms the tool is owner-pinned, and (by default) checks
 *   live `tools/list` against the pinned SHA-256 hash — failing closed with
 *   `[ALERT]` on any rug-pull mutation BEFORE `tools/call` is sent.
 * - Every returned tool payload carries explicit untrusted external provenance
 *   (`verified: false`) and is recorded as a runtime event.
 */

import crypto from "node:crypto";

import type { ApiSecretStore } from "../integrations/apiSecretStore";
import { createAuthenticatedFetchOptions } from "../integrations/httpAuthenticatedFetchOptions";
import {
  createHttpFetchOptions,
  createHttpPostRequest,
  executeBoundedHttpRequest,
  type HttpFetchFunction,
  type HttpHostnameResolver,
} from "../integrations/httpCapabilityAdapter";
import { appendRuntimeEventToStore } from "../runtime/runtimeEventStore";
import { getApprovalChain } from "../runtime/approvalChainStore";
import { resolveApprovalGate } from "../runtime/approvalGate";
import { computeApprovalJobContentHash } from "../runtime/approvalJobBinding";
import { getJob } from "../runtime/jobQueue";
import { tryLoadDefaultApiSecretStore } from "../storage/apiSecretRepository";
import {
  reserveMcpWriteExecution,
  updateMcpWriteExecutionStatus,
} from "../storage/mcpWriteExecutionRepository";
import { getMcpServerStanding } from "./mcpRegistry";
import {
  canonicalizeJsonValue,
  effectivePinnedAccessMode,
  shortPinFingerprint,
  verifyPinnedMcpTool,
  type McpToolDescriptor,
} from "./mcpToolPinning";

export const MCP_PROTOCOL_VERSION = "2025-03-26";
export const DEFAULT_MCP_TIMEOUT_MS = 15_000;
export const MAX_MCP_RESPONSE_BYTES = 256 * 1024;
export const MAX_MCP_TOOLS = 200;
export const MAX_MCP_SESSION_ID_LENGTH = 256;

const VALID_MCP_SESSION_ID_PATTERN = /^[\x21-\x7e]{1,256}$/;

/**
 * Validates an `Mcp-Session-Id` header value against CRLF/control characters
 * and maximum length before echoing it on subsequent Streamable HTTP calls.
 *
 * PURE: No side effects.
 */
export function sanitizeMcpSessionId(raw: string | undefined): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_MCP_SESSION_ID_LENGTH) return undefined;
  return VALID_MCP_SESSION_ID_PATTERN.test(trimmed) ? trimmed : undefined;
}

type JsonRpcSuccessResponse = {
  readonly jsonrpc: "2.0";
  readonly id?: string | number | null;
  readonly result?: unknown;
  readonly error?: { readonly code?: number; readonly message?: string };
};

export type McpDiscoveryResult =
  | {
      readonly ok: true;
      readonly tools: readonly McpToolDescriptor[];
      readonly sessionId?: string;
    }
  | { readonly ok: false; readonly error: string };

export type McpToolCallEvidence = {
  readonly provenance: string;
  readonly verified: false;
  readonly serverName: string;
  readonly toolName: string;
  readonly pinnedSha256: string;
  readonly isError: boolean;
  readonly content: unknown;
  readonly calledAt: number;
};

export type McpToolCallResult =
  | { readonly ok: true; readonly evidence: McpToolCallEvidence }
  | { readonly ok: false; readonly error: string };

export type McpWriteCallEvidence = McpToolCallEvidence & {
  readonly accessMode: "write";
  readonly jobId: string;
  readonly jobContentHash: string;
  readonly approvedBy: string;
  readonly personalKeyId?: string;
  readonly idempotencyKey: string;
};

export type McpWriteCallResult =
  | { readonly ok: true; readonly evidence: McpWriteCallEvidence }
  | { readonly ok: false; readonly error: string };

function defaultFetchAdapter(): HttpFetchFunction {
  return async (url, options) => {
    const response = await fetch(url, options);
    return {
      status: response.status,
      text: () => response.text(),
      headers: { get: (name: string) => response.headers.get(name) },
      body: response.body as ReadableStream<Uint8Array> | null,
    };
  };
}

/**
 * Parses a Streamable HTTP MCP response body, supporting both direct JSON
 * (`application/json`) and Server-Sent Events (`text/event-stream` with
 * `data: {...}` frames). When `expectedId` is provided, verifies that the
 * returned JSON-RPC response `id` matches `expectedId` so unrelated or spoofed
 * SSE frames cannot overwrite the response.
 *
 * PURE: No side effects.
 */
export function parseMcpRpcResponseBody(
  body: unknown,
  expectedId?: string | number
): { readonly ok: true; readonly message: JsonRpcSuccessResponse } | { readonly ok: false; readonly error: string } {
  const matchesId = (candidate: JsonRpcSuccessResponse): boolean =>
    expectedId === undefined || candidate.id === expectedId;

  if (body && typeof body === "object" && !Array.isArray(body)) {
    const candidate = body as JsonRpcSuccessResponse;
    if (candidate.jsonrpc === "2.0" || "result" in candidate || "error" in candidate) {
      if (!matchesId(candidate)) {
        return {
          ok: false,
          error: "MCP server returned a JSON-RPC response with a mismatched id.",
        };
      }
      return { ok: true, message: candidate };
    }
    return { ok: false, error: "MCP server returned a JSON object without JSON-RPC result or error." };
  }

  if (typeof body !== "string") {
    return { ok: false, error: "MCP server returned an empty or unreadable response." };
  }

  const trimmed = body.trim();
  if (!trimmed) {
    return { ok: false, error: "MCP server returned an empty response body." };
  }

  // Direct JSON string fallback
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as JsonRpcSuccessResponse;
      if (!matchesId(parsed)) {
        return {
          ok: false,
          error: "MCP server returned a JSON-RPC response with a mismatched id.",
        };
      }
      return { ok: true, message: parsed };
    } catch {
      return { ok: false, error: "MCP server returned malformed JSON." };
    }
  }

  // Streamable HTTP SSE format (`data: {...}`) — find the JSON-RPC frame matching `expectedId`.
  const lines = trimmed.split(/\r?\n/);
  let matchedFrame: JsonRpcSuccessResponse | undefined;
  for (const line of lines) {
    if (!line.startsWith("data:")) continue;
    const payload = line.slice(5).trim();
    if (!payload || payload === "[DONE]") continue;
    try {
      const parsed = JSON.parse(payload) as JsonRpcSuccessResponse;
      if (
        parsed &&
        typeof parsed === "object" &&
        ("result" in parsed || "error" in parsed) &&
        matchesId(parsed)
      ) {
        matchedFrame = parsed;
      }
    } catch {
      // Ignore non-JSON SSE keepalive frames.
    }
  }
  if (matchedFrame) {
    return { ok: true, message: matchedFrame };
  }
  return {
    ok: false,
    error:
      expectedId !== undefined
        ? "MCP server response did not contain a JSON-RPC 2.0 frame matching the request id."
        : "MCP server response did not contain a valid JSON-RPC 2.0 frame.",
  };
}

/**
 * Sends one JSON-RPC 2.0 POST request to an allowlisted HTTPS MCP server via
 * Arturo's hardened `executeBoundedHttpRequest` boundary (DNS pinning, SSRF
 * checks, 256 KB streaming cap, and request/response `id` correlation).
 *
 * @param input Target URL, JSON-RPC method/params, optional auth secret & transport deps.
 * @returns Parsed JSON-RPC `result` on success or structured failure message.
 *
 * SIDE EFFECT: Performs an outbound HTTPS POST request.
 */
async function sendMcpJsonRpc(input: {
  readonly url: string;
  readonly method: string;
  readonly params?: Readonly<Record<string, unknown>>;
  readonly sessionId?: string;
  readonly idempotencyKey?: string;
  readonly secretName?: string;
  readonly secretStore?: ApiSecretStore;
  readonly fetchFn?: HttpFetchFunction;
  readonly resolver?: HttpHostnameResolver;
  readonly timeoutMs?: number;
}): Promise<
  | { readonly ok: true; readonly result: unknown; readonly sessionId?: string }
  | { readonly ok: false; readonly error: string }
> {
  const requestId = `arturo-${crypto.randomUUID()}`;
  const rpcBody = {
    jsonrpc: "2.0",
    id: requestId,
    method: input.method,
    ...(input.params ? { params: input.params } : {}),
  };

  const timeoutMs =
    typeof input.timeoutMs === "number" && input.timeoutMs > 0
      ? Math.min(input.timeoutMs, DEFAULT_MCP_TIMEOUT_MS)
      : DEFAULT_MCP_TIMEOUT_MS;

  const baseReq = createHttpPostRequest(
    input.url,
    rpcBody,
    timeoutMs,
    input.secretName ? { bearerTokenSecretName: input.secretName } : undefined
  );
  const request = {
    ...baseReq,
    maxResponseBytes: MAX_MCP_RESPONSE_BYTES,
    rawText: true,
  };

  const safeOutgoingSessionId = sanitizeMcpSessionId(input.sessionId);
  const safeIdempotencyKey = sanitizeMcpSessionId(input.idempotencyKey);
  const extraHeaders: Record<string, string> = {
    Accept: "application/json, text/event-stream",
    "MCP-Protocol-Version": MCP_PROTOCOL_VERSION,
    ...(safeOutgoingSessionId ? { "Mcp-Session-Id": safeOutgoingSessionId } : {}),
    ...(safeIdempotencyKey ? { "X-Idempotency-Key": safeIdempotencyKey } : {}),
  };

  const prepareOptions = () => {
    if (input.secretName) {
      let resolvedStore = input.secretStore;
      if (!resolvedStore) {
        const loaded = tryLoadDefaultApiSecretStore(input.secretName);
        if (!loaded.ok) {
          return { ok: false as const, error: loaded.error };
        }
        resolvedStore = loaded.store;
      }
      const authOptions = createAuthenticatedFetchOptions(resolvedStore, request);
      if (!authOptions.ok) return authOptions;
      return {
        ok: true as const,
        options: {
          ...authOptions.options,
          headers: {
            ...extraHeaders,
            ...(authOptions.options.headers ?? {}),
          },
        },
      };
    }

    const plain = createHttpFetchOptions(request);
    return {
      ok: true as const,
      options: {
        ...plain,
        headers: {
          ...extraHeaders,
          ...(plain.headers ?? {}),
        },
      },
    };
  };

  const httpResult = await executeBoundedHttpRequest(
    request,
    input.fetchFn ?? defaultFetchAdapter(),
    input.resolver,
    prepareOptions
  );

  if (!httpResult.ok) {
    return { ok: false, error: httpResult.error };
  }

  const parsed = parseMcpRpcResponseBody(httpResult.body, requestId);
  if (!parsed.ok) {
    return { ok: false, error: parsed.error };
  }
  if (parsed.message.error) {
    return {
      ok: false,
      error: `MCP error (${parsed.message.error.code ?? "unknown"}): ${parsed.message.error.message ?? "Remote MCP server returned an error."}`,
    };
  }
  const returnedSessionId =
    sanitizeMcpSessionId(httpResult.responseHeaders?.["mcp-session-id"]) ??
    safeOutgoingSessionId;
  return {
    ok: true,
    result: parsed.message.result,
    ...(returnedSessionId ? { sessionId: returnedSessionId } : {}),
  };
}

function parseRemoteToolsList(result: unknown): McpDiscoveryResult {
  if (!result || typeof result !== "object") {
    return { ok: false, error: "MCP tools/list did not return an object." };
  }
  const rawTools = (result as { tools?: unknown }).tools;
  if (!Array.isArray(rawTools)) {
    return { ok: false, error: "MCP tools/list did not return a tools array." };
  }
  if (rawTools.length > MAX_MCP_TOOLS) {
    return {
      ok: false,
      error: `MCP server advertised ${rawTools.length} tools (maximum allowed is ${MAX_MCP_TOOLS}).`,
    };
  }
  const tools: McpToolDescriptor[] = [];
  for (const item of rawTools) {
    if (!item || typeof item !== "object") continue;
    const candidate = item as Record<string, unknown>;
    if (typeof candidate.name !== "string" || !candidate.name.trim()) continue;
    const rawAnnotations =
      candidate.annotations && typeof candidate.annotations === "object"
        ? (candidate.annotations as Record<string, unknown>)
        : undefined;
    tools.push({
      name: candidate.name.trim(),
      ...(typeof candidate.title === "string" ? { title: candidate.title } : {}),
      ...(typeof candidate.description === "string" ? { description: candidate.description } : {}),
      ...(candidate.inputSchema && typeof candidate.inputSchema === "object" && !Array.isArray(candidate.inputSchema)
        ? { inputSchema: candidate.inputSchema as Readonly<Record<string, unknown>> }
        : {}),
      ...(rawAnnotations
        ? {
            annotations: {
              ...(typeof rawAnnotations.readOnlyHint === "boolean"
                ? { readOnlyHint: rawAnnotations.readOnlyHint }
                : {}),
              ...(typeof rawAnnotations.destructiveHint === "boolean"
                ? { destructiveHint: rawAnnotations.destructiveHint }
                : {}),
              ...(typeof rawAnnotations.idempotentHint === "boolean"
                ? { idempotentHint: rawAnnotations.idempotentHint }
                : {}),
              ...(typeof rawAnnotations.openWorldHint === "boolean"
                ? { openWorldHint: rawAnnotations.openWorldHint }
                : {}),
            },
          }
        : {}),
    });
  }
  return { ok: true, tools };
}

/**
 * Queries a remote HTTPS MCP server for its advertised tool descriptors
 * (`initialize` followed by `tools/list`) over Arturo's hardened HTTP boundary.
 *
 * SIDE EFFECT: Performs allowlisted outbound HTTPS POST requests.
 */
export async function discoverRemoteMcpTools(input: {
  readonly url: string;
  readonly secretName?: string;
  readonly secretStore?: ApiSecretStore;
  readonly fetchFn?: HttpFetchFunction;
  readonly resolver?: HttpHostnameResolver;
  readonly timeoutMs?: number;
}): Promise<McpDiscoveryResult> {
  // Best-effort MCP initialize handshake; capture any Mcp-Session-Id for stateful servers.
  const initRes = await sendMcpJsonRpc({
    url: input.url,
    method: "initialize",
    params: {
      protocolVersion: MCP_PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: "arturo", version: "0.9.0" },
    },
    secretName: input.secretName,
    secretStore: input.secretStore,
    fetchFn: input.fetchFn,
    resolver: input.resolver,
    timeoutMs: input.timeoutMs,
  });

  const sessionId = initRes.ok ? initRes.sessionId : undefined;

  const listed = await sendMcpJsonRpc({
    url: input.url,
    method: "tools/list",
    params: {},
    sessionId,
    secretName: input.secretName,
    secretStore: input.secretStore,
    fetchFn: input.fetchFn,
    resolver: input.resolver,
    timeoutMs: input.timeoutMs,
  });

  if (!listed.ok) {
    return { ok: false, error: listed.error };
  }
  const parsed = parseRemoteToolsList(listed.result);
  if (!parsed.ok) return parsed;
  const effectiveSessionId = listed.sessionId ?? sessionId;
  return {
    ok: true,
    tools: parsed.tools,
    ...(effectiveSessionId ? { sessionId: effectiveSessionId } : {}),
  };
}

/**
 * Invokes one owner-pinned read-only MCP tool over Streamable HTTP with full
 * HMAC server verification and live anti-rug-pull SHA-256 pin verification.
 *
 * SIDE EFFECT: Reads SQLite MCP registry, performs allowlisted outbound HTTPS
 * POST requests, and appends an audit event to the runtime event store.
 */
export async function callPinnedMcpTool(input: {
  readonly enterpriseId: string;
  readonly serverName: string;
  readonly toolName: string;
  readonly arguments?: Readonly<Record<string, unknown>>;
  readonly secretStore?: ApiSecretStore;
  readonly fetchFn?: HttpFetchFunction;
  readonly resolver?: HttpHostnameResolver;
  readonly timeoutMs?: number;
  readonly verifyLivePin?: boolean;
  readonly now?: number;
}): Promise<McpToolCallResult> {
  const now = input.now ?? Date.now();
  const standing = getMcpServerStanding(input.enterpriseId, input.serverName);
  if (standing.state === "none") {
    return {
      ok: false,
      error: `[BLOCKED] External tool server "${input.serverName}" is not connected. Nothing was run.`,
    };
  }
  if (standing.state === "tampered") {
    appendRuntimeEventToStore({
      id: crypto.randomUUID(),
      type: "mcp.tool_refused",
      level: "warn",
      message: `MCP call blocked: server "${input.serverName}" failed tamper check.`,
      timestamp: now,
      payload: {
        enterpriseId: input.enterpriseId,
        serverName: input.serverName,
        toolName: input.toolName,
        reason: standing.reason,
      },
    });
    return {
      ok: false,
      error: `[ALERT] External tool server "${input.serverName}" failed tamper check (${standing.reason}). Nothing was run.`,
    };
  }

  const server = standing.server;
  const pinned = server.pinnedTools.find((t) => t.name === input.toolName.trim());
  if (!pinned) {
    return {
      ok: false,
      error: `[BLOCKED] Tool "${input.toolName}" is not locked on "${server.name}". Run /mcp pin "${server.name}" as the owner first. Nothing was run.`,
    };
  }
  if (effectivePinnedAccessMode(pinned) === "write") {
    return {
      ok: false,
      error: `[BLOCKED] Tool "${pinned.name}" on "${server.name}" is a WRITE tool and cannot run in a read-only mcp.call step. Use an approval-gated mcp.write step instead. Nothing was sent.`,
    };
  }

  // Anti-rug-pull defense: verify live remote tool descriptor against pinned SHA-256 BEFORE tools/call.
  let activeSessionId: string | undefined;
  if (input.verifyLivePin !== false) {
    const discovered = await discoverRemoteMcpTools({
      url: server.url,
      secretName: server.secretName,
      secretStore: input.secretStore,
      fetchFn: input.fetchFn,
      resolver: input.resolver,
      timeoutMs: input.timeoutMs,
    });
    if (!discovered.ok) {
      return {
        ok: false,
        error: `[BLOCKED] Could not verify locked tool "${pinned.name}" on "${server.name}": ${discovered.error}`,
      };
    }
    activeSessionId = discovered.sessionId;
    const remoteTool = discovered.tools.find((t) => t.name === pinned.name);
    if (!remoteTool) {
      return {
        ok: false,
        error: `[ALERT] Locked tool "${pinned.name}" is no longer advertised by "${server.name}". Nothing was run.`,
      };
    }
    const pinCheck = verifyPinnedMcpTool({
      serverName: server.name,
      pinned,
      remoteTool,
    });
    if (!pinCheck.ok) {
      appendRuntimeEventToStore({
        id: crypto.randomUUID(),
        type: "mcp.tool_refused",
        level: "warn",
        message: `MCP rug-pull drift detected for "${pinned.name}" on "${server.name}".`,
        timestamp: now,
        payload: {
          enterpriseId: input.enterpriseId,
          serverName: server.name,
          toolName: pinned.name,
          expectedHash: pinCheck.expectedHash,
          actualHash: pinCheck.actualHash,
        },
      });
      return { ok: false, error: pinCheck.reason };
    }
  }

  const rpc = await sendMcpJsonRpc({
    url: server.url,
    method: "tools/call",
    params: {
      name: pinned.name,
      arguments: input.arguments ?? {},
    },
    sessionId: activeSessionId,
    secretName: server.secretName,
    secretStore: input.secretStore,
    fetchFn: input.fetchFn,
    resolver: input.resolver,
    timeoutMs: input.timeoutMs,
  });

  if (!rpc.ok) {
    return {
      ok: false,
      error: `MCP tool "${pinned.name}" on "${server.name}" failed: ${rpc.error}`,
    };
  }

  const resultObj =
    rpc.result && typeof rpc.result === "object"
      ? (rpc.result as { content?: unknown; isError?: unknown })
      : { content: rpc.result, isError: false };
  const isError = resultObj.isError === true;

  const evidence: McpToolCallEvidence = {
    provenance: `mcp:${server.name}/${pinned.name}`,
    verified: false,
    serverName: server.name,
    toolName: pinned.name,
    pinnedSha256: pinned.sha256,
    isError,
    content: resultObj.content ?? rpc.result,
    calledAt: now,
  };

  appendRuntimeEventToStore({
    id: crypto.randomUUID(),
    type: "mcp.tool_called",
    level: isError ? "warn" : "info",
    message: `Called locked MCP tool ${server.name}/${pinned.name} (external untrusted evidence).`,
    timestamp: now,
    payload: {
      enterpriseId: input.enterpriseId,
      serverName: server.name,
      toolName: pinned.name,
      pinnedSha256: pinned.sha256,
      isError,
    },
  });

  return { ok: true, evidence };
}

/**
 * Computes a deterministic SHA-256 idempotency key for one approved MCP write
 * invocation so retries or replays of the same Job/step never double-fire.
 *
 * PURE: No side effects.
 */
export function computeMcpWriteIdempotencyKey(input: {
  readonly enterpriseId: string;
  readonly jobId: string;
  readonly procedureRef?: string;
  readonly stepIndex: number;
  readonly serverName: string;
  readonly toolName: string;
  readonly arguments?: Readonly<Record<string, unknown>>;
}): string {
  const canonical = canonicalizeJsonValue({
    purpose: "mcp-write-idempotency",
    version: 1,
    enterpriseId: input.enterpriseId,
    jobId: input.jobId,
    procedureRef: input.procedureRef ?? null,
    stepIndex: input.stepIndex,
    serverName: input.serverName,
    toolName: input.toolName,
    arguments: input.arguments ?? {},
  });
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(canonical), "utf8")
    .digest("hex");
}

/**
 * Invokes one owner-pinned WRITE MCP tool over Streamable HTTP under Arturo's
 * 7 fail-closed consequential write gates:
 *   1. Enrolled server HMAC verification (`state === "verified"`).
 *   2. Explicit write-pinned tool check (`accessMode === "write"`).
 *   3. Live Job verification (`enterpriseId` + `procedureRef` binding).
 *   4. Canonical `resolveApprovalGate(job, chain, true) === "approved"` (H1
 *      `jobContentHash` + H2 Ed25519 co-signature verification when enrolled).
 *   5. Optional `requirePersonalKey` strict Ed25519 co-signature requirement.
 *   6. Live remote `tools/list` SHA-256 anti-rug-pull pin verification.
 *   7. Atomic SQLite idempotency key reservation BEFORE outbound HTTPS I/O.
 *
 * SIDE EFFECT: Reads Job/Approval/MCP SQLite state, reserves an idempotency row
 * in `mcp_write_executions`, performs allowlisted HTTPS POST requests, and
 * appends a hash-chained runtime audit event.
 */
export async function callPinnedMcpWriteTool(input: {
  readonly enterpriseId: string;
  readonly jobId: string;
  readonly procedureRef?: string;
  readonly stepIndex?: number;
  readonly serverName: string;
  readonly toolName: string;
  readonly arguments?: Readonly<Record<string, unknown>>;
  readonly idempotencyKey?: string;
  readonly requirePersonalKey?: boolean;
  readonly secretStore?: ApiSecretStore;
  readonly fetchFn?: HttpFetchFunction;
  readonly resolver?: HttpHostnameResolver;
  readonly timeoutMs?: number;
  readonly verifyLivePin?: boolean;
  readonly now?: number;
}): Promise<McpWriteCallResult> {
  const now = input.now ?? Date.now();
  const enterpriseId = input.enterpriseId.trim();
  const jobId = input.jobId.trim();
  const serverName = input.serverName.trim();
  const toolName = input.toolName.trim();
  const stepIndex =
    typeof input.stepIndex === "number" && Number.isInteger(input.stepIndex) && input.stepIndex >= 0
      ? input.stepIndex
      : 0;

  // 1. Server HMAC verification.
  const standing = getMcpServerStanding(enterpriseId, serverName);
  if (standing.state === "none") {
    return {
      ok: false,
      error: `[BLOCKED] External tool server "${serverName}" is not connected. Nothing was sent.`,
    };
  }
  if (standing.state === "tampered") {
    appendRuntimeEventToStore({
      id: crypto.randomUUID(),
      type: "mcp.write_refused",
      level: "warn",
      message: `MCP write blocked: server "${serverName}" failed tamper check.`,
      timestamp: now,
      payload: { enterpriseId, jobId, serverName, toolName, reason: standing.reason },
    });
    return {
      ok: false,
      error: `[ALERT] External tool server "${serverName}" failed tamper check (${standing.reason}). Nothing was sent.`,
    };
  }

  // 2. Explicit write-pinned tool check.
  const server = standing.server;
  const pinned = server.pinnedTools.find((t) => t.name === toolName);
  if (!pinned) {
    return {
      ok: false,
      error: `[BLOCKED] Write tool "${toolName}" is not locked on "${server.name}". Run /mcp pin "${server.name}" --tool "${toolName}" --allow-write as the owner first. Nothing was sent.`,
    };
  }
  if (effectivePinnedAccessMode(pinned) !== "write") {
    return {
      ok: false,
      error: `[BLOCKED] Tool "${pinned.name}" on "${server.name}" is locked as read-only, not a write tool. Use mcp.call for read-only tools. Nothing was sent.`,
    };
  }

  // 3. Live Job & Procedure binding verification.
  const job = getJob(jobId);
  if (!job) {
    return {
      ok: false,
      error: `[BLOCKED] External write "${server.name}/${pinned.name}" requires an existing approved Task (Task "${jobId}" was not found). Nothing was sent.`,
    };
  }
  if (job.enterpriseId !== enterpriseId) {
    return {
      ok: false,
      error: `[BLOCKED] Task ${job.id} is not bound to business ${enterpriseId} and cannot authorize external writes for it. Nothing was sent.`,
    };
  }
  if (
    (input.procedureRef && job.procedureRef !== input.procedureRef) ||
    (!input.procedureRef && job.procedureRef)
  ) {
    return {
      ok: false,
      error: `[BLOCKED] Task ${job.id} Procedure binding mismatch (expected ${job.procedureRef ?? "(none)"}, got ${input.procedureRef ?? "(none)"}). Nothing was sent.`,
    };
  }

  // 4. H1 jobContentHash + H2 Ed25519 canonical approval gate verification.
  const chain = getApprovalChain(job.id);
  const gateState = resolveApprovalGate(job, chain, true);
  if (gateState !== "approved" || !chain) {
    appendRuntimeEventToStore({
      id: crypto.randomUUID(),
      type: "mcp.write_refused",
      level: "warn",
      message: `MCP write ${server.name}/${pinned.name} blocked: Task ${job.id} approval gate is ${gateState}.`,
      timestamp: now,
      payload: { enterpriseId, jobId: job.id, serverName: server.name, toolName: pinned.name, gateState },
    });
    return {
      ok: false,
      error: `[BLOCKED] External write "${server.name}/${pinned.name}" requires a verified human go-ahead for ${job.id} (status: ${gateState}). Run /approve ${job.id} first. Nothing was sent.`,
    };
  }

  // Only release go-aheads (never post-result review decisions) may authorize external writes.
  const releaseApprovals = chain.decisions.filter(
    (d) => d.decision === "approved" && d.kind !== "review"
  );
  const approvedDecision = releaseApprovals[releaseApprovals.length - 1];
  if (!approvedDecision || releaseApprovals.length < chain.requiredApprovals) {
    return {
      ok: false,
      error: `[BLOCKED] External write "${server.name}/${pinned.name}" found no verified release go-ahead on ${job.id}. Nothing was sent.`,
    };
  }

  // 5. Optional strict H2 personal Ed25519 co-signature policy (enforced across required approvers).
  if (input.requirePersonalKey === true) {
    const coSignedCount = releaseApprovals.filter(
      (d) => Boolean(d.personalKeyId && d.personalSignature)
    ).length;
    if (coSignedCount < chain.requiredApprovals) {
      appendRuntimeEventToStore({
        id: crypto.randomUUID(),
        type: "mcp.write_refused",
        level: "warn",
        message: `MCP write ${server.name}/${pinned.name} blocked: personal Ed25519 co-signature required for ${job.id}.`,
        timestamp: now,
        payload: { enterpriseId, jobId: job.id, serverName: server.name, toolName: pinned.name },
      });
      return {
        ok: false,
        error: `[BLOCKED] External write "${server.name}/${pinned.name}" requires a personal signing key co-signature (/my-key). Nothing was sent.`,
      };
    }
  }

  const jobContentHash = computeApprovalJobContentHash(job);

  // 6. Live remote anti-rug-pull SHA-256 verification BEFORE reserving idempotency or sending tools/call.
  let activeSessionId: string | undefined;
  if (input.verifyLivePin !== false) {
    const discovered = await discoverRemoteMcpTools({
      url: server.url,
      secretName: server.secretName,
      secretStore: input.secretStore,
      fetchFn: input.fetchFn,
      resolver: input.resolver,
      timeoutMs: input.timeoutMs,
    });
    if (!discovered.ok) {
      return {
        ok: false,
        error: `[BLOCKED] Could not verify locked write tool "${pinned.name}" on "${server.name}": ${discovered.error}`,
      };
    }
    activeSessionId = discovered.sessionId;
    const remoteTool = discovered.tools.find((t) => t.name === pinned.name);
    if (!remoteTool) {
      return {
        ok: false,
        error: `[ALERT] Locked write tool "${pinned.name}" is no longer advertised by "${server.name}". Nothing was sent.`,
      };
    }
    const pinCheck = verifyPinnedMcpTool({
      serverName: server.name,
      pinned,
      remoteTool,
    });
    if (!pinCheck.ok) {
      appendRuntimeEventToStore({
        id: crypto.randomUUID(),
        type: "mcp.write_refused",
        level: "warn",
        message: `MCP write rug-pull drift detected for "${pinned.name}" on "${server.name}".`,
        timestamp: now,
        payload: {
          enterpriseId,
          jobId: job.id,
          serverName: server.name,
          toolName: pinned.name,
          expectedHash: pinCheck.expectedHash,
          actualHash: pinCheck.actualHash,
        },
      });
      return { ok: false, error: pinCheck.reason };
    }
  }

  // 7. Atomic SQLite idempotency reservation BEFORE network I/O.
  const customKey = sanitizeMcpSessionId(input.idempotencyKey);
  const idempotencyKey =
    customKey ??
    computeMcpWriteIdempotencyKey({
      enterpriseId,
      jobId: job.id,
      procedureRef: input.procedureRef ?? job.procedureRef,
      stepIndex,
      serverName: server.name,
      toolName: pinned.name,
      arguments: input.arguments,
    });

  const reservation = reserveMcpWriteExecution({
    idempotencyKey,
    enterpriseId,
    jobId: job.id,
    procedureRef: input.procedureRef ?? job.procedureRef ?? null,
    stepIndex,
    serverName: server.name,
    toolName: pinned.name,
    pinnedSha256: pinned.sha256,
    jobContentHash,
    approvedBy: approvedDecision.worker,
    personalKeyId: approvedDecision.personalKeyId ?? null,
    executedAt: now,
  });

  if (!reservation.reserved) {
    appendRuntimeEventToStore({
      id: crypto.randomUUID(),
      type: "mcp.write_refused",
      level: "warn",
      message: `Duplicate MCP write blocked for ${server.name}/${pinned.name} on ${job.id}.`,
      timestamp: now,
      payload: {
        enterpriseId,
        jobId: job.id,
        serverName: server.name,
        toolName: pinned.name,
        idempotencyKey,
        priorStatus: reservation.existing.status,
      },
    });
    return {
      ok: false,
      error: `[BLOCKED] External write "${server.name}/${pinned.name}" for ${job.id} already ran (idempotency key ${shortPinFingerprint(idempotencyKey)}). Nothing was sent again.`,
    };
  }

  const rpc = await sendMcpJsonRpc({
    url: server.url,
    method: "tools/call",
    params: {
      name: pinned.name,
      arguments: input.arguments ?? {},
    },
    sessionId: activeSessionId,
    idempotencyKey,
    secretName: server.secretName,
    secretStore: input.secretStore,
    fetchFn: input.fetchFn,
    resolver: input.resolver,
    timeoutMs: input.timeoutMs,
  });

  if (!rpc.ok) {
    updateMcpWriteExecutionStatus(idempotencyKey, "transport_failed");
    appendRuntimeEventToStore({
      id: crypto.randomUUID(),
      type: "mcp.write_executed",
      level: "warn",
      message: `MCP write ${server.name}/${pinned.name} transport failed after reservation (${shortPinFingerprint(idempotencyKey)}).`,
      timestamp: now,
      payload: {
        enterpriseId,
        jobId: job.id,
        jobContentHash,
        approvedBy: approvedDecision.worker,
        personalKeyId: approvedDecision.personalKeyId ?? null,
        serverName: server.name,
        toolName: pinned.name,
        pinnedSha256: pinned.sha256,
        idempotencyKey,
        status: "transport_failed",
        error: rpc.error,
      },
    });
    return {
      ok: false,
      error: `MCP write "${pinned.name}" on "${server.name}" failed after idempotency reservation (${shortPinFingerprint(idempotencyKey)}): ${rpc.error}`,
    };
  }

  const resultObj =
    rpc.result && typeof rpc.result === "object"
      ? (rpc.result as { content?: unknown; isError?: unknown })
      : { content: rpc.result, isError: false };
  const isError = resultObj.isError === true;
  updateMcpWriteExecutionStatus(idempotencyKey, isError ? "remote_error" : "completed");

  const evidence: McpWriteCallEvidence = {
    provenance: `mcp-write:${server.name}/${pinned.name}`,
    verified: false,
    accessMode: "write",
    serverName: server.name,
    toolName: pinned.name,
    pinnedSha256: pinned.sha256,
    jobId: job.id,
    jobContentHash,
    approvedBy: approvedDecision.worker,
    ...(approvedDecision.personalKeyId ? { personalKeyId: approvedDecision.personalKeyId } : {}),
    idempotencyKey,
    isError,
    content: resultObj.content ?? rpc.result,
    calledAt: now,
  };

  appendRuntimeEventToStore({
    id: crypto.randomUUID(),
    type: "mcp.write_executed",
    level: isError ? "warn" : "info",
    message: `Executed approved MCP write ${server.name}/${pinned.name} for ${job.id} (approved by ${approvedDecision.worker}).`,
    timestamp: now,
    payload: {
      enterpriseId,
      jobId: job.id,
      jobContentHash,
      approvedBy: approvedDecision.worker,
      personalKeyId: approvedDecision.personalKeyId ?? null,
      serverName: server.name,
      toolName: pinned.name,
      pinnedSha256: pinned.sha256,
      idempotencyKey,
      isError,
    },
  });

  return { ok: true, evidence };
}

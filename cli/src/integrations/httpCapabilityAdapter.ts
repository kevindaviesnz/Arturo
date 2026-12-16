import { executeWithRetry } from "./apiRetryExecutor";
import type { ApiRetryPolicy } from "./apiRetryPolicy";
import {
  liveTrustedHostDevFacts,
  type TrustedHostDevFacts,
} from "../runtime/workerSandboxPolicy";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import dns from "node:dns/promises";
import { Readable } from "node:stream";

export type HttpMethod =
  | "GET"
  | "POST";

export type HttpCapabilityRequestAuth = {
  bearerTokenSecretName?: string;
};

export type HttpCapabilityRequest = {
  method: HttpMethod;
  url: string;
  timeoutMs: number;
  body?: unknown;
  auth?: HttpCapabilityRequestAuth;
  signal?: AbortSignal;
  /** Optional response size cap override (clamped to MAX_BOUNDED_HTTP_RESPONSE_BYTES). */
  maxResponseBytes?: number;
  /** When true, returns the bounded UTF-8 response string instead of requiring JSON parsing. */
  rawText?: boolean;
};

export type HttpCapabilitySuccess = {
  ok: true;
  status: number;
  body: unknown;
  responseHeaders?: Readonly<Record<string, string>>;
};

export type HttpCapabilityFailure = {
  ok: false;
  error: string;
  status?: number;
};

export type HttpCapabilityResult =
  | HttpCapabilitySuccess
  | HttpCapabilityFailure;

export type HttpFetchResponse = {
  status: number;
  text: () => Promise<string>;
  headers?: { get(name: string): string | null };
  body?: ReadableStream<Uint8Array> | null;
};

export type HttpFetchFunction = (
  url: string,
  options: {
    method: HttpMethod;
    body?: string;
    headers?: Record<string, string>;
    signal?: AbortSignal;
    redirect?: "manual";
  }
) => Promise<HttpFetchResponse>;

/**
 * Creates HTTP GET capability request.
 *
 * @param url Request URL.
 * @param timeoutMs Timeout in milliseconds.
 * @param auth Optional authentication reference.
 * @returns HTTP capability request.
 *
 * PURE: No side effects.
 */
export function createHttpGetRequest(
  url: string,
  timeoutMs: number,
  auth?: HttpCapabilityRequestAuth
): HttpCapabilityRequest {
  return {
    method: "GET",
    url,
    timeoutMs,
    ...(auth
      ? {
          auth,
        }
      : {}),
  };
}

/**
 * Creates HTTP POST capability request.
 *
 * @param url Request URL.
 * @param body Request body.
 * @param timeoutMs Timeout in milliseconds.
 * @param auth Optional authentication reference.
 * @returns HTTP capability request.
 *
 * PURE: No side effects.
 */
export function createHttpPostRequest(
  url: string,
  body: unknown,
  timeoutMs: number,
  auth?: HttpCapabilityRequestAuth
): HttpCapabilityRequest {
  return {
    method: "POST",
    url,
    body,
    timeoutMs,
    ...(auth
      ? {
          auth,
        }
      : {}),
  };
}

/**
 * Creates HTTP success result.
 *
 * @param status HTTP status code.
 * @param body Parsed response body.
 * @returns HTTP success result.
 *
 * PURE: No side effects.
 */
export function createHttpSuccessResult(
  status: number,
  body: unknown,
  responseHeaders?: Readonly<Record<string, string>>
): HttpCapabilitySuccess {
  return {
    ok: true,
    status,
    body,
    ...(responseHeaders ? { responseHeaders } : {}),
  };
}

/**
 * Creates HTTP failure result.
 *
 * @param error Error message.
 * @param status Optional HTTP status code.
 * @returns HTTP failure result.
 *
 * PURE: No side effects.
 */
export function createHttpFailureResult(
  error: string,
  status?: number
): HttpCapabilityFailure {
  return {
    ok: false,
    error,
    ...(status === undefined
      ? {}
      : {
          status,
        }),
  };
}

/**
 * Determines whether a URL is an allowed
 * local development endpoint.
 *
 * PURE: No side effects.
 */
export function isAllowedLocalHttpUrl(
  url: string
): boolean {
  try {
    const parsed = new URL(url);

    return (
      parsed.protocol === "http:" &&
      (
        parsed.hostname === "localhost" ||
        parsed.hostname === "127.0.0.1" ||
        parsed.hostname === "[::1]"
      )
    );
  } catch {
    return false;
  }
}

/** Returns true for literal IP addresses that must never be outbound targets. */
export function isBlockedIpAddress(
  hostname: string
): boolean {
  const normalized =
    hostname.replace(/^\[|\]$/g, "");

  if (net.isIP(normalized) === 4) {
    const octets = normalized
      .split(".")
      .map(Number);
    const [a, b] = octets;

    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a === 169 && b === 254 ||
      a === 172 && b >= 16 && b <= 31 ||
      a === 192 && b === 168 ||
      a >= 224
    );
  }

  if (net.isIP(normalized) === 6) {
    const value = normalized.toLowerCase();
    // Extract IPv4-mapped IPv6 addresses (e.g. ::ffff:127.0.0.1 or ::ffff:7f00:0001)
    // and enforce the IPv4 private/loopback blocklist against them.
    const dottedMapped = /^(?:0*:){0,5}ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(value);
    if (dottedMapped?.[1] && net.isIP(dottedMapped[1]) === 4) {
      return isBlockedIpAddress(dottedMapped[1]);
    }
    const hexMapped = /^(?:0*:){0,5}ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(value);
    if (hexMapped?.[1] && hexMapped[2]) {
      const hi = parseInt(hexMapped[1], 16);
      const lo = parseInt(hexMapped[2], 16);
      const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      return isBlockedIpAddress(ipv4);
    }
    return (
      value === "::" ||
      value === "::1" ||
      value.startsWith("fc") ||
      value.startsWith("fd") ||
      /^fe[89ab]/.test(value) ||
      value.startsWith("ff")
    );
  }

  return false;
}

/** Reads the exact outbound host allowlist from configuration. */
export function getAllowedHttpHosts(): Set<string> {
  return new Set(
    (process.env.ARTURO_HTTP_ALLOWED_HOSTS ?? "")
      .split(",")
      .map((host) => host.trim().toLowerCase())
      .filter(Boolean)
  );
}

export type HttpHostnameResolver = (
  hostname: string
) => Promise<readonly string[]>;

/** Resolves every address for a hostname so policy is applied to the connection target. */
export async function resolveHttpHostname(
  hostname: string
): Promise<readonly string[]> {
  const records = await dns.lookup(hostname, {
    all: true,
    verbatim: true,
  });
  return records.map((record) => record.address);
}

/**
 * Why local loopback HTTP (`http://localhost` / `127.0.0.1` / `[::1]`) is
 * refused, or undefined when explicitly permitted for local development.
 * Applies the same strict safety boundaries as `trusted-host-dev`.
 *
 * PURE: Reads only the supplied values.
 */
export function refuseLoopbackHttp(
  env: NodeJS.ProcessEnv = process.env,
  facts: Pick<TrustedHostDevFacts, "offTerminalOn" | "lawPractice" | "hasLockedWork" | "hasNoAiWork"> = liveTrustedHostDevFacts(env)
): string | undefined {
  if (env.ARTURO_HTTP_ALLOW_LOOPBACK?.trim().toLowerCase() !== "true") {
    return "Local loopback HTTP is blocked by default. Set ARTURO_HTTP_ALLOW_LOOPBACK=true only for trusted local development.";
  }
  if (env.NODE_ENV?.trim().toLowerCase() === "production") {
    return "Local loopback HTTP is refused because NODE_ENV is production.";
  }
  if (facts.offTerminalOn) {
    return "Local loopback HTTP is refused because off-terminal sign-off is on.";
  }
  if (facts.lawPractice) {
    return "Local loopback HTTP is refused because a business here is a law practice.";
  }
  if (facts.hasLockedWork) {
    return "Local loopback HTTP is refused because this data folder has locked work.";
  }
  if (facts.hasNoAiWork) {
    return "Local loopback HTTP is refused because this data folder has work with \"no AI\" on.";
  }
  return undefined;
}

export type ValidatedHttpDestination =
  | { readonly ok: true; readonly pinnedAddress?: string }
  | { readonly ok: false; readonly failure: HttpCapabilityFailure };

/**
 * Resolves and validates every DNS address for an HTTPS hostname, returning a
 * pinned public IP address so the subsequent connection cannot re-resolve to a
 * private or loopback IP (DNS rebinding protection).
 */
export async function resolveValidatedHttpDestination(
  request: HttpCapabilityRequest,
  resolver: HttpHostnameResolver =
    process.env.VITEST === "true"
      ? async () => ["93.184.216.34"]
      : resolveHttpHostname
): Promise<ValidatedHttpDestination> {
  const parsed = new URL(request.url);
  if (parsed.protocol !== "https:" || net.isIP(parsed.hostname)) {
    return { ok: true };
  }

  try {
    const addresses = await resolver(parsed.hostname);
    if (
      addresses.length === 0 ||
      addresses.some((address) => isBlockedIpAddress(address))
    ) {
      return {
        ok: false,
        failure: createHttpFailureResult(
          "HTTPS destination resolves to a private or non-public address"
        ),
      };
    }
    return { ok: true, pinnedAddress: addresses[0] };
  } catch {
    return {
      ok: false,
      failure: createHttpFailureResult("HTTPS destination could not be resolved safely"),
    };
  }
}

/** Rejects DNS names that resolve to local, private, or otherwise non-public addresses. */
export async function validateHttpDestinationAddresses(
  request: HttpCapabilityRequest,
  resolver: HttpHostnameResolver =
    process.env.VITEST === "true"
      ? async () => ["93.184.216.34"]
      : resolveHttpHostname
): Promise<HttpCapabilityFailure | undefined> {
  const resolved = await resolveValidatedHttpDestination(request, resolver);
  return resolved.ok ? undefined : resolved.failure;
}

/**
 * Creates a fetch-compatible transport pinned to a pre-validated IP address
 * using a custom `lookup` callback so TLS SNI and the `Host` header stay bound
 * to `expectedHostname` without performing a second DNS lookup.
 */
export function createPinnedFetchFunction(
  pinnedAddress: string,
  expectedHostname: string
): HttpFetchFunction {
  const family = net.isIP(pinnedAddress) === 6 ? 6 : 4;
  return (url, options) =>
    new Promise<HttpFetchResponse>((resolve, reject) => {
      const parsed = new URL(url);
      if (parsed.hostname.toLowerCase() !== expectedHostname.toLowerCase()) {
        reject(new Error("Pinned fetch hostname mismatch"));
        return;
      }
      const sanitizedHeaders: Record<string, string> = {};
      for (const [headerName, headerValue] of Object.entries(options.headers ?? {})) {
        if (headerName.toLowerCase() === "host") continue;
        sanitizedHeaders[headerName] = headerValue;
      }
      sanitizedHeaders.host = parsed.host;

      const transport = parsed.protocol === "https:" ? https : http;
      const req = transport.request(
        {
          protocol: parsed.protocol,
          hostname: parsed.hostname,
          port: parsed.port || undefined,
          path: `${parsed.pathname}${parsed.search}`,
          method: options.method,
          headers: sanitizedHeaders,
          signal: options.signal,
          ...(parsed.protocol === "https:" ? { servername: parsed.hostname } : {}),
          lookup: ((_host: string, opts: unknown, cb?: unknown) => {
            const callback = (typeof opts === "function" ? opts : cb) as (
              err: NodeJS.ErrnoException | null,
              address: unknown,
              family?: number
            ) => void;
            const wantsAll =
              typeof opts === "object" &&
              opts !== null &&
              (opts as { all?: boolean }).all === true;
            if (wantsAll) {
              callback(null, [{ address: pinnedAddress, family }]);
            } else {
              callback(null, pinnedAddress, family);
            }
          }) as typeof import("node:dns").lookup,
        },
        (res) => {
          const webBody = Readable.toWeb(res) as unknown as ReadableStream<Uint8Array>;
          resolve({
            status: res.statusCode ?? 0,
            headers: {
              get(name: string): string | null {
                const raw = res.headers[name.toLowerCase()];
                if (raw === undefined) return null;
                return Array.isArray(raw) ? raw.join(", ") : raw;
              },
            },
            body: webBody,
            text: async () => {
              const reader = webBody.getReader();
              const chunks: Uint8Array[] = [];
              try {
                for (;;) {
                  const { done, value } = await reader.read();
                  if (done) break;
                  if (value) chunks.push(value);
                }
              } finally {
                reader.releaseLock();
              }
              return Buffer.concat(chunks).toString("utf8");
            },
          });
        }
      );
      req.on("error", reject);
      if (options.body) {
        req.write(options.body);
      }
      req.end();
    });
}

/**
 * Validates HTTP capability request.
 *
 * @param request HTTP capability request.
 * @returns HTTP failure result when invalid,
 * otherwise undefined.
 *
 * SIDE EFFECT: Reads process.env and local runtime state when evaluating
 * loopback HTTP or host allowlist rules.
 */
export function validateHttpCapabilityRequest(
  request: HttpCapabilityRequest
): HttpCapabilityFailure | undefined {
  if (
    request.method !== "GET" &&
    request.method !== "POST"
  ) {
    return createHttpFailureResult(
      "Unsupported HTTP method"
    );
  }

  let parsed: URL;

  try {
    parsed = new URL(request.url);
  } catch {
    return createHttpFailureResult(
      "URL is invalid"
    );
  }

  const isHttps =
    parsed.protocol === "https:";

  const isLocalHttp =
    isAllowedLocalHttpUrl(
      request.url
    );

  if (
    !isHttps &&
    !isLocalHttp
  ) {
    return createHttpFailureResult(
      "Only HTTPS or local HTTP URLs are allowed"
    );
  }

  if (isLocalHttp) {
    const loopbackRefusal = refuseLoopbackHttp();
    if (loopbackRefusal) {
      return createHttpFailureResult(loopbackRefusal);
    }
  }

  if (
    isHttps &&
    (
      parsed.hostname === "localhost" ||
      parsed.hostname.endsWith(".localhost") ||
      isBlockedIpAddress(parsed.hostname)
    )
  ) {
    return createHttpFailureResult(
      "Private and local HTTPS destinations are not allowed"
    );
  }

  if (
    isHttps &&
    !getAllowedHttpHosts().has(
      parsed.hostname.toLowerCase()
    )
  ) {
    return createHttpFailureResult(
      "HTTPS destination is not in ARTURO_HTTP_ALLOWED_HOSTS"
    );
  }

  if (
    !Number.isFinite(request.timeoutMs) || request.timeoutMs <= 0 || request.timeoutMs > 2147483647
  ) {
    return createHttpFailureResult(
      "Timeout must be greater than zero"
    );
  }

  return undefined;
}

/**
 * Safely parses HTTP response text as JSON.
 *
 * @param text Response body text.
 * @returns Parsed JSON value or failure result.
 *
 * PURE: No side effects.
 */
export function parseHttpJsonBody(
  text: string
): HttpCapabilityResult {
  try {
    return createHttpSuccessResult(
      200,
      JSON.parse(text)
    );
  } catch {
    return createHttpFailureResult(
      "Response body is not valid JSON"
    );
  }
}

/**
 * Converts fetch response into
 * HTTP capability result.
 *
 * @param status HTTP status code.
 * @param bodyText Raw response body.
 * @returns Capability result.
 *
 * PURE: No side effects.
 */
export function createHttpResultFromResponse(
  status: number,
  bodyText: string
): HttpCapabilityResult {
  if (
    status < 200 ||
    status >= 300
  ) {
    return createHttpFailureResult(
      `HTTP request failed with status ${status}`,
      status
    );
  }

  if (status === 204 || status === 205) {
    return createHttpSuccessResult(status, null);
  }
  return { ...parseHttpJsonBody(bodyText), status };
}

/**
 * Creates fetch options for HTTP request.
 *
 * Authentication is intentionally not
 * resolved here. Secret resolution belongs
 * in a dedicated runtime layer.
 *
 * @param request HTTP capability request.
 * @returns Fetch options.
 *
 * PURE: No side effects.
 */
export function createHttpFetchOptions(
  request: HttpCapabilityRequest
): {
  method: HttpMethod;
  body?: string;
  headers?: Record<string, string>;
} {
  if (
    request.method === "POST"
  ) {
    return {
      method: "POST",
      body: JSON.stringify(
        request.body ?? {}
      ),
      headers: {
        "content-type":
          "application/json",
      },
    };
  }

  return {
    method: "GET",
  };
}

/**
 * Executes HTTP capability request.
 *
 * @param request HTTP capability request.
 * @param fetchFn Fetch implementation.
 * @returns HTTP capability result.
 *
 * SIDE EFFECT:
 * Performs HTTP request through supplied fetch function.
 */
export async function executeHttpCapabilityRequest(
  request: HttpCapabilityRequest,
  fetchFn: HttpFetchFunction,
  resolver?: HttpHostnameResolver
): Promise<HttpCapabilityResult> {
  return executeBoundedHttpRequest(request, fetchFn, resolver);
}

export const MAX_HTTP_RESPONSE_BYTES = 1024 * 1024;
/** Upper hard ceiling for explicit opt-in bounded feeds (e.g. full monthly MSRC CVRF JSON). */
export const MAX_BOUNDED_HTTP_RESPONSE_BYTES = 64 * 1024 * 1024;
class HttpResponseLimitError extends Error {
  constructor(limitBytes = MAX_HTTP_RESPONSE_BYTES) {
    super(`HTTP response exceeds ${limitBytes} bytes`);
  }
}

function resolveResponseLimitBytes(requested?: number): number {
  if (typeof requested !== "number" || !Number.isFinite(requested) || requested <= 0) {
    return MAX_HTTP_RESPONSE_BYTES;
  }
  return Math.min(Math.floor(requested), MAX_BOUNDED_HTTP_RESPONSE_BYTES);
}

function cancelResponse(response: HttpFetchResponse): void {
  if (response.body) void response.body.cancel().catch(() => {});
}

/** Native fetch bodies are limited while streaming, including decompressed bytes. */
async function readBoundedResponse(
  response: HttpFetchResponse,
  signal: AbortSignal,
  limitBytes: number = MAX_HTTP_RESPONSE_BYTES
): Promise<string> {
  const length = response.headers?.get("content-length");
  if (length && Number(length) > limitBytes) {
    cancelResponse(response);
    throw new HttpResponseLimitError(limitBytes);
  }
  if (!response.body) {
    // Compatibility for injected text-only adapters. Such adapters own their
    // allocation; production fetch supplies a stream and is bounded before buffering.
    const text = await response.text();
    signal.throwIfAborted();
    if (Buffer.byteLength(text, "utf8") > limitBytes) throw new HttpResponseLimitError(limitBytes);
    return text;
  }
  const reader = response.body.getReader();
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener("abort", cancel, { once: true });
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    signal.throwIfAborted();
    for (;;) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) return Buffer.concat(chunks, bytes).toString("utf8");
      bytes += value.byteLength;
      if (bytes > limitBytes) {
        cancel();
        throw new HttpResponseLimitError(limitBytes);
      }
      chunks.push(value);
    }
  } finally {
    signal.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}

export type HttpOptionsResult =
  | { ok: true; options: ReturnType<typeof createHttpFetchOptions> }
  | { ok: false; error: string };

/** One deadline covers DNS, fetch, body consumption and any explicit retries. */
export async function executeBoundedHttpRequest(
  request: HttpCapabilityRequest,
  fetchFn: HttpFetchFunction,
  resolver?: HttpHostnameResolver,
  prepareOptions: () => HttpOptionsResult = () => ({ ok: true, options: createHttpFetchOptions(request) }),
  retryPolicy?: ApiRetryPolicy
): Promise<HttpCapabilityResult> {
  const invalid = validateHttpCapabilityRequest(request);
  if (invalid) return invalid;
  const controller = new AbortController();
  let status: number | undefined;
  let abortMessage = "HTTP request aborted";
  let resolveAbort!: (result: HttpCapabilityResult) => void;
  const aborted = new Promise<HttpCapabilityResult>(resolve => { resolveAbort = resolve; });
  const abort = () => {
    controller.abort();
    resolveAbort(createHttpFailureResult(abortMessage, status));
  };
  const timer = setTimeout(() => {
    abortMessage = `HTTP request timed out after ${request.timeoutMs}ms`;
    abort();
  }, request.timeoutMs);
  request.signal?.addEventListener("abort", abort, { once: true });
  if (request.signal?.aborted) abort();
  const execute = async (): Promise<HttpCapabilityResult> => {
    controller.signal.throwIfAborted();
    const resolvedDestination = await resolveValidatedHttpDestination(request, resolver);
    controller.signal.throwIfAborted();
    if (!resolvedDestination.ok) return resolvedDestination.failure;
    const effectiveFetch: HttpFetchFunction =
      resolvedDestination.pinnedAddress &&
      (fetchFn as unknown) === (globalThis.fetch as unknown)
        ? createPinnedFetchFunction(
            resolvedDestination.pinnedAddress,
            new URL(request.url).hostname
          )
        : fetchFn;
    const options = prepareOptions();
    if (!options.ok) return createHttpFailureResult(options.error);
    const attempt = async (): Promise<HttpCapabilityResult> => {
      controller.signal.throwIfAborted();
      status = undefined;
      const response = await effectiveFetch(request.url, { ...options.options, redirect: "manual", signal: controller.signal });
      if (controller.signal.aborted) {
        cancelResponse(response);
        controller.signal.throwIfAborted();
      }
      status = response.status;
      if (status < 200 || status >= 300 || status === 204 || status === 205) {
        cancelResponse(response);
        return createHttpResultFromResponse(status, "");
      }
      try {
        const limitBytes = resolveResponseLimitBytes(request.maxResponseBytes);
        const bodyText = await readBoundedResponse(response, controller.signal, limitBytes);
        if (request.rawText) {
          const mcpSessionId = response.headers?.get("mcp-session-id");
          const responseHeaders =
            mcpSessionId && mcpSessionId.trim().length > 0
              ? { "mcp-session-id": mcpSessionId }
              : undefined;
          return createHttpSuccessResult(status, bodyText, responseHeaders);
        }
        return createHttpResultFromResponse(status, bodyText);
      } catch (error) {
        if (error instanceof HttpResponseLimitError) return createHttpFailureResult(error.message, status);
        throw error;
      }
    };
    return retryPolicy ? await executeWithRetry(attempt, retryPolicy, controller.signal) : await attempt();
  };
  try {
    return await Promise.race([execute(), aborted]);
  } catch {
    return createHttpFailureResult(controller.signal.aborted ? abortMessage : "HTTP request failed", status);
  } finally {
    clearTimeout(timer);
    request.signal?.removeEventListener("abort", abort);
  }
}

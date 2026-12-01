/**
 * The public HTTPS hostname used in off-terminal sign-off and enrolment
 * links (off-terminal sign-off brief). No link goes out unless this is
 * https:// plus a hostname, not an IP.
 *
 * PURE: Reads only the value it is given, or process.env.
 */

import net from "node:net";

import { HOSTED_RELAY_LOOSENING_REFUSAL, isHostedRelayLooseningComplete, isHostedRelayLooseningCompleteAnywhere } from "./hostedRelayLoosening";
import { decryptingTunnelHost, resolveSignOffRoute } from "./signOffRoute";

export const PUBLIC_BASE_URL_REFUSAL =
  "PUBLIC_BASE_URL must be https:// plus a hostname, not an IP address, before any off-terminal link is sent.";

/** Said when PUBLIC_BASE_URL is on a tunnel service that decrypts (C9). */
export function decryptingTunnelRefusal(service: string): string {
  return [
    `PUBLIC_BASE_URL is on ${service}, a tunnel service that ends TLS on its own servers, so it could read every sign-off page and decision. No off-terminal link is sent.`,
    "Use your own hostname with TLS ending on this computer (docs/off-terminal-own-tunnel.md).",
  ].join("\n");
}

export type PublicBaseUrlResult =
  | { readonly ok: true; readonly baseUrl: string }
  | { readonly ok: false; readonly refused: string };

function hostnameIsIp(hostname: string): boolean {
  return net.isIP(hostname.replace(/^\[|\]$/g, "")) !== 0;
}

function isLocalHostname(hostname: string): boolean {
  const host = hostname.replace(/\.$/, "").toLowerCase();
  return host === "localhost" || host.endsWith(".localhost");
}

/**
 * Accepts only https:// plus a hostname (no IP, no localhost, no
 * credentials, no path, query or fragment). A successful value is the
 * origin, with no trailing slash.
 */
export function parsePublicBaseUrl(value: string | undefined): PublicBaseUrlResult {
  if (value === undefined || value.trim() === "") {
    return { ok: false, refused: PUBLIC_BASE_URL_REFUSAL };
  }

  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return { ok: false, refused: PUBLIC_BASE_URL_REFUSAL };
  }

  if (url.protocol !== "https:") {
    return { ok: false, refused: PUBLIC_BASE_URL_REFUSAL };
  }
  if (url.username !== "" || url.password !== "") {
    return { ok: false, refused: PUBLIC_BASE_URL_REFUSAL };
  }
  if (!url.hostname || hostnameIsIp(url.hostname) || isLocalHostname(url.hostname)) {
    return { ok: false, refused: PUBLIC_BASE_URL_REFUSAL };
  }
  if (url.search !== "" || url.hash !== "") {
    return { ok: false, refused: PUBLIC_BASE_URL_REFUSAL };
  }
  if (url.pathname !== "" && url.pathname !== "/") {
    return { ok: false, refused: PUBLIC_BASE_URL_REFUSAL };
  }
  const service = decryptingTunnelHost(url.hostname);
  if (service) {
    return { ok: false, refused: decryptingTunnelRefusal(service) };
  }

  return { ok: true, baseUrl: url.origin };
}

export function requirePublicBaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const parsed = mayIssueOffTerminalLink(env);
  if (!parsed.ok) {
    throw new Error(parsed.refused);
  }
  return parsed.baseUrl;
}

/**
 * No off-terminal link is issued unless PUBLIC_BASE_URL is a valid
 * https:// hostname, the route is allowed, and a hosted relay has a
 * completed loosening (item 28).
 */
export function mayIssueOffTerminalLink(
  env: NodeJS.ProcessEnv = process.env,
  options: { readonly enterpriseId?: string; readonly now?: number; readonly hostedRelayAllowed?: boolean } = {}
): PublicBaseUrlResult {
  // The route comes first: a hosted relay that isn't end to end is refused
  // whatever the hostname (related decisions work list C9). Env alone never
  // switches a relay on (item 35): a completed loosening is also required.
  const route = resolveSignOffRoute(env);
  if (!route.ok) return { ok: false, refused: route.refused };
  if (route.route === "hosted-relay") {
    const allowed = options.hostedRelayAllowed ?? (
      options.enterpriseId
        ? isHostedRelayLooseningComplete(options.enterpriseId, options.now)
        : isHostedRelayLooseningCompleteAnywhere(options.now)
    );
    if (!allowed) return { ok: false, refused: HOSTED_RELAY_LOOSENING_REFUSAL };
  }
  return parsePublicBaseUrl(env.PUBLIC_BASE_URL);
}

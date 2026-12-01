/**
 * How a phone reaches the off-terminal sign-off listener (related decisions
 * work list C9, decision 3, 1 Dec 2026; Kevin 11:15).
 *
 * - `own-tunnel`, the default: the business's own hostname, with TLS ending
 *   on this computer (docs/off-terminal-own-tunnel.md).
 * - `hosted-relay`, a loosening (item 28): a relay someone else runs. Env flags alone never switch it on. It must be end to
 *   end encrypted: TLS still ends on this computer and the relay only passes
 *   the encrypted bytes through, so it can't read anything. A relay mode that
 *   decrypts is refused. Arturo doesn't build or run a relay; this only
 *   decides whether a business may point its links at one.
 *
 * Arturo can't prove from inside the computer that a relay never decrypts.
 * What it can detect, it refuses: a relay not declared as passing TLS
 * through (here), a PUBLIC_BASE_URL on a known tunnel service that ends TLS
 * on its own servers (publicBaseUrl.ts), and a request that arrives carrying
 * a decrypting proxy's headers (listenerRequest.ts). The rest is in
 * THREAT_MODEL.md.
 *
 * PURE: Reads only the environment it is given.
 */

export type SignOffRoute = "own-tunnel" | "hosted-relay";

export type SignOffRouteResult =
  | { readonly ok: true; readonly route: SignOffRoute; readonly warnings: readonly string[] }
  | { readonly ok: false; readonly refused: string };

/** The one relay TLS mode Arturo accepts: the relay forwards TLS unopened. */
export const RELAY_TLS_PASSTHROUGH = "passthrough";

export const SIGN_OFF_ROUTE_UNKNOWN_REFUSAL =
  "ARTURO_SIGN_OFF_ROUTE must be own-tunnel (the default) or hosted-relay. No off-terminal link is sent until it is.";

export const RELAY_MUST_BE_END_TO_END_REFUSAL = [
  "A hosted relay must be end-to-end encrypted: TLS ends on this computer and the relay only passes the encrypted traffic through, so it can't read anything.",
  `Arturo refuses a relay that decrypts. Set ARTURO_SIGN_OFF_RELAY_TLS=${RELAY_TLS_PASSTHROUGH} only if your relay passes TLS through unopened (by SNI, with the certificate and key on this computer). No off-terminal link is sent until then.`,
].join("\n");

/** Said whenever a hosted relay is in use (loosening complete and env flags set). */
export const HOSTED_RELAY_WARNING = [
  "Off-terminal sign-off is going through a hosted relay, not your own tunnel.",
  "Even when the relay passes TLS through, whoever runs it controls the hostname it gave you (a subdomain of its own domain). It could get its own certificate for that name and read the traffic without you noticing.",
  "Use a hostname on your own domain, with a CAA record naming only the certificate authority you use, and watch Certificate Transparency logs for certificates you didn't ask for.",
].join("\n");

/**
 * The route the business chose, and whether it may be used.
 *
 * PURE: Reads only the supplied environment.
 */
export function resolveSignOffRoute(
  env: Readonly<Record<string, string | undefined>>
): SignOffRouteResult {
  const configured = env.ARTURO_SIGN_OFF_ROUTE?.trim().toLowerCase();
  if (!configured || configured === "own-tunnel") {
    return { ok: true, route: "own-tunnel", warnings: [] };
  }
  if (configured !== "hosted-relay") {
    return { ok: false, refused: SIGN_OFF_ROUTE_UNKNOWN_REFUSAL };
  }
  const tls = env.ARTURO_SIGN_OFF_RELAY_TLS?.trim().toLowerCase();
  if (tls !== RELAY_TLS_PASSTHROUGH) {
    return { ok: false, refused: RELAY_MUST_BE_END_TO_END_REFUSAL };
  }
  return { ok: true, route: "hosted-relay", warnings: [HOSTED_RELAY_WARNING] };
}

/**
 * Request headers that only a proxy which decrypted the traffic can add.
 * With TLS ending on this computer, none of them can reach the listener
 * from outside: the local proxy here doesn't add them.
 */
export const DECRYPTING_PROXY_HEADERS: readonly string[] = [
  "cf-ray",
  "cf-connecting-ip",
  "cf-visitor",
  "cf-ipcountry",
  "cdn-loop",
  "x-amz-cf-id",
  "fastly-client-ip",
  "fastly-ff",
  "akamai-origin-hop",
  "x-akamai-edgescape",
  "ngrok-skip-browser-warning",
  "x-ngrok-forwarded-for",
];

/**
 * The first decrypting-proxy header on a request, or undefined.
 *
 * PURE: Reads only the supplied header names.
 */
export function decryptingProxyHeader(
  headerNames: readonly string[] | undefined
): string | undefined {
  if (!headerNames) return undefined;
  const lower = new Set(headerNames.map((name) => name.toLowerCase()));
  return DECRYPTING_PROXY_HEADERS.find((name) => lower.has(name));
}

/**
 * Hostname suffixes of tunnel services whose quick or default modes end TLS
 * on the service's own servers, so the service can read the page and the
 * sign-off. A PUBLIC_BASE_URL on one of them is refused.
 */
export const DECRYPTING_TUNNEL_HOST_SUFFIXES: readonly string[] = [
  "trycloudflare.com",
  "ngrok.io",
  "ngrok.app",
  "ngrok.dev",
  "ngrok-free.app",
  "ngrok-free.dev",
  "loca.lt",
  "localtunnel.me",
  "serveo.net",
  "serveousercontent.com",
  "localhost.run",
  "lhr.life",
  "lhr.rocks",
  "devtunnels.ms",
  "tunnelmole.net",
  "pinggy.link",
  "pinggy.online",
  "telebit.io",
  // Not listed: ts.net (Tailscale Funnel ends TLS on this computer).
];

/**
 * The tunnel service a hostname belongs to when that service decrypts, or
 * undefined.
 *
 * PURE: No side effects.
 */
export function decryptingTunnelHost(hostname: string): string | undefined {
  const host = hostname.replace(/\.$/, "").toLowerCase();
  return DECRYPTING_TUNNEL_HOST_SUFFIXES.find((suffix) => host === suffix || host.endsWith(`.${suffix}`));
}

/**
 * One line for /off-terminal status: which route links go out on, and the
 * relay's warning or refusal.
 *
 * PURE: Reads only the supplied environment.
 */
export function formatSignOffRouteStatus(
  env: Readonly<Record<string, string | undefined>>
): string {
  const route = resolveSignOffRoute(env);
  if (!route.ok) return `Route: refused. ${route.refused}`;
  if (route.route === "own-tunnel") {
    return "Route: your own tunnel, with TLS ending on this computer (the default).";
  }
  return [`Route: a hosted relay (environment flags set), passing TLS through unopened. It also needs a completed loosening.`, ...route.warnings].join("\n");
}

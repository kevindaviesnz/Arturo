import { describe, expect, it } from "vitest";
import { decideSignOffListenerRequest, responseForDecision } from "./listenerRequest";
import { mayIssueOffTerminalLink, parsePublicBaseUrl, requirePublicBaseUrl } from "./publicBaseUrl";
import {
  decryptingTunnelHost,
  formatSignOffRouteStatus,
  HOSTED_RELAY_WARNING,
  RELAY_MUST_BE_END_TO_END_REFUSAL,
  resolveSignOffRoute,
  SIGN_OFF_ROUTE_UNKNOWN_REFUSAL,
} from "./signOffRoute";

/**
 * Related decisions work list C9 (decision 3; Kevin, 1 Dec 2026 11:15): the
 * business's own tunnel is the default; a hosted relay is opt-in, must be end
 * to end encrypted, and a relay or tunnel mode that decrypts is refused where
 * Arturo can tell.
 */
const OWN = { PUBLIC_BASE_URL: "https://sign.harbourlegal.example" };
const TOKEN = "abcdefghijklmnopqrstuvwxyz012345";

describe("the sign-off route", () => {
  it("is the business's own tunnel unless a hosted relay is chosen", () => {
    expect(resolveSignOffRoute({})).toEqual({ ok: true, route: "own-tunnel", warnings: [] });
    expect(resolveSignOffRoute({ ARTURO_SIGN_OFF_ROUTE: "own-tunnel" })).toMatchObject({ ok: true, route: "own-tunnel" });
    expect(resolveSignOffRoute({ ARTURO_SIGN_OFF_ROUTE: "somewhere" })).toEqual({ ok: false, refused: SIGN_OFF_ROUTE_UNKNOWN_REFUSAL });
  });

  it("refuses a hosted relay that isn't declared as passing TLS through unopened", () => {
    for (const tls of [undefined, "", "terminate", "edge", "reencrypt"]) {
      expect(resolveSignOffRoute({ ARTURO_SIGN_OFF_ROUTE: "hosted-relay", ARTURO_SIGN_OFF_RELAY_TLS: tls })).toEqual({ ok: false, refused: RELAY_MUST_BE_END_TO_END_REFUSAL });
    }
    expect(RELAY_MUST_BE_END_TO_END_REFUSAL).toContain("TLS ends on this computer");
  });

  it("allows an end-to-end hosted relay only with the subdomain-certificate warning", () => {
    const relay = resolveSignOffRoute({ ARTURO_SIGN_OFF_ROUTE: "hosted-relay", ARTURO_SIGN_OFF_RELAY_TLS: "passthrough" });
    expect(relay).toEqual({ ok: true, route: "hosted-relay", warnings: [HOSTED_RELAY_WARNING] });
    expect(HOSTED_RELAY_WARNING).toContain("get its own certificate for that name");
    expect(formatSignOffRouteStatus({ ARTURO_SIGN_OFF_ROUTE: "hosted-relay", ARTURO_SIGN_OFF_RELAY_TLS: "passthrough" })).toContain(HOSTED_RELAY_WARNING);
    expect(formatSignOffRouteStatus({})).toContain("your own tunnel");
    expect(formatSignOffRouteStatus({ ARTURO_SIGN_OFF_ROUTE: "hosted-relay" })).toContain("Route: refused.");
  });

  it("sends no link while the route is refused", () => {
    const decrypting = { ...OWN, ARTURO_SIGN_OFF_ROUTE: "hosted-relay", ARTURO_SIGN_OFF_RELAY_TLS: "terminate" };
    expect(mayIssueOffTerminalLink(decrypting)).toEqual({ ok: false, refused: RELAY_MUST_BE_END_TO_END_REFUSAL });
    expect(() => requirePublicBaseUrl(decrypting)).toThrow("must be end-to-end encrypted");
    expect(mayIssueOffTerminalLink(OWN)).toEqual({ ok: true, baseUrl: "https://sign.harbourlegal.example" });
  });
});

describe("tunnel services that decrypt", () => {
  it("refuses a PUBLIC_BASE_URL on a tunnel service that ends TLS on its own servers", () => {
    for (const host of ["quiet-river.trycloudflare.com", "abc.ngrok-free.app", "abc.ngrok.io", "x.loca.lt", "abc.lhr.life", "abc-8000.aue.devtunnels.ms"]) {
      const parsed = parsePublicBaseUrl(`https://${host}`);
      expect(parsed.ok, host).toBe(false);
      expect(!parsed.ok && parsed.refused, host).toContain("ends TLS on its own servers");
    }
  });

  it("leaves the business's own hostname, and look-alikes on other domains, alone", () => {
    expect(decryptingTunnelHost("sign.harbourlegal.example")).toBeUndefined();
    expect(decryptingTunnelHost("notngrok.io.example")).toBeUndefined();
    expect(decryptingTunnelHost("myngrok.io")).toBeUndefined();
    // Tailscale Funnel ends TLS on this computer.
    expect(decryptingTunnelHost("host.tail1234.ts.net")).toBeUndefined();
    expect(parsePublicBaseUrl("https://sign.harbourlegal.example")).toEqual({ ok: true, baseUrl: "https://sign.harbourlegal.example" });
  });

  it("refuses a request that arrives through a proxy that decrypted it, with the same plain 403", () => {
    const base = { remoteAddress: "127.0.0.1", method: "GET", url: `/pair/${TOKEN}`, headers: { host: "sign.harbourlegal.example" }, env: OWN };
    expect(decideSignOffListenerRequest({ ...base, headerNames: ["host", "user-agent"] })).toMatchObject({ kind: "route" });
    for (const header of ["CF-Ray", "cf-connecting-ip", "x-amz-cf-id", "fastly-client-ip", "cdn-loop"]) {
      const decision = decideSignOffListenerRequest({ ...base, headerNames: ["host", header] });
      expect(decision, header).toEqual({ kind: "reject-decrypting-proxy", header: header.toLowerCase() });
      expect(responseForDecision(decision).status).toBe(403);
    }
  });

  it("serves nothing while the route is refused", () => {
    const base = { remoteAddress: "127.0.0.1", method: "GET", url: `/pair/${TOKEN}`, headers: { host: "sign.harbourlegal.example" } };
    expect(decideSignOffListenerRequest({ ...base, env: { ...OWN, ARTURO_SIGN_OFF_ROUTE: "hosted-relay" } })).toEqual({ kind: "not-found" });
  });
});

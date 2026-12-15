import {
  describe,
  expect,
  it,
} from "vitest";

import {
  createHttpFailureResult,
  createHttpGetRequest,
  createHttpSuccessResult,
  createHttpResultFromResponse,
  parseHttpJsonBody,
  refuseLoopbackHttp,
  resolveValidatedHttpDestination,
  validateHttpCapabilityRequest,
  isAllowedLocalHttpUrl,
  validateHttpDestinationAddresses,
} from "./httpCapabilityAdapter";

describe("httpCapabilityAdapter", () => {
  it("creates GET request", () => {
    expect(
      createHttpGetRequest(
        "https://example.com/api",
        1000
      )
    ).toEqual({
      method: "GET",
      url: "https://example.com/api",
      timeoutMs: 1000,
    });
  });

  it("creates GET request with auth reference", () => {
    expect(
      createHttpGetRequest(
        "https://example.com/api",
        1000,
        {
          bearerTokenSecretName:
            "openai",
        }
      )
    ).toEqual({
      method: "GET",
      url: "https://example.com/api",
      timeoutMs: 1000,
      auth: {
        bearerTokenSecretName:
          "openai",
      },
    });
  });

  it("creates success result", () => {
    expect(
      createHttpSuccessResult(
        200,
        {
          ok: true,
        }
      )
    ).toEqual({
      ok: true,
      status: 200,
      body: {
        ok: true,
      },
    });
  });

  it("creates failure result", () => {
    expect(
      createHttpFailureResult(
        "Request failed",
        500
      )
    ).toEqual({
      ok: false,
      error: "Request failed",
      status: 500,
    });
  });

  it("accepts valid HTTPS GET request", () => {
    expect(
      validateHttpCapabilityRequest(
        createHttpGetRequest(
          "https://example.com/api",
          1000
        )
      )
    ).toBeUndefined();
  });

  it("rejects non-HTTPS URL", () => {
    expect(
      validateHttpCapabilityRequest(
        createHttpGetRequest(
          "http://example.com/api",
          1000
        )
      )
    ).toEqual({
      ok: false,
      error: "Only HTTPS or local HTTP URLs are allowed",
    });
  });

  it("does not mistake a deceptive hostname for localhost", () => {
    expect(
      isAllowedLocalHttpUrl(
        "http://localhost.attacker.example/api"
      )
    ).toBe(false);
  });

  it.each([
    "https://127.0.0.1/api",
    "https://10.0.0.1/api",
    "https://169.254.169.254/latest/meta-data",
    "https://192.168.1.2/api",
    "https://[::1]/api",
  ])("rejects private HTTPS destination %s", (url) => {
    expect(
      validateHttpCapabilityRequest(
        createHttpGetRequest(url, 1000)
      )
    ).toEqual({
      ok: false,
      error:
        "Private and local HTTPS destinations are not allowed",
    });
  });

  it("rejects invalid timeout", () => {
    expect(
      validateHttpCapabilityRequest(
        createHttpGetRequest(
          "https://example.com/api",
          0
        )
      )
    ).toEqual({
      ok: false,
      error:
        "Timeout must be greater than zero",
    });
  });

  it("rejects an allowlisted hostname that resolves to a private address", async () => {
    await expect(
      validateHttpDestinationAddresses(
        createHttpGetRequest("https://example.com/api", 1000),
        async () => ["127.0.0.1"]
      )
    ).resolves.toEqual({
      ok: false,
      error: "HTTPS destination resolves to a private or non-public address",
    });
  });

  it("accepts an allowlisted hostname only when every resolved address is public", async () => {
    await expect(
      validateHttpDestinationAddresses(
        createHttpGetRequest("https://example.com/api", 1000),
        async () => ["93.184.216.34"]
      )
    ).resolves.toBeUndefined();
  });

  it("parses JSON response body", () => {
    expect(
      parseHttpJsonBody(
        "{\"ok\":true}"
      )
    ).toEqual({
      ok: true,
      status: 200,
      body: {
        ok: true,
      },
    });
  });

  it("rejects invalid JSON response body", () => {
    expect(
      parseHttpJsonBody(
        "not-json"
      )
    ).toEqual({
      ok: false,
      error:
        "Response body is not valid JSON",
    });
  });

  it("creates success result from HTTP response", () => {
    expect(
      createHttpResultFromResponse(
        200,
        "{\"ok\":true}"
      )
    ).toEqual({
      ok: true,
      status: 200,
      body: {
        ok: true,
      },
    });
  });

  it("creates failure result from HTTP error status", () => {
    expect(
      createHttpResultFromResponse(
        500,
        "{\"error\":true}"
      )
    ).toEqual({
      ok: false,
      error:
        "HTTP request failed with status 500",
      status: 500,
    });
  });

  it("creates failure result from invalid JSON response", () => {
    expect(
      createHttpResultFromResponse(
        200,
        "not-json"
      )
    ).toEqual({
      ok: false,
      status: 200,
      error:
        "Response body is not valid JSON",
    });
  });

  it("M8: gates loopback HTTP behind trusted-host-dev style refusals and pins validated DNS IPs", async () => {
    const cleanFacts = {
      offTerminalOn: false,
      lawPractice: false,
      hasLockedWork: false,
      hasNoAiWork: false,
    };

    // Blocked by default without explicit opt-in
    expect(refuseLoopbackHttp({}, cleanFacts)).toContain("blocked by default");
    // Allowed only when explicitly opted in with clean dev facts
    expect(refuseLoopbackHttp({ ARTURO_HTTP_ALLOW_LOOPBACK: "true" }, cleanFacts)).toBeUndefined();
    // Refused in production, off-terminal, law practice, locked work, or no-AI work
    expect(
      refuseLoopbackHttp({ ARTURO_HTTP_ALLOW_LOOPBACK: "true", NODE_ENV: "production" }, cleanFacts)
    ).toContain("production");
    expect(
      refuseLoopbackHttp({ ARTURO_HTTP_ALLOW_LOOPBACK: "true" }, { ...cleanFacts, offTerminalOn: true })
    ).toContain("off-terminal");
    expect(
      refuseLoopbackHttp({ ARTURO_HTTP_ALLOW_LOOPBACK: "true" }, { ...cleanFacts, lawPractice: true })
    ).toContain("law practice");
    expect(
      refuseLoopbackHttp({ ARTURO_HTTP_ALLOW_LOOPBACK: "true" }, { ...cleanFacts, hasLockedWork: true })
    ).toContain("locked work");
    expect(
      refuseLoopbackHttp({ ARTURO_HTTP_ALLOW_LOOPBACK: "true" }, { ...cleanFacts, hasNoAiWork: true })
    ).toContain("no AI");

    // DNS pinning returns the validated public IP and rejects mixed public+private answers
    const pinned = await resolveValidatedHttpDestination(
      createHttpGetRequest("https://example.com/api", 1000),
      async () => ["93.184.216.34"]
    );
    expect(pinned).toEqual({ ok: true, pinnedAddress: "93.184.216.34" });

    const rebinding = await resolveValidatedHttpDestination(
      createHttpGetRequest("https://example.com/api", 1000),
      async () => ["93.184.216.34", "127.0.0.1"]
    );
    expect(rebinding.ok).toBe(false);

    // IPv4-mapped IPv6 addresses to loopback/metadata/private ranges must also be blocked
    const mappedLoopback = await resolveValidatedHttpDestination(
      createHttpGetRequest("https://example.com/api", 1000),
      async () => ["::ffff:127.0.0.1"]
    );
    expect(mappedLoopback.ok).toBe(false);

    const mappedMetadata = await resolveValidatedHttpDestination(
      createHttpGetRequest("https://example.com/api", 1000),
      async () => ["::ffff:169.254.169.254"]
    );
    expect(mappedMetadata.ok).toBe(false);

    const mappedHexLoopback = await resolveValidatedHttpDestination(
      createHttpGetRequest("https://example.com/api", 1000),
      async () => ["::ffff:7f00:0001"]
    );
    expect(mappedHexLoopback.ok).toBe(false);

    const mappedPublic = await resolveValidatedHttpDestination(
      createHttpGetRequest("https://example.com/api", 1000),
      async () => ["::ffff:93.184.216.34"]
    );
    expect(mappedPublic).toEqual({ ok: true, pinnedAddress: "::ffff:93.184.216.34" });
  });
});

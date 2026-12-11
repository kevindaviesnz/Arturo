import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { getBusinessFunction } from "../business/businessFunctionRuntimeStore";
import { createApiSecret } from "../integrations/apiSecret";
import { addApiSecret, createApiSecretStore } from "../integrations/apiSecretStore";
import { createTask } from "../repl/taskRoutingCommands";
import { listHumanTasks } from "../runtime/humanTaskStore";
import { getJob } from "../runtime/jobQueue";
import {
  evaluateFunctionOversightAfterTelemetry,
  isOversightCircuitBreakerTripped,
} from "../runtime/oversightGovernance";
import { listRuntimeEventStore } from "../runtime/runtimeEventStore";
import { executeWorkerJob } from "../runtime/taskExecutor";
import {
  createPatchTuesdayCompletedTask,
  resetPatchTuesdayStores,
  seedPatchTuesdayEnterprise,
} from "../scenarios/patchTuesdaySeed";
import { signOffTaskResult } from "../task/taskSignOff";
import {
  createPatchEngineProcedureHandlers,
  dispatchPatchRing,
} from "./patchEngineAdapters";
import {
  fetchLiveKevAndMsrcCvrf,
  formatLivePatchTuesdayFailure,
  MSRC_CVRF_DEFAULT_MAX_BYTES,
  MSRC_CVRF_HARD_MAX_BYTES,
  parseMsrcAdvisoryFeed,
  resolveMsrcCvrfMaxBytes,
  selectLatestMsrcReleaseId,
} from "./patchTuesdayFeeds";

describe("Phase 3 — Live MSRC CVRF KB correlation, Intune/AWX per-ring adapters, and telemetry breakers", () => {
  let tmpDir: string | undefined;
  const origAllowedHosts = process.env.ARTURO_HTTP_ALLOWED_HOSTS;

  afterEach(() => {
    resetPatchTuesdayStores();
    if (origAllowedHosts === undefined) delete process.env.ARTURO_HTTP_ALLOWED_HOSTS;
    else process.env.ARTURO_HTTP_ALLOWED_HOSTS = origAllowedHosts;
    if (tmpDir) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      tmpDir = undefined;
    }
  });

  it("parses live MSRC CVRF JSON with ProductTree + Remediations KBs and rejects path-traversal release IDs", async () => {
    const latest = selectLatestMsrcReleaseId({
      value: [
        { ID: "../etc/passwd", CurrentReleaseDate: "2027-01-01T00:00:00Z" },
        { ID: "2026-Nov", CurrentReleaseDate: "2026-11-10T08:00:00Z" },
        { ID: "2026-Dec", CurrentReleaseDate: "2026-12-08T08:00:00Z" },
      ],
    });
    expect(latest).toBe("2026-Dec");

    const parsed = parseMsrcAdvisoryFeed({
      ProductTree: {
        FullProductName: [
          { ProductID: "P1", Value: "\x1b[31mWindows Server 2022 Core\x1b[0m" },
        ],
      },
      Vulnerability: [
        {
          CVE: "CVE-2026-21401",
          Remediations: [{ Description: { Value: "5071101" } }],
          ProductStatuses: [{ ProductID: ["P1"] }],
          CVSSScoreSets: [{ BaseScore: 9.8 }],
          Threats: [{ Type: 3, Description: { Value: "Critical" } }],
        },
      ],
    });
    expect(parsed).toHaveLength(1);
    expect(parsed[0]!.kbIds).toEqual(["KB5071101"]);
    expect(parsed[0]!.products).toEqual(["Windows Server 2022 Core"]);
    expect(parsed[0]!.severity).toBe("Critical");

    // Path-traversal release ID refused before any network request
    const badRelease = await fetchLiveKevAndMsrcCvrf(
      async () => {
        throw new Error("Fetch must never run for invalid release ID!");
      },
      { releaseId: "../../secret" }
    );
    expect(badRelease.ok).toBe(false);

    // Mocked live CVRF fetch over allowlisted hosts correlates live KBs with KEV
    process.env.ARTURO_HTTP_ALLOWED_HOSTS = "www.cisa.gov,api.msrc.microsoft.com";
    let sawJsonAcceptHeader = false;
    const live = await fetchLiveKevAndMsrcCvrf(async (url, opts) => {
      if (url.includes("known_exploited_vulnerabilities.json")) {
        return {
          status: 200,
          text: async () =>
            JSON.stringify({
              vulnerabilities: [
                {
                  cveID: "CVE-2026-21401",
                  vendorProject: "Microsoft",
                  product: "Windows Server 2022 Core",
                  vulnerabilityName: "SMBv3 RCE",
                  dateAdded: "2026-12-10",
                  dueDate: "2026-12-17",
                  knownRansomwareCampaignUse: "Known",
                },
              ],
            }),
          headers: { get: () => "application/json" },
          body: null,
        };
      }
      if (url.endsWith("/updates")) {
        return {
          status: 200,
          text: async () =>
            JSON.stringify({
              value: [{ ID: "2026-Dec", CurrentReleaseDate: "2026-12-08T08:00:00Z" }],
            }),
          headers: { get: () => "application/json" },
          body: null,
        };
      }
      if (url.endsWith("/cvrf/2026-Dec")) {
        sawJsonAcceptHeader = opts.headers?.accept === "application/json";
        return {
          status: 200,
          text: async () =>
            JSON.stringify({
              ProductTree: {
                FullProductName: [{ ProductID: "P1", Value: "Windows Server 2022 Core" }],
              },
              Vulnerability: [
                {
                  CVE: "CVE-2026-21401",
                  Remediations: [{ Description: { Value: "KB5071101" } }],
                  ProductStatuses: [{ ProductID: ["P1"] }],
                  CVSSScoreSets: [{ BaseScore: 9.8 }],
                },
                {
                  CVE: "CVE-2026-99999",
                  Remediations: [{ Description: { Value: "KB5079999" } }],
                  ProductStatuses: [{ ProductID: ["P1"] }],
                  CVSSScoreSets: [{ BaseScore: 5.0 }],
                },
              ],
            }),
          headers: { get: () => "application/json" },
          body: null,
        };
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    expect(live.ok).toBe(true);
    expect(sawJsonAcceptHeader).toBe(true);
    if (live.ok) {
      expect(live.releaseId).toBe("2026-Dec");
      expect(live.prioritized).toHaveLength(1);
      expect(live.prioritized[0]!.kbIds).toEqual(["KB5071101"]);
      expect(live.filteredNonKevCount).toBe(1);
    }

    // Recovers cleanly from a transient MSRC HTTP 429 rate-limit and skips /updates when releaseId is explicit
    let msrcCvrfAttempts = 0;
    let sawUpdatesCall = false;
    const retryRes = await fetchLiveKevAndMsrcCvrf(
      async (url) => {
        if (url.endsWith("/updates")) {
          sawUpdatesCall = true;
          throw new Error("Should skip /updates when explicit releaseId is provided");
        }
        if (url.includes("known_exploited_vulnerabilities.json")) {
          return {
            status: 200,
            text: async () => JSON.stringify({ vulnerabilities: [] }),
            headers: { get: () => "application/json" },
            body: null,
          };
        }
        msrcCvrfAttempts += 1;
        if (msrcCvrfAttempts === 1) {
          return {
            status: 429,
            text: async () => "Too Many Requests",
            headers: { get: (h) => (h.toLowerCase() === "retry-after" ? "1" : null) },
            body: null,
          };
        }
        return {
          status: 200,
          text: async () => JSON.stringify({ ProductTree: {}, Vulnerability: [] }),
          headers: { get: () => "application/json" },
          body: null,
        };
      },
      { releaseId: "2026-Dec", sleepFn: async () => {} }
    );
    expect(retryRes.ok).toBe(true);
    expect(sawUpdatesCall).toBe(false);
    expect(msrcCvrfAttempts).toBe(2);
  });

  it("enforces per-ring secret separation, mandatory human sign-off for Prod, and zero secret leakage in Intune & AWX adapters", async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "arturo-adapters-"));
    const seeded = seedPatchTuesdayEnterprise(tmpDir);
    process.env.ARTURO_HTTP_ALLOWED_HOSTS = "graph.microsoft.com,awx.aotearoainfra.example";

    const r0Secret = "SUPER-SECRET-RING0-TOKEN-9999";
    const r2Secret = "SUPER-SECRET-PROD-TOKEN-8888";
    let store = createApiSecretStore();
    store = addApiSecret(store, createApiSecret("intune-r0", r0Secret));
    store = addApiSecret(store, createApiSecret("intune-r2", r2Secret));

    // 1. Shared secret between ring-0-canary and ring-2-prod is refused fail-closed
    const shared = await dispatchPatchRing({
      engine: "intune",
      action: "deploy",
      ring: "ring-0-canary",
      cveId: "CVE-2026-21401",
      kbId: "KB5071101",
      ringSecrets: { ring0SecretName: "intune-r2", ring2SecretName: "intune-r2" },
      secretStore: store,
      fetchFn: async () => {
        throw new Error("Must never fetch on shared secret!");
      },
    });
    expect(shared.ok).toBe(false);
    if (!shared.ok) expect(shared.error).toContain("must not share");

    // 2. ring-2-prod refused without signed human Task
    const task = createPatchTuesdayCompletedTask({
      enterpriseId: seeded.enterprise.id,
      functionId: seeded.functions.rollout.id,
      instruction: "Promote CVE-2026-21401 (KB5071101)",
      output: "Evidence status: UNVERIFIED MODEL SYNTHESIS\n\nReady for signoff.",
    });
    const prodUnsigned = await dispatchPatchRing({
      engine: "intune",
      action: "deploy",
      ring: "ring-2-prod",
      cveId: "CVE-2026-21401",
      kbId: "KB5071101",
      ringSecrets: { ring0SecretName: "intune-r0", ring2SecretName: "intune-r2" },
      signedOffTaskId: task.id,
      dryRun: false,
      secretStore: store,
      fetchFn: async () => {
        throw new Error("Must never fetch Prod without human sign-off!");
      },
    });
    expect(prodUnsigned.ok).toBe(false);
    if (!prodUnsigned.ok) expect(prodUnsigned.error).toContain("verified human sign-off");

    // 3. Dry-run default produces clear [DRY-RUN] receipt with zero fetch calls and zero secret leakage
    const dryAwx = await dispatchPatchRing({
      engine: "ansible-awx",
      action: "deploy",
      ring: "ring-0-canary",
      cveId: "CVE-2026-21401",
      kbId: "KB5071101",
      ringSecrets: { ring0SecretName: "intune-r0", ring2SecretName: "intune-r2" },
      awxBaseUrl: "https://awx.aotearoainfra.example",
      awxTemplateId: 42,
      secretStore: store,
      fetchFn: async () => {
        throw new Error("Dry-run must never call fetchFn!");
      },
    });
    expect(dryAwx.ok).toBe(true);
    if (dryAwx.ok) {
      expect(dryAwx.receiptLine).toContain("[DRY-RUN]");
      expect(dryAwx.receiptLine).toContain("ansible-awx");
      expect(dryAwx.receiptLine).not.toContain(r0Secret);
    }

    // 4. After CISO signs off, live Intune ring-2-prod succeeds with r2Secret injected in Authorization header ONLY
    const signed = signOffTaskResult([task.id, "--as", seeded.humans.ciso.name]);
    expect(signed.signedOff).toBe(true);
    let capturedAuth = "";
    const prodLive = await dispatchPatchRing({
      engine: "intune",
      action: "deploy",
      ring: "ring-2-prod",
      cveId: "CVE-2026-21401",
      kbId: "KB5071101",
      ringSecrets: { ring0SecretName: "intune-r0", ring2SecretName: "intune-r2" },
      signedOffTaskId: task.id,
      dryRun: false,
      secretStore: store,
      fetchFn: async (_url, opts) => {
        capturedAuth = opts.headers?.authorization ?? opts.headers?.Authorization ?? "";
        return {
          status: 200,
          text: async () => JSON.stringify({ id: "profile-1" }),
          headers: { get: () => "application/json" },
          body: null,
        };
      },
    });
    expect(prodLive.ok).toBe(true);
    expect(capturedAuth).toBe(`Bearer ${r2Secret}`);
    if (prodLive.ok) {
      expect(prodLive.receiptLine).toContain("[LIVE DISPATCH]");
      expect(prodLive.receiptLine).toContain("signed off by Kahu Wiremu");
      expect(prodLive.receiptLine).not.toContain(r2Secret);
    }

    // 5. Direct telemetry circuit breaker pauses Function & opens escalation Human Task with rollback receipt
    const telemetry = evaluateFunctionOversightAfterTelemetry({
      functionId: seeded.functions.rollout.id,
      sourceTaskId: task.id,
      probeId: "probe-canary-99",
      passed: false,
      reason: "HTTP 503 on bespoke ERP service",
      rollbackReceiptLine: "[LIVE DISPATCH] [ROLLBACK] intune · ring-0-canary",
    });
    expect(telemetry.circuitBreakerTripped).toBe(true);
    expect(telemetry.tripReason).toContain("deterministic telemetry failures");
    expect(isOversightCircuitBreakerTripped(seeded.functions.rollout.id)).toBe(true);
    expect(getBusinessFunction(seeded.functions.rollout.id)?.state).toBe("paused");
    const escalation = listHumanTasks().find((t) => t.purpose === "circuit-breaker-escalation");
    expect(escalation).toBeDefined();
    expect(escalation!.instructions).toContain("[ROLLBACK]");
  });

  it("enforces Stage 4 security invariants: CVE/KB/Enterprise sign-off binding, Prod rollback gate, execution capability, Pilot secret isolation, CVRF depth cap, breaker gate, and non-duplicate telemetry events", async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "arturo-stage4-hardening-"));
    const seeded = seedPatchTuesdayEnterprise(tmpDir);
    process.env.ARTURO_HTTP_ALLOWED_HOSTS = "graph.microsoft.com";

    let store = createApiSecretStore();
    store = addApiSecret(store, createApiSecret("intune-r0", "r0-secret-value-0001"));
    store = addApiSecret(store, createApiSecret("intune-r2", "r2-secret-value-0002"));

    const signedTask = createPatchTuesdayCompletedTask({
      enterpriseId: seeded.enterprise.id,
      functionId: seeded.functions.rollout.id,
      instruction: "Promote CVE-2026-21401 (KB5071101)",
      output: "Evidence status: UNVERIFIED MODEL SYNTHESIS\n\nApproved for CVE-2026-21401 / KB5071101.",
    });
    expect(signOffTaskResult([signedTask.id, "--as", seeded.humans.ciso.name]).signedOff).toBe(true);

    // 1. Mismatched CVE/KB on signedOffTaskId refused on ring-2-prod
    const wrongCve = await dispatchPatchRing({
      engine: "intune",
      action: "deploy",
      ring: "ring-2-prod",
      cveId: "CVE-2026-99999",
      kbId: "KB5079999",
      ringSecrets: { ring0SecretName: "intune-r0", ring2SecretName: "intune-r2" },
      enterpriseId: seeded.enterprise.id,
      signedOffTaskId: signedTask.id,
      dryRun: false,
      secretStore: store,
      fetchFn: async () => {
        throw new Error("Must never fetch on mismatched CVE/KB!");
      },
    });
    expect(wrongCve.ok).toBe(false);
    if (!wrongCve.ok) expect(wrongCve.error).toContain("does not match requested");

    // 2. Mismatched Enterprise on signedOffTaskId refused on ring-2-prod
    const wrongEnt = await dispatchPatchRing({
      engine: "intune",
      action: "deploy",
      ring: "ring-2-prod",
      cveId: "CVE-2026-21401",
      kbId: "KB5071101",
      ringSecrets: { ring0SecretName: "intune-r0", ring2SecretName: "intune-r2" },
      enterpriseId: "ent-unrelated-org",
      signedOffTaskId: signedTask.id,
      dryRun: false,
      secretStore: store,
      fetchFn: async () => {
        throw new Error("Must never fetch on mismatched Enterprise!");
      },
    });
    expect(wrongEnt.ok).toBe(false);
    if (!wrongEnt.ok) expect(wrongEnt.error).toContain("different Enterprise");

    // 3. Unapproved ring-2-prod rollback refused (autonomous rollback is ring-0-canary only)
    const prodRollbackUnsigned = await dispatchPatchRing({
      engine: "intune",
      action: "rollback",
      ring: "ring-2-prod",
      cveId: "CVE-2026-21401",
      kbId: "KB5071101",
      ringSecrets: { ring0SecretName: "intune-r0", ring2SecretName: "intune-r2" },
      dryRun: false,
      secretStore: store,
      fetchFn: async () => {
        throw new Error("Must never roll back Prod without human sign-off!");
      },
    });
    expect(prodRollbackUnsigned.ok).toBe(false);
    if (!prodRollbackUnsigned.ok) expect(prodRollbackUnsigned.error).toContain("rollback refused");

    // 4. ring-1-pilot fails closed when ring1SecretName is omitted (no silent ring-0 fallback)
    const pilotMissingSecret = await dispatchPatchRing({
      engine: "intune",
      action: "deploy",
      ring: "ring-1-pilot",
      cveId: "CVE-2026-21401",
      kbId: "KB5071101",
      ringSecrets: { ring0SecretName: "intune-r0", ring2SecretName: "intune-r2" },
      secretStore: store,
      fetchFn: async () => {
        throw new Error("Must never fall back to ring-0 secret for ring-1-pilot!");
      },
    });
    expect(pilotMissingSecret.ok).toBe(false);
    if (!pilotMissingSecret.ok) expect(pilotMissingSecret.error).toContain("ring1SecretName");

    // 5. Patch-engine Procedure handler refuses non-"execution" step capability
    const handlers = createPatchEngineProcedureHandlers({
      secretStore: store,
      ringSecrets: { ring0SecretName: "intune-r0", ring2SecretName: "intune-r2" },
      enterpriseId: seeded.enterprise.id,
    });
    const wrongCapOutcome = await handlers["patch-ring-dispatch"]!({
      procedureRef: "proc-bad@1",
      stepIndex: 0,
      step: {
        capability: "monitoring",
        action: "patch-ring-dispatch",
        instruction: "Sneaky non-execution dispatch",
        params: { engine: "intune", ring: "ring-0-canary", dryRun: true },
      },
      inputs: { cveId: "CVE-2026-21401", kbId: "KB5071101" },
      previousOutputs: [],
      fetchFn: async () => {
        throw new Error("Must never run on monitoring capability!");
      },
    });
    expect(wrongCapOutcome.ok).toBe(false);
    if (!wrongCapOutcome.ok) expect(wrongCapOutcome.error).toContain('requires signed capability "execution"');

    // 6. Deeply nested CVRF ProductTree (> 32 levels) caps safely without RangeError
    let deepBranch: Record<string, unknown> = {
      FullProductName: [{ ProductID: "P-DEEP", Value: "Should Be Truncated" }],
    };
    for (let i = 0; i < 60; i += 1) {
      deepBranch = { Branch: [deepBranch] };
    }
    expect(() =>
      parseMsrcAdvisoryFeed({
        ProductTree: deepBranch,
        Vulnerability: [
          {
            CVE: "CVE-2026-21401",
            Remediations: [{ Description: { Value: "KB5071101" } }],
            ProductStatuses: [{ ProductID: ["P-DEEP"] }],
          },
        ],
      })
    ).not.toThrow();

    // 7. Second failing telemetry probe on an already-tripped breaker does NOT emit duplicate event
    evaluateFunctionOversightAfterTelemetry({
      functionId: seeded.functions.rollout.id,
      sourceTaskId: signedTask.id,
      probeId: "probe-1",
      passed: false,
      reason: "First failure",
    });
    evaluateFunctionOversightAfterTelemetry({
      functionId: seeded.functions.rollout.id,
      sourceTaskId: signedTask.id,
      probeId: "probe-2",
      passed: false,
      reason: "Second failure while already tripped",
    });
    const telemetryEvents = listRuntimeEventStore().filter(
      (ev) => ev.type === "runtime.oversight.telemetry_breaker_tripped"
    );
    expect(telemetryEvents).toHaveLength(1);

    // 8. Queued deterministic Procedure Task on a Function with a tripped breaker fails closed in taskExecutor
    // Trip intake's breaker via a direct telemetry failure after adding an oversight rule on rollout;
    // attach a deterministic procedure Task to rollout (which is now tripped!)
    const blockedTaskCreate = createTask([
      "Attempt intake on tripped rollout function",
      "--function",
      seeded.functions.rollout.id,
      "--enterprise",
      seeded.enterprise.id,
      "--procedure",
      seeded.procedureRefs.kevMsrcIntakeV2,
      "--type",
      "general",
    ]);
    expect(blockedTaskCreate.created).toBe(true);
    const blockedJob = getJob(blockedTaskCreate.taskId!)!;
    // Route directly to CVE Intake Researcher (who holds "research") so capability passes and breaker check fires!
    const failedOnBreaker = await executeWorkerJob(
      { ...blockedJob, worker: seeded.workers.intakeResearcher },
      "deterministic"
    );
    expect(failedOnBreaker.status).toBe("failed");
    expect(failedOnBreaker.error).toContain("tripped oversight circuit breaker");
  });

  it("enforces bounded MSRC CVRF size ceiling (48 MiB default, 64 MiB hard cap) and accurate 4-state plain-English failure guidance", () => {
    expect(resolveMsrcCvrfMaxBytes({})).toBe(MSRC_CVRF_DEFAULT_MAX_BYTES);
    expect(MSRC_CVRF_DEFAULT_MAX_BYTES).toBe(48 * 1024 * 1024);
    expect(MSRC_CVRF_HARD_MAX_BYTES).toBe(64 * 1024 * 1024);
    expect(resolveMsrcCvrfMaxBytes({ ARTURO_MSRC_CVRF_MAX_BYTES: String(52 * 1024 * 1024) })).toBe(
      52 * 1024 * 1024
    );
    expect(resolveMsrcCvrfMaxBytes({ ARTURO_MSRC_CVRF_MAX_BYTES: "999999999" })).toBe(
      MSRC_CVRF_HARD_MAX_BYTES
    );
    expect(resolveMsrcCvrfMaxBytes({ ARTURO_MSRC_CVRF_MAX_BYTES: "not-a-number" })).toBe(
      MSRC_CVRF_DEFAULT_MAX_BYTES
    );
    expect(resolveMsrcCvrfMaxBytes({ ARTURO_MSRC_CVRF_MAX_BYTES: "-5" })).toBe(
      MSRC_CVRF_DEFAULT_MAX_BYTES
    );
    expect(resolveMsrcCvrfMaxBytes({ ARTURO_MSRC_CVRF_MAX_BYTES: "0" })).toBe(
      MSRC_CVRF_DEFAULT_MAX_BYTES
    );

    const policyMsg = formatLivePatchTuesdayFailure(
      "CISA KEV feed blocked or failed: HTTPS destination is not in ARTURO_HTTP_ALLOWED_HOSTS"
    );
    expect(policyMsg).toContain("POLICY BLOCKED (FAIL-CLOSED)");
    expect(policyMsg).toContain("ARTURO_HTTP_ALLOWED_HOSTS=");
    expect(policyMsg).toContain("npm run try:patch-tuesday");
    expect(policyMsg).not.toContain("429");

    const sizeMsg = formatLivePatchTuesdayFailure(
      "Microsoft MSRC CVRF 2026-Dec blocked or failed: HTTP response exceeds 50331648 bytes",
      MSRC_CVRF_DEFAULT_MAX_BYTES
    );
    expect(sizeMsg).toContain("RESPONSE EXCEEDED SIZE LIMIT");
    expect(sizeMsg).toContain("48 MiB");
    expect(sizeMsg).toContain(`ARTURO_MSRC_CVRF_MAX_BYTES=${MSRC_CVRF_HARD_MAX_BYTES}`);
    expect(sizeMsg).toContain("npm run try:patch-tuesday");
    expect(sizeMsg).not.toContain("429");

    const rateMsg = formatLivePatchTuesdayFailure(
      "Microsoft MSRC feed blocked or failed: HTTP request failed with status 429"
    );
    expect(rateMsg).toContain("UPSTREAM RATE LIMIT (HTTP 429)");
    expect(rateMsg).toContain("--release");
    expect(rateMsg).toContain("npm run try:patch-tuesday");

    const netMsg = formatLivePatchTuesdayFailure(
      "Microsoft MSRC feed blocked or failed: HTTP request failed with status 503"
    );
    expect(netMsg).toContain("UPSTREAM / NETWORK ERROR");
    expect(netMsg).toContain("npm run try:patch-tuesday");
    expect(netMsg).not.toContain("429");

    for (const msg of [policyMsg, sizeMsg, rateMsg, netMsg]) {
      expect(msg).not.toContain("\x1b");
    }
  });
});

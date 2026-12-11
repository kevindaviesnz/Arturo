import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { executeDeterministicProcedure } from "./procedureExecutor";
import { clearProcedures, listProcedureStatuses, publishProcedure } from "./procedureStore";
import { createPatchTuesdayProcedureHandlers } from "../security/patchTuesdayFeeds";
import { runtimeDb } from "../storage/runtimeDatabase";
import { handleUiCommand } from "../ui/uiCommandHandlers";
import { formatLiveGovernancePostureLines } from "../ui/uiGovernanceSummary";
import { resetPatchTuesdayStores, seedPatchTuesdayEnterprise } from "../scenarios/patchTuesdaySeed";

describe("Persisted HMAC Procedures, deterministic execution, and /procedure CLI", () => {
  let tmpDir: string | undefined;

  afterEach(() => {
    resetPatchTuesdayStores();
    clearProcedures();
    if (tmpDir) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      tmpDir = undefined;
    }
  });

  it("enforces human-only publishing, immutability, fail-closed tamper detection, and /procedure inspection", async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "arturo-proc-test-"));
    const seeded = seedPatchTuesdayEnterprise(tmpDir);

    // 1. All 3 seeded Procedures are VERIFIED in `/procedure` and `/governance`
    const listEntries = await handleUiCommand("/procedure", []);
    expect(listEntries).toHaveLength(1);
    expect(listEntries[0]!.body).toContain("3 total (3 verified)");
    expect(listEntries[0]!.body).toContain("proc-kev-msrc-intake@1 · deterministic · VERIFIED");
    expect(listEntries[0]!.body).toContain("published by Kahu Wiremu");
    expect(listEntries[0]!.body).not.toMatch(/\x1b\[/);

    const inspectEntries = await handleUiCommand("/procedure", ["inspect", "proc-kev-msrc-intake@1"]);
    expect(inspectEntries[0]!.body).toContain("Integrity:    VERIFIED (HMAC-SHA256)");
    expect(inspectEntries[0]!.body).toContain("1. kev-msrc-intake [research]");
    expect(inspectEntries[0]!.body).toContain("2. cmdb-correlate [analysis]");

    const govLines = formatLiveGovernancePostureLines().join("\n");
    expect(govLines).toContain("Procedures:        3 verified (3 deterministic");

    // 2. Task-only human and AI Workers are refused from publishing Procedures
    const opsAttempt = publishProcedure({
      enterpriseId: seeded.enterprise.id,
      publishedBy: seeded.humans.opsEngineer.name,
      document: {
        procedureId: "proc-ops-denied",
        version: 1,
        mode: "deterministic",
        requiredCapabilities: ["monitoring"],
        workflow: [{ capability: "monitoring", instruction: "Attempted publish." }],
      },
    });
    expect(opsAttempt.ok).toBe(false);

    const aiAttempt = publishProcedure({
      enterpriseId: seeded.enterprise.id,
      publishedBy: seeded.workers.ringOperator,
      document: {
        procedureId: "proc-ai-denied",
        version: 1,
        mode: "deterministic",
        requiredCapabilities: ["monitoring"],
        workflow: [{ capability: "monitoring", instruction: "Attempted AI publish." }],
      },
    });
    expect(aiAttempt.ok).toBe(false);

    // 3. Version immutability prevents overwriting @1
    const duplicate = publishProcedure({
      enterpriseId: seeded.enterprise.id,
      publishedBy: seeded.humans.ciso.name,
      document: {
        procedureId: "proc-kev-msrc-intake",
        version: 1,
        mode: "deterministic",
        requiredCapabilities: ["research"],
        workflow: [{ capability: "research", instruction: "Overwrite attempt." }],
      },
    });
    expect(duplicate.ok).toBe(false);
    if (!duplicate.ok) expect(duplicate.reason).toContain("already exists");

    // 4. Deterministic executor refuses raw shell-execute Procedures even if signed
    const shellPub = publishProcedure({
      enterpriseId: seeded.enterprise.id,
      publishedBy: seeded.humans.ciso.name,
      document: {
        procedureId: "proc-shell-forbidden",
        version: 1,
        mode: "deterministic",
        requiredCapabilities: ["shell-execute"],
        workflow: [{ capability: "shell-execute", instruction: "rm -rf /" }],
      },
    });
    expect(shellPub.ok).toBe(true);
    const shellExec = await executeDeterministicProcedure({
      procedureRef: "proc-shell-forbidden@1",
      workerCapabilities: ["shell-execute"],
    });
    expect(shellExec.ok).toBe(false);
    expect(shellExec.failureReason).toContain("disallowed raw shell");
    expect(shellExec.steps).toHaveLength(0);

    // 5. Tampering in SQLite is flagged in /procedure, /procedure inspect, and /governance (withholding untrusted fields)
    const raw = runtimeDb
      .prepare("SELECT record_json FROM procedures WHERE procedure_ref = ?")
      .get("proc-kev-msrc-intake@1") as { record_json: string };
    const tampered = {
      ...(JSON.parse(raw.record_json) as Record<string, unknown>),
      document: {
        ...(JSON.parse(raw.record_json) as { document: Record<string, unknown> }).document,
        publishedBy: "Mallory-Spoofed",
      },
    };
    runtimeDb
      .prepare("UPDATE procedures SET record_json = ? WHERE procedure_ref = ?")
      .run(JSON.stringify(tampered), "proc-kev-msrc-intake@1");

    expect(
      listProcedureStatuses().find((s) => s.reference === "proc-kev-msrc-intake@1")?.verified
    ).toBe(false);

    const tamperedList = await handleUiCommand("/procedure", []);
    expect(tamperedList[0]!.body).toContain("TAMPERED (FAILED HMAC INTEGRITY)");
    expect(tamperedList[0]!.body).not.toContain("Mallory-Spoofed");

    const tamperedInspect = await handleUiCommand("/procedure", [
      "inspect",
      "proc-kev-msrc-intake@1",
    ]);
    expect(tamperedInspect[0]!.body).toContain("TAMPERED (FAILED HMAC INTEGRITY)");
    expect(tamperedInspect[0]!.body).not.toContain("Mallory-Spoofed");

    const tamperedGov = formatLiveGovernancePostureLines().join("\n");
    expect(tamperedGov).toContain("1 TAMPERED");
  });

  it("fails closed without crashing on malformed JSON corruption and enforces http.get & signed-mode trust boundaries", async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "arturo-proc-hardening-"));
    const seeded = seedPatchTuesdayEnterprise(tmpDir);

    // 1. Corrupting procedures.record_json into malformed JSON must fail closed, never crash /procedure or /governance
    runtimeDb
      .prepare("UPDATE procedures SET record_json = ? WHERE procedure_ref = ?")
      .run("{corrupted-json", "proc-ring0-canary-check@1");

    const listEntries = await handleUiCommand("/procedure", []);
    expect(listEntries[0]!.body).toContain("proc-ring0-canary-check@1 · TAMPERED (FAILED HMAC INTEGRITY)");

    const inspectEntries = await handleUiCommand("/procedure", ["inspect", "proc-ring0-canary-check@1"]);
    expect(inspectEntries[0]!.body).toContain("TAMPERED (FAILED HMAC INTEGRITY)");

    const govLines = formatLiveGovernancePostureLines().join("\n");
    expect(govLines).toContain("1 TAMPERED");

    const corruptedExec = await executeDeterministicProcedure({
      procedureRef: "proc-ring0-canary-check@1",
      workerCapabilities: ["monitoring"],
    });
    expect(corruptedExec.ok).toBe(false);
    expect(corruptedExec.steps).toHaveLength(0);

    // 2. Built-in http.get refuses mutable caller inputs.url and refuses non-web step capability
    const noUrlPub = publishProcedure({
      enterpriseId: seeded.enterprise.id,
      publishedBy: seeded.humans.ciso.name,
      document: {
        procedureId: "proc-http-no-signed-url",
        version: 1,
        mode: "deterministic",
        requiredCapabilities: ["web"],
        workflow: [{ capability: "web", action: "http.get", instruction: "Missing signed url." }],
      },
    });
    expect(noUrlPub.ok).toBe(true);
    const noUrlExec = await executeDeterministicProcedure({
      procedureRef: "proc-http-no-signed-url@1",
      workerCapabilities: ["web"],
      inputs: { url: "https://example.com/injected" },
      fetchFn: async () => {
        throw new Error("Fetch must never be called with unsigned inputs.url!");
      },
    });
    expect(noUrlExec.ok).toBe(false);
    expect(noUrlExec.failureReason).toContain("HMAC-signed params.url");

    const wrongCapPub = publishProcedure({
      enterpriseId: seeded.enterprise.id,
      publishedBy: seeded.humans.ciso.name,
      document: {
        procedureId: "proc-http-wrong-cap",
        version: 1,
        mode: "deterministic",
        requiredCapabilities: ["monitoring"],
        workflow: [
          {
            capability: "monitoring",
            action: "http.get",
            instruction: "Wrong capability for http.get.",
            params: { url: "https://example.com/feed" },
          },
        ],
      },
    });
    expect(wrongCapPub.ok).toBe(true);
    const wrongCapExec = await executeDeterministicProcedure({
      procedureRef: "proc-http-wrong-cap@1",
      workerCapabilities: ["monitoring"],
      fetchFn: async () => {
        throw new Error("Fetch must never run without web capability!");
      },
    });
    expect(wrongCapExec.ok).toBe(false);
    expect(wrongCapExec.failureReason).toContain('requires capability "web"');

    // 3. Signed params.mode="offline" cannot be overridden by caller config.mode="live"
    const liveConfigHandlers = createPatchTuesdayProcedureHandlers({
      enterpriseId: seeded.enterprise.id,
      evidenceDir: tmpDir,
      createdBy: seeded.workers.intakeResearcher,
      mode: "live",
    });
    const offlineReceipt = await executeDeterministicProcedure({
      procedureRef: "proc-kev-msrc-intake@1",
      workerCapabilities: ["research", "analysis"],
      handlers: liveConfigHandlers,
      fetchFn: async () => {
        throw new Error("Signed offline procedure must not hit live network!");
      },
    });
    expect(offlineReceipt.ok).toBe(true);
    expect((offlineReceipt.steps[0]!.output as { mode: string }).mode).toBe("offline");
  });

  it("loads persisted Workers and HMAC-signed Procedures cleanly on cold boot in a fresh Node process", () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "arturo-cold-boot-"));
    const cliDir = path.resolve(__dirname, "../..");
    const tsNodeBin = path.join(cliDir, "node_modules", ".bin", "ts-node");

    // Step 1: Seed persisted on-disk SQLite DB in subprocess 1
    execFileSync(
      tsNodeBin,
      [
        "-e",
        `
        import path from "node:path";
        import { seedPatchTuesdayEnterprise } from "./src/scenarios/patchTuesdaySeed";
        seedPatchTuesdayEnterprise(path.join(process.env.ARTURO_DATA_DIRECTORY!, "fixtures"));
        `,
      ],
      {
        cwd: cliDir,
        env: {
          ...process.env,
          NODE_ENV: "development",
          VITEST: "",
          ARTURO_DATA_DIRECTORY: tmpDir,
          ARTURO_RUNTIME_DATABASE_PATH: "",
        },
        stdio: "pipe",
      }
    );

    // Step 2: Cold-boot a completely fresh Node process against that persisted SQLite DB
    const stdout = execFileSync(
      tsNodeBin,
      [
        "-e",
        `
        import { listWorkers } from "./src/control/workers";
        import { listProcedureStatuses } from "./src/procedures/procedureStore";
        const workers = listWorkers();
        const procs = listProcedureStatuses();
        console.log(JSON.stringify({
          workerCount: workers.length,
          procCount: procs.length,
          allVerified: procs.every((p) => p.verified),
        }));
        `,
      ],
      {
        cwd: cliDir,
        env: {
          ...process.env,
          NODE_ENV: "development",
          VITEST: "",
          ARTURO_DATA_DIRECTORY: tmpDir,
          ARTURO_RUNTIME_DATABASE_PATH: "",
        },
        encoding: "utf8",
      }
    );

    const parsed = JSON.parse(stdout.trim()) as {
      workerCount: number;
      procCount: number;
      allVerified: boolean;
    };
    expect(parsed.workerCount).toBe(8);
    expect(parsed.procCount).toBe(3);
    expect(parsed.allVerified).toBe(true);
  }, 30_000);
});

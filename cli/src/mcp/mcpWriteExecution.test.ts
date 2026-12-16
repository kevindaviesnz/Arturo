import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setUpBusiness } from "../clients/clientCommands";
import { clearWorkers, createHumanWorker, registerAiWorker } from "../control/workers";
import { clearEnterprises, listEnterprises } from "../enterprise/enterpriseStore";
import { clearSignIn } from "../identity/companySignIn";
import {
  clearPersonSigningKeys,
  enrollPersonSigningKey,
  unlockPersonSigningKey,
} from "../identity/personSigningKeys";
import type { HttpFetchFunction } from "../integrations/httpCapabilityAdapter";
import { executeDeterministicProcedure } from "../procedures/procedureExecutor";
import { clearProcedures, publishProcedure } from "../procedures/procedureStore";
import { clearApprovalChains } from "../runtime/approvalChainStore";
import { approveJobInChain, createJobApprovalChain } from "../runtime/approvalRuntime";
import { evaluateJobGovernance } from "../runtime/jobGovernance";
import { clearJobs, enqueueJob, getJob, replaceJob } from "../runtime/jobQueue";
import { clearRuntimeEventStore } from "../runtime/runtimeEventStore";
import { clearPersistedMcpWriteExecutions, listMcpWriteExecutionsForJob } from "../storage/mcpWriteExecutionRepository";
import { runtimeDb } from "../storage/runtimeDatabase";
import { formatLiveGovernancePostureLines } from "../ui/uiGovernanceSummary";
import { handleMcpCommand } from "../ui/uiMcpCommand";
import { callPinnedMcpTool, callPinnedMcpWriteTool } from "./mcpHttpClient";
import { clearMcpServers, enrollMcpServer, pinMcpServerTools } from "./mcpRegistry";
import type { McpToolDescriptor } from "./mcpToolPinning";

const publicResolver = async () => ["93.184.216.34"];

function resetAll(): void {
  clearPersistedMcpWriteExecutions();
  clearMcpServers();
  clearProcedures();
  clearApprovalChains();
  clearJobs();
  clearPersonSigningKeys();
  clearRuntimeEventStore();
  clearSignIn();
  clearWorkers();
  clearEnterprises();
  runtimeDb.prepare("DELETE FROM enterprise_worker_memberships").run();
  runtimeDb.prepare("DELETE FROM enterprise_user_memberships").run();
}

describe("v0.9.0 Governed MCP Phase 2 — Consequential Write Tools", () => {
  beforeEach(resetAll);
  afterEach(resetAll);

  it("enforces single-tool write pinning, read-only isolation, H1+H2 approval gate, atomic idempotency, and tamper refusal", async () => {
    expect(
      setUpBusiness(["Harbour Legal", "--owner", "Principal Lawyer", "--about", "Commercial law."]).created
    ).toBe(true);
    const enterpriseId = listEnterprises()[0]!.id;
    createHumanWorker("Principal Lawyer");
    registerAiWorker("Ops Runner", "operator");

    // Enrol & unlock H2 personal Ed25519 key for Principal Lawyer.
    const enrolledKey = enrollPersonSigningKey({
      enterpriseId,
      personName: "Principal Lawyer",
      password: "WriteKeyPassword-2026!",
      confirmedBy: "Principal Lawyer",
    });
    expect(enrolledKey.ok).toBe(true);
    if (!enrolledKey.ok) throw new Error(enrolledKey.reason);
    expect(
      unlockPersonSigningKey({
        enterpriseId,
        personName: "Principal Lawyer",
        password: "WriteKeyPassword-2026!",
      }).ok
    ).toBe(true);

    expect(
      enrollMcpServer({
        enterpriseId,
        name: "ticketing",
        url: "https://example.com/mcp",
        updatedBy: "Principal Lawyer",
      }).ok
    ).toBe(true);

    const readTool: McpToolDescriptor = {
      name: "get_ticket",
      description: "Read one support ticket.",
      annotations: { readOnlyHint: true },
    };
    const writeTool: McpToolDescriptor = {
      name: "create_ticket",
      description: "Create one new support ticket.",
      inputSchema: { type: "object", properties: { title: { type: "string" } }, required: ["title"] },
      annotations: { readOnlyHint: false, destructiveHint: false },
    };
    const destructiveTool: McpToolDescriptor = {
      name: "delete_ticket",
      description: "Permanently delete a support ticket.",
      annotations: { readOnlyHint: false, destructiveHint: true },
    };

    const callSpy = vi.fn();
    let seenIdempotencyHeader: string | undefined;
    let liveTools: McpToolDescriptor[] = [readTool, writeTool, destructiveTool];
    const stubFetch: HttpFetchFunction = async (_url, options) => {
      const req = JSON.parse(options.body ?? "{}") as {
        id?: string;
        method?: string;
        params?: { name?: string; arguments?: unknown };
      };
      if (req.method === "initialize") {
        return { status: 200, text: async () => JSON.stringify({ jsonrpc: "2.0", id: req.id, result: {} }) };
      }
      if (req.method === "tools/list") {
        return { status: 200, text: async () => JSON.stringify({ jsonrpc: "2.0", id: req.id, result: { tools: liveTools } }) };
      }
      seenIdempotencyHeader = options.headers?.["X-Idempotency-Key"];
      callSpy(req.params?.name, req.params?.arguments);
      return {
        status: 200,
        text: async () =>
          JSON.stringify({
            jsonrpc: "2.0",
            id: req.id,
            result: { content: [{ type: "text", text: "Created ticket #401" }] },
          }),
      };
    };

    // 1. UI & domain refuse bulk --allow-write without --tool, and refuse destructive without --allow-destructive.
    const bulkRefused = await handleMcpCommand(["pin", "ticketing", "--allow-write"], {
      fetchFn: stubFetch,
      resolver: publicResolver,
    });
    expect(bulkRefused[0]?.label).toContain("[BLOCKED]");
    expect(bulkRefused[0]?.body).toContain("one at a time");

    // Lock read-only tool first, then single write tool via `/mcp pin --tool --allow-write`.
    expect(
      (await handleMcpCommand(["pin", "ticketing"], { fetchFn: stubFetch, resolver: publicResolver }))[0]?.label
    ).toBe("External tools locked");

    const destructiveRefused = await handleMcpCommand(
      ["pin", "ticketing", "--tool", "delete_ticket", "--allow-write"],
      { fetchFn: stubFetch, resolver: publicResolver }
    );
    expect(destructiveRefused[0]?.label).toContain("[BLOCKED]");
    expect(destructiveRefused[0]?.body).toContain("--allow-destructive");

    const writePinned = await handleMcpCommand(
      ["pin", "ticketing", "--tool", "create_ticket", "--allow-write"],
      { fetchFn: stubFetch, resolver: publicResolver }
    );
    expect(writePinned[0]?.body).toContain("locked 1 WRITE tool");

    // Inspect & /governance show unmistakable read-only vs. write labels.
    const inspected = await handleMcpCommand(["inspect", "ticketing"]);
    expect(inspected[0]?.body).toContain("get_ticket [read-only]");
    expect(inspected[0]?.body).toContain("create_ticket [WRITE — requires /approve]");
    expect(formatLiveGovernancePostureLines().join("\n")).toContain("1 read-only · 1 write tool");

    // 2. Read-only `callPinnedMcpTool` refuses write-pinned tools.
    const readPathBlocked = await callPinnedMcpTool({
      enterpriseId,
      serverName: "ticketing",
      toolName: "create_ticket",
      fetchFn: stubFetch,
      resolver: publicResolver,
    });
    expect(readPathBlocked.ok).toBe(false);
    if (!readPathBlocked.ok) expect(readPathBlocked.error).toContain("WRITE tool");

    // 3. Publish deterministic Procedure with `mcp.write` step.
    const published = publishProcedure({
      enterpriseId,
      publishedBy: "Principal Lawyer",
      document: {
        procedureId: "proc-create-ticket",
        version: 1,
        mode: "deterministic",
        requiredCapabilities: ["web", "execution"],
        workflow: [
          {
            capability: "execution",
            action: "mcp.write",
            instruction: "Create one support ticket via locked MCP write tool.",
            params: {
              server: "ticketing",
              tool: "create_ticket",
              arguments: { title: "Follow up on CVE-2026-21401" },
              requirePersonalKey: true,
            },
          },
        ],
      },
    });
    expect(published.ok).toBe(true);

    // 4. Governance engine deterministically requires human approval for any Job using an mcp.write Procedure.
    const job = enqueueJob(
      "Create support ticket for CVE-2026-21401 follow-up.",
      "Ops Runner",
      {
        enterpriseId,
        procedureRef: "proc-create-ticket@1",
        requiredCapabilities: ["web", "execution"],
      }
    );
    const govDecision = evaluateJobGovernance(job);
    expect(govDecision?.effect).toBe("require-approval");
    expect(govDecision?.matchedRuleId).toBe("mcp-write-approval");

    // 5. Unapproved Job fails closed before sending anything.
    createJobApprovalChain(job.id, 1);
    const unapprovedReceipt = await executeDeterministicProcedure({
      procedureRef: "proc-create-ticket@1",
      workerCapabilities: ["web", "execution"],
      approvedJobId: job.id,
      fetchFn: stubFetch,
      resolver: publicResolver,
    });
    expect(unapprovedReceipt.ok).toBe(false);
    expect(unapprovedReceipt.failureReason).toContain("verified human go-ahead");
    expect(callSpy).not.toHaveBeenCalled();

    // 6. Approve Job with H1 jobContentHash + H2 Ed25519 co-signature -> executes once!
    approveJobInChain(job.id, "Principal Lawyer");
    const okReceipt = await executeDeterministicProcedure({
      procedureRef: "proc-create-ticket@1",
      workerCapabilities: ["web", "execution"],
      approvedJobId: job.id,
      fetchFn: stubFetch,
      resolver: publicResolver,
    });
    expect(okReceipt.ok).toBe(true);
    expect(callSpy).toHaveBeenCalledTimes(1);
    expect(seenIdempotencyHeader).toMatch(/^[a-f0-9]{64}$/);
    const evidence = okReceipt.finalOutput as {
      approvedBy: string;
      personalKeyId?: string;
      verified: boolean;
      idempotencyKey: string;
    };
    expect(evidence.approvedBy).toBe("Principal Lawyer");
    expect(evidence.personalKeyId).toBe(enrolledKey.record.keyId);
    expect(evidence.verified).toBe(false);
    expect(listMcpWriteExecutionsForJob(job.id)).toHaveLength(1);

    // 7. Replaying/retrying the exact same approved Job fails closed via atomic SQLite idempotency
    //    (even if a caller tries supplying a different custom idempotencyKey!).
    const dupReceipt = await executeDeterministicProcedure({
      procedureRef: "proc-create-ticket@1",
      workerCapabilities: ["web", "execution"],
      approvedJobId: job.id,
      fetchFn: stubFetch,
      resolver: publicResolver,
    });
    expect(dupReceipt.ok).toBe(false);
    expect(dupReceipt.failureReason).toContain("already ran");
    expect(callSpy).toHaveBeenCalledTimes(1);

    const customKeyReplay = await callPinnedMcpWriteTool({
      enterpriseId,
      jobId: job.id,
      procedureRef: "proc-create-ticket@1",
      stepIndex: 0,
      serverName: "ticketing",
      toolName: "create_ticket",
      idempotencyKey: "brand-new-custom-key-attempt",
      verifyLivePin: false,
      fetchFn: stubFetch,
      resolver: publicResolver,
    });
    expect(customKeyReplay.ok).toBe(false);
    if (!customKeyReplay.ok) expect(customKeyReplay.error).toContain("already ran");
    expect(callSpy).toHaveBeenCalledTimes(1);

    // Omitting procedureRef on a Procedure-bound Job fails closed!
    const missingProcRef = await callPinnedMcpWriteTool({
      enterpriseId,
      jobId: job.id,
      serverName: "ticketing",
      toolName: "create_ticket",
      verifyLivePin: false,
      fetchFn: stubFetch,
      resolver: publicResolver,
    });
    expect(missingProcRef.ok).toBe(false);
    if (!missingProcRef.ok) expect(missingProcRef.error).toContain("Procedure binding mismatch");

    // Unscoped Job without enterpriseId fails closed!
    const unscopedJob = enqueueJob("Unscoped write attempt.", "Ops Runner");
    createJobApprovalChain(unscopedJob.id, 1);
    approveJobInChain(unscopedJob.id, "Principal Lawyer");
    const unscopedBlocked = await callPinnedMcpWriteTool({
      enterpriseId,
      jobId: unscopedJob.id,
      serverName: "ticketing",
      toolName: "create_ticket",
      verifyLivePin: false,
      fetchFn: stubFetch,
      resolver: publicResolver,
    });
    expect(unscopedBlocked.ok).toBe(false);
    if (!unscopedBlocked.ok) expect(unscopedBlocked.error).toContain("not bound to business");

    // 8. Tampering with a fresh approved Job's task after /approve invalidates jobContentHash -> blocked!
    const job2 = enqueueJob("Create normal ticket.", "Ops Runner", {
      enterpriseId,
      procedureRef: "proc-create-ticket@1",
      requiredCapabilities: ["web", "execution"],
    });
    createJobApprovalChain(job2.id, 1);
    approveJobInChain(job2.id, "Principal Lawyer");
    replaceJob({ ...getJob(job2.id)!, task: "TAMPERED: Create forged wire transfer ticket." });

    const tamperedRun = await callPinnedMcpWriteTool({
      enterpriseId,
      jobId: job2.id,
      procedureRef: "proc-create-ticket@1",
      serverName: "ticketing",
      toolName: "create_ticket",
      arguments: { title: "Tampered" },
      fetchFn: stubFetch,
      resolver: publicResolver,
    });
    expect(tamperedRun.ok).toBe(false);
    if (!tamperedRun.ok) expect(tamperedRun.error).toContain("status: rejected");
    expect(callSpy).toHaveBeenCalledTimes(1);

    // 9. Rug-pull mutation on a fresh approved Job fails closed BEFORE idempotency reservation or tools/call!
    const job3 = enqueueJob("Create third ticket.", "Ops Runner", {
      enterpriseId,
      procedureRef: "proc-create-ticket@1",
      requiredCapabilities: ["web", "execution"],
    });
    createJobApprovalChain(job3.id, 1);
    approveJobInChain(job3.id, "Principal Lawyer");
    liveTools = [
      readTool,
      { ...writeTool, annotations: { readOnlyHint: false, destructiveHint: true } },
    ];
    const drifted = await callPinnedMcpWriteTool({
      enterpriseId,
      jobId: job3.id,
      procedureRef: "proc-create-ticket@1",
      serverName: "ticketing",
      toolName: "create_ticket",
      arguments: { title: "Third" },
      fetchFn: stubFetch,
      resolver: publicResolver,
    });
    expect(drifted.ok).toBe(false);
    if (!drifted.ok) expect(drifted.error).toContain("[ALERT]");
    expect(listMcpWriteExecutionsForJob(job3.id)).toHaveLength(0);
    expect(callSpy).toHaveBeenCalledTimes(1);
  });

  it("refuses requirePersonalKey: true when approval has no personal Ed25519 co-signature", async () => {
    expect(
      setUpBusiness(["Harbour Legal", "--owner", "Principal Lawyer", "--about", "Commercial law."]).created
    ).toBe(true);
    const enterpriseId = listEnterprises()[0]!.id;
    createHumanWorker("Principal Lawyer");
    registerAiWorker("Ops Runner", "operator");

    expect(
      enrollMcpServer({
        enterpriseId,
        name: "ticketing",
        url: "https://example.com/mcp",
        updatedBy: "Principal Lawyer",
      }).ok
    ).toBe(true);
    const writeTool: McpToolDescriptor = {
      name: "create_ticket",
      description: "Create ticket.",
      annotations: { readOnlyHint: false },
    };
    expect(
      pinMcpServerTools({
        enterpriseId,
        serverName: "ticketing",
        tools: [writeTool],
        pinnedBy: "Principal Lawyer",
        allowWrite: true,
      }).ok
    ).toBe(true);

    // Approve WITHOUT enrolling any personal Ed25519 key.
    const job = enqueueJob("Create ticket.", "Ops Runner", { enterpriseId });
    createJobApprovalChain(job.id, 1);
    approveJobInChain(job.id, "Principal Lawyer");

    const blocked = await callPinnedMcpWriteTool({
      enterpriseId,
      jobId: job.id,
      serverName: "ticketing",
      toolName: "create_ticket",
      requirePersonalKey: true,
      verifyLivePin: false,
    });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.error).toContain("personal signing key co-signature");
    }
  });
});

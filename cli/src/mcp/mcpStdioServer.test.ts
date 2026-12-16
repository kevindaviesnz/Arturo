import { PassThrough } from "node:stream";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createEnterpriseFunction } from "../business/businessFunctionCreation";
import { clearBusinessFunctionDefinitions } from "../business/businessFunctionDefinitionStore";
import { clearBusinessFunctions } from "../business/businessFunctionRuntimeStore";
import { setUpBusiness } from "../clients/clientCommands";
import { clearWorkers, registerAiWorker } from "../control/workers";
import { clearEnterprises, listEnterprises } from "../enterprise/enterpriseStore";
import { clearSignIn } from "../identity/companySignIn";
import { clearApprovalChains } from "../runtime/approvalChainStore";
import { clearJobs, getJob } from "../runtime/jobQueue";
import { clearRuntimeEventStore } from "../runtime/runtimeEventStore";
import { clearStaffingAssignments, saveStaffingAssignment } from "../staffing/staffingStore";
import { runtimeDb } from "../storage/runtimeDatabase";
import {
  ARTURO_MCP_SERVER_TOOLS,
  handleMcpServerRequest,
  handleMcpStdioLine,
  MAX_STDIO_LINE_BYTES,
  startMcpStdioServer,
} from "./mcpStdioServer";

function resetAll(): void {
  clearJobs();
  clearApprovalChains();
  clearStaffingAssignments();
  clearBusinessFunctions();
  clearBusinessFunctionDefinitions();
  clearRuntimeEventStore();
  clearSignIn();
  clearWorkers();
  clearEnterprises();
  runtimeDb.prepare("DELETE FROM enterprise_worker_memberships").run();
  runtimeDb.prepare("DELETE FROM enterprise_user_memberships").run();
}

describe("mcpStdioServer — local governed MCP firewall", () => {
  beforeEach(resetAll);
  afterEach(resetAll);

  it("handles initialize, ping, tools/list, read-only tools, and strictly blocks approval/mutation tools", () => {
    expect(
      setUpBusiness(["Harbour Legal", "--owner", "Principal Lawyer", "--about", "Commercial law."]).created
    ).toBe(true);

    const init = handleMcpServerRequest({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} });
    expect(init && "result" in init).toBe(true);

    // Notifications return null (no stdout emission).
    expect(
      handleMcpServerRequest({ jsonrpc: "2.0", method: "notifications/initialized" })
    ).toBeNull();

    const listed = handleMcpServerRequest({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
    expect(listed && "result" in listed).toBe(true);
    const toolNames = ARTURO_MCP_SERVER_TOOLS.map((t) => t.name);
    expect(toolNames).toEqual([
      "arturo_overview",
      "arturo_list_tasks",
      "arturo_inspect_task",
      "arturo_list_files",
      "arturo_governance_status",
      "arturo_submit_task",
    ]);

    // Governance firewall: forbidden tools do NOT exist and return JSON-RPC error -32602.
    for (const forbidden of [
      "arturo_approve",
      "arturo_signoff",
      "arturo_reset",
      "arturo_budget_set",
      "arturo_mcp_add",
    ]) {
      const res = handleMcpServerRequest({
        jsonrpc: "2.0",
        id: 99,
        method: "tools/call",
        params: { name: forbidden, arguments: {} },
      });
      expect(res && "error" in res).toBe(true);
      if (res && "error" in res) {
        expect(res.error.code).toBe(-32602);
        expect(res.error.message).toContain("terminal/owner only");
      }
    }

    // Read-only overview and governance tools succeed cleanly.
    const overview = handleMcpServerRequest({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "arturo_overview", arguments: {} },
    });
    expect(overview && "result" in overview).toBe(true);
    if (overview && "result" in overview) {
      const content = (overview.result as { content: { text: string }[] }).content;
      expect(content[0]?.text).toContain("Harbour Legal");
    }

    const gov = handleMcpServerRequest({
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: { name: "arturo_governance_status", arguments: {} },
    });
    expect(gov && "result" in gov).toBe(true);
    if (gov && "result" in gov) {
      const content = (gov.result as { content: { text: string }[] }).content;
      expect(content[0]?.text).toContain("MCP tools:");
    }
  });

  it("submits bounded Tasks via canonical createTask and never bypasses human go-ahead", () => {
    expect(
      setUpBusiness(["Harbour Legal", "--owner", "Principal Lawyer", "--about", "Commercial law."]).created
    ).toBe(true);
    const enterprise = listEnterprises()[0]!;
    const fnRes = createEnterpriseFunction({
      enterprise,
      label: "Client Intake",
      objective: "Triage incoming enquiries cleanly.",
    });
    expect(fnRes.created).toBe(true);
    if (!fnRes.created) throw new Error(fnRes.message);

    registerAiWorker("Intake Researcher", "researcher");
    saveStaffingAssignment({
      businessFunctionId: fnRes.definition.id,
      workerName: "Intake Researcher",
      role: "ai",
      rationale: "Routine intake triage",
    });

    // Law-practice typed-work lock is enforced deterministically via canonical createTask!
    const untyped = handleMcpServerRequest({
      jsonrpc: "2.0",
      id: 9,
      method: "tools/call",
      params: {
        name: "arturo_submit_task",
        arguments: {
          functionName: "Client Intake",
          instruction: "Summarise this morning enquiry cleanly.",
        },
      },
    });
    expect(untyped && "result" in untyped).toBe(true);
    if (untyped && "result" in untyped) {
      expect((untyped.result as { isError: boolean }).isError).toBe(true);
    }

    const submitted = handleMcpServerRequest({
      jsonrpc: "2.0",
      id: 10,
      method: "tools/call",
      params: {
        name: "arturo_submit_task",
        arguments: {
          functionName: "Client Intake",
          instruction: "Summarise this morning enquiry cleanly.",
          workType: "general",
        },
      },
    });
    expect(submitted && "result" in submitted).toBe(true);
    if (submitted && "result" in submitted) {
      const body = (submitted.result as { content: { text: string }[]; isError: boolean });
      if (body.isError) throw new Error(body.content[0]?.text ?? "unknown error");
      expect(body.isError).toBe(false);
      expect(body.content[0]?.text).toContain("Submitted via local MCP");
      expect(body.content[0]?.text).toContain("Task ID:");
      const match = /Task ID:\s+(\S+)/.exec(body.content[0]?.text ?? "");
      expect(match?.[1]).toBeTruthy();
      const job = getJob(match![1]!);
      expect(job).toBeDefined();
      // First Task in a new business is held for human go-ahead by canonical start-check!
      expect(job?.status).toBe("awaiting_approval");
      expect(body.content[0]?.text).toContain(`/approve ${job!.id}`);
    }
  });

  it("handles malformed JSON, oversized lines, oversized submit instructions, and pure JSON-RPC stdio framing safely", async () => {
    const parseErr = handleMcpStdioLine("{bad json");
    expect(parseErr && "error" in parseErr && parseErr.error.code).toBe(-32700);

    const oversized = handleMcpStdioLine("x".repeat(MAX_STDIO_LINE_BYTES + 10));
    expect(oversized && "error" in oversized && oversized.error.code).toBe(-32600);

    const hugeInstruction = handleMcpServerRequest({
      jsonrpc: "2.0",
      id: "huge-1",
      method: "tools/call",
      params: {
        name: "arturo_submit_task",
        arguments: {
          functionName: "Client Intake",
          instruction: "A".repeat(9_000),
        },
      },
    });
    expect(hugeInstruction && "result" in hugeInstruction).toBe(true);
    if (hugeInstruction && "result" in hugeInstruction) {
      const body = hugeInstruction.result as { isError: boolean; content: { text: string }[] };
      expect(body.isError).toBe(true);
      expect(body.content[0]?.text).toContain("too long");
    }

    // Pure JSON-RPC stdio stream test (zero stdout noise)
    const input = new PassThrough();
    const output = new PassThrough();
    const chunks: string[] = [];
    output.on("data", (chunk: Buffer) => chunks.push(chunk.toString("utf8")));

    const rl = startMcpStdioServer(input, output);
    input.write(`${JSON.stringify({ jsonrpc: "2.0", id: "p1", method: "ping" })}\n`);
    input.end();

    await new Promise<void>((resolve) => rl.on("close", () => resolve()));
    const lines = chunks.join("").trim().split("\n");
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0]!)).toEqual({ jsonrpc: "2.0", id: "p1", result: {} });
  });
});

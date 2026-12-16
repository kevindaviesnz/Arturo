/**
 * Zero-dependency local `stdio` Model Context Protocol (MCP) JSON-RPC 2.0
 * server for Arturo (`npm run mcp:server`).
 *
 * Allows external MCP hosts (Claude Desktop, Cursor, IDE agents) to inspect
 * read-only Arturo state and submit bounded Tasks through Arturo's canonical
 * `createTask` + deterministic Governance firewall.
 *
 * Security invariants:
 * - Strictly 6 bounded tools: `arturo_overview`, `arturo_list_tasks`,
 *   `arturo_inspect_task`, `arturo_list_files`, `arturo_governance_status`,
 *   and `arturo_submit_task`.
 * - ZERO tools exist to approve, reject, sign off, set aside, modify policies,
 *   modify budgets, modify MCP servers, manage personal signing keys, or reset
 *   records. Every consequential action stays human-gated inside Arturo.
 * - `stdout` carries ONLY newline-delimited JSON-RPC 2.0 frames (no startup
 *   banners or logs); lines over `MAX_STDIO_LINE_BYTES` (1 MB) are rejected.
 */

import readline from "node:readline";
import type { Readable, Writable } from "node:stream";

import { listArtefacts } from "../artefacts/artefactStore";
import { createTask } from "../repl/taskRoutingCommands";
import { appendRuntimeEventToStore } from "../runtime/runtimeEventStore";
import { getJob, listJobs } from "../runtime/jobQueue";
import { formatLiveGovernancePostureLines } from "../ui/uiGovernanceSummary";
import { readJobDetailEntry } from "../ui/uiJobDetailEntries";
import { createUiOverviewEntries } from "../ui/uiOverviewEntries";
import { MCP_PROTOCOL_VERSION } from "./mcpHttpClient";
import type { McpToolDescriptor } from "./mcpToolPinning";

export const MAX_STDIO_LINE_BYTES = 1024 * 1024;
export const MAX_SUBMIT_INSTRUCTION_CHARS = 8_000;
export const MAX_SUBMIT_FIELD_CHARS = 200;
const MAX_TASK_LIST_LIMIT = 50;

export type JsonRpcResponse =
  | {
      readonly jsonrpc: "2.0";
      readonly id: string | number | null;
      readonly result: unknown;
    }
  | {
      readonly jsonrpc: "2.0";
      readonly id: string | number | null;
      readonly error: { readonly code: number; readonly message: string };
    };

/** Authoritative catalog of the 6 governed tools exposed by Arturo's local stdio MCP server. */
export const ARTURO_MCP_SERVER_TOOLS: readonly McpToolDescriptor[] = [
  {
    name: "arturo_overview",
    title: "Arturo Overview",
    description:
      "Read-only executive overview of the business, areas, tasks waiting for human approval or sign-off, and safety posture.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "arturo_list_tasks",
    title: "List Arturo Tasks",
    description:
      "Read-only list of recent bounded Tasks with their IDs, statuses, workers, and short instruction summaries.",
    inputSchema: {
      type: "object",
      properties: {
        limit: {
          type: "integer",
          minimum: 1,
          maximum: MAX_TASK_LIST_LIMIT,
          description: "Maximum number of recent tasks to return (default 20, max 50).",
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "arturo_inspect_task",
    title: "Inspect Arturo Task",
    description:
      "Read-only inspection of one Task by ID, including status, deterministic Governance receipt, estimated cost, and sign-off standing.",
    inputSchema: {
      type: "object",
      properties: {
        taskId: {
          type: "string",
          description: "Exact Task ID (for example: task-1).",
        },
      },
      required: ["taskId"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "arturo_list_files",
    title: "List Saved Files (Artefacts)",
    description:
      "Read-only list of saved local files (Artefacts) with IDs, titles, kinds, and latest versions.",
    inputSchema: {
      type: "object",
      properties: {
        enterpriseId: {
          type: "string",
          description: "Optional Enterprise ID filter.",
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "arturo_governance_status",
    title: "Arturo Governance Status",
    description:
      "Read-only live safety and governance posture: model boundary, external access, audit log, memory, cloud budget, and MCP tools.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "arturo_submit_task",
    title: "Submit Bounded Task",
    description:
      "Submit one bounded Task into Arturo's deterministic Governance queue. Never auto-approves or auto-signs off; consequential or governed work waits for a human to run /approve in Arturo.",
    inputSchema: {
      type: "object",
      properties: {
        functionName: {
          type: "string",
          description: "Exact Business Function name or ID to route the Task into.",
        },
        instruction: {
          type: "string",
          description: "Plain-English bounded Task instruction.",
        },
        enterprise: {
          type: "string",
          description: "Optional business name or ID when multiple businesses exist.",
        },
        work: {
          type: "string",
          description: "Optional named work/matter identifier.",
        },
        workType: {
          type: "string",
          description: "Optional work type when required by the business (for example: general).",
        },
      },
      required: ["functionName", "instruction"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
];

function toolTextResult(text: string, isError = false): {
  readonly content: readonly { readonly type: "text"; readonly text: string }[];
  readonly isError: boolean;
} {
  return {
    content: [{ type: "text", text }],
    isError,
  };
}

/**
 * Dispatches one validated MCP `tools/call` invocation across Arturo's 6
 * strictly bounded read/submit tools, refusing any unknown or privileged tool.
 *
 * @param toolName Exact MCP tool name requested by the client.
 * @param rawArgs Untrusted argument object from JSON-RPC `params.arguments`.
 * @returns Tool execution payload or JSON-RPC `-32602` error for unexposed tools.
 *
 * SIDE EFFECT: Reads Arturo stores and (for `arturo_submit_task`) calls canonical `createTask`.
 */
function executeServerTool(
  toolName: string,
  rawArgs: unknown
): { readonly ok: true; readonly result: unknown } | { readonly ok: false; readonly code: number; readonly message: string } {
  const args =
    rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs)
      ? (rawArgs as Record<string, unknown>)
      : {};

  if (toolName === "arturo_overview") {
    const text = createUiOverviewEntries()
      .map((entry) => `## ${entry.label}\n${entry.body}`)
      .join("\n\n");
    return { ok: true, result: toolTextResult(text) };
  }

  if (toolName === "arturo_governance_status") {
    const text = formatLiveGovernancePostureLines().join("\n");
    return { ok: true, result: toolTextResult(text) };
  }

  if (toolName === "arturo_list_tasks") {
    const rawLimit = typeof args.limit === "number" && Number.isFinite(args.limit)
      ? Math.floor(args.limit)
      : 20;
    const limit = Math.max(1, Math.min(MAX_TASK_LIST_LIMIT, rawLimit));
    const jobs = [...listJobs()].slice(-limit).reverse();
    if (jobs.length === 0) {
      return { ok: true, result: toolTextResult("No tasks found.") };
    }
    const lines = jobs.map((job) => {
      const preview = job.task.replace(/\s+/g, " ").trim().slice(0, 100);
      return `${job.id} · ${job.status} · worker: ${job.worker ?? "(unassigned)"} · ${preview}`;
    });
    return { ok: true, result: toolTextResult(lines.join("\n")) };
  }

  if (toolName === "arturo_inspect_task") {
    const taskId = typeof args.taskId === "string" ? args.taskId.trim() : "";
    if (!taskId) {
      return { ok: true, result: toolTextResult("taskId is required.", true) };
    }
    const job = getJob(taskId);
    if (!job) {
      return { ok: true, result: toolTextResult(`Task "${taskId}" was not found.`, true) };
    }
    const entry = readJobDetailEntry(taskId);
    return { ok: true, result: toolTextResult(`${entry.label}\n${entry.body}`) };
  }

  if (toolName === "arturo_list_files") {
    const enterpriseId =
      typeof args.enterpriseId === "string" && args.enterpriseId.trim()
        ? args.enterpriseId.trim()
        : undefined;
    const files = listArtefacts(enterpriseId);
    if (files.length === 0) {
      return { ok: true, result: toolTextResult("No saved files found.") };
    }
    const lines = files.map((file) => {
      const latest = file.versions[file.versions.length - 1]?.version ?? 0;
      return `${file.id}@${latest} · ${file.kind} · ${file.name}`;
    });
    return { ok: true, result: toolTextResult(lines.join("\n")) };
  }

  if (toolName === "arturo_submit_task") {
    const functionName = typeof args.functionName === "string" ? args.functionName.trim() : "";
    const instruction = typeof args.instruction === "string" ? args.instruction.trim() : "";
    const enterprise = typeof args.enterprise === "string" ? args.enterprise.trim() : "";
    const work = typeof args.work === "string" ? args.work.trim() : "";
    const workType = typeof args.workType === "string" ? args.workType.trim() : "";

    if (!functionName || !instruction) {
      return {
        ok: true,
        result: toolTextResult("Both functionName and instruction are required to submit a task.", true),
      };
    }
    if (instruction.length > MAX_SUBMIT_INSTRUCTION_CHARS) {
      return {
        ok: true,
        result: toolTextResult(
          `Instruction is too long (${instruction.length} characters; maximum is ${MAX_SUBMIT_INSTRUCTION_CHARS}).`,
          true
        ),
      };
    }
    if (
      functionName.length > MAX_SUBMIT_FIELD_CHARS ||
      enterprise.length > MAX_SUBMIT_FIELD_CHARS ||
      work.length > MAX_SUBMIT_FIELD_CHARS ||
      workType.length > MAX_SUBMIT_FIELD_CHARS
    ) {
      return {
        ok: true,
        result: toolTextResult(
          `Task routing fields must be ${MAX_SUBMIT_FIELD_CHARS} characters or shorter.`,
          true
        ),
      };
    }
    if (
      functionName.startsWith("--") ||
      instruction.startsWith("--") ||
      enterprise.startsWith("--") ||
      work.startsWith("--") ||
      workType.startsWith("--")
    ) {
      return {
        ok: true,
        result: toolTextResult("Invalid input: task fields cannot start with '--'.", true),
      };
    }

    const cliArgs: string[] = [
      "--function",
      functionName,
      ...(enterprise ? ["--enterprise", enterprise] : []),
      ...(work ? ["--work", work] : []),
      ...(workType ? ["--type", workType] : []),
      instruction,
    ];

    // Routes through canonical createTask so start-checks, work-locks, budgets,
    // and deterministic Governance rules apply identically to terminal /task create.
    const outcome = createTask(cliArgs);
    if (!outcome.created || !outcome.taskId) {
      return {
        ok: true,
        result: toolTextResult(
          `[BLOCKED] Task not created: ${outcome.message}`,
          true
        ),
      };
    }

    const createdJob = getJob(outcome.taskId);
    const status = createdJob?.status ?? "queued";
    const approvalRequired = status === "awaiting_approval";

    appendRuntimeEventToStore({
      id: `mcp-submit-${outcome.taskId}-${Date.now()}`,
      type: "mcp.task_submitted",
      level: "info",
      message: `Task ${outcome.taskId} submitted via local MCP (${status}).`,
      timestamp: Date.now(),
      payload: {
        taskId: outcome.taskId,
        functionName,
        status,
        approvalRequired,
        provenance: "Submitted via local MCP",
      },
    });

    const receipt = [
      `Submitted via local MCP`,
      `Task ID:           ${outcome.taskId}`,
      `Status:            ${status}`,
      `Approval required: ${approvalRequired ? "Yes" : "No (still requires human /signoff before export)"}`,
      `Next step:         ${
        approvalRequired
          ? `Run /approve ${outcome.taskId} in Arturo to release it, then /signoff after inspecting the result.`
          : `Inspect with /task inspect ${outcome.taskId} in Arturo, then /signoff once checked.`
      }`,
      "",
      outcome.message,
    ].join("\n");

    return { ok: true, result: toolTextResult(receipt, false) };
  }

  return {
    ok: false,
    code: -32602,
    message: `Tool "${toolName}" is not exposed by Arturo's governed MCP server. Approvals, sign-offs, and policy changes are terminal/owner only.`,
  };
}

/**
 * Processes one parsed JSON-RPC 2.0 request object and returns the JSON-RPC
 * response (or `null` for notifications that carry no `id`).
 *
 * SIDE EFFECT: Reads Arturo stores and (for `arturo_submit_task`) submits one
 * bounded Task through canonical `createTask`.
 */
export function handleMcpServerRequest(rawMessage: unknown): JsonRpcResponse | null {
  if (!rawMessage || typeof rawMessage !== "object" || Array.isArray(rawMessage)) {
    return {
      jsonrpc: "2.0",
      id: null,
      error: { code: -32600, message: "Invalid Request: expected a JSON-RPC 2.0 object." },
    };
  }

  const req = rawMessage as {
    jsonrpc?: unknown;
    id?: string | number | null;
    method?: unknown;
    params?: unknown;
  };
  const hasId = Object.prototype.hasOwnProperty.call(req, "id");
  const id =
    typeof req.id === "string" || typeof req.id === "number" || req.id === null
      ? req.id
      : null;

  if (req.jsonrpc !== "2.0" || typeof req.method !== "string") {
    return {
      jsonrpc: "2.0",
      id,
      error: { code: -32600, message: "Invalid Request: jsonrpc must be '2.0' and method must be a string." },
    };
  }

  // Notifications carry no id and receive no response.
  if (!hasId || req.method === "notifications/initialized") {
    return null;
  }

  if (req.method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: {
          name: "arturo",
          version: "0.9.0",
        },
        instructions:
          "Arturo governed MCP server (local stdio). Read-only inspection and bounded Task submission only; approvals and sign-offs remain human-gated inside Arturo.",
      },
    };
  }

  if (req.method === "ping") {
    return { jsonrpc: "2.0", id, result: {} };
  }

  if (req.method === "tools/list") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        tools: ARTURO_MCP_SERVER_TOOLS,
      },
    };
  }

  if (req.method === "tools/call") {
    const params =
      req.params && typeof req.params === "object" && !Array.isArray(req.params)
        ? (req.params as { name?: unknown; arguments?: unknown })
        : {};
    const toolName = typeof params.name === "string" ? params.name.trim() : "";
    if (!toolName) {
      return {
        jsonrpc: "2.0",
        id,
        error: { code: -32602, message: "Invalid params: tools/call requires a non-empty tool name." },
      };
    }
    const outcome = executeServerTool(toolName, params.arguments);
    if (!outcome.ok) {
      return {
        jsonrpc: "2.0",
        id,
        error: { code: outcome.code, message: outcome.message },
      };
    }
    return {
      jsonrpc: "2.0",
      id,
      result: outcome.result,
    };
  }

  return {
    jsonrpc: "2.0",
    id,
    error: { code: -32601, message: `Method not found: ${req.method}` },
  };
}

/**
 * Parses one raw newline-delimited JSON-RPC line with strict byte bounding.
 *
 * SIDE EFFECT: Delegates valid requests to `handleMcpServerRequest`.
 */
export function handleMcpStdioLine(line: string): JsonRpcResponse | null {
  if (Buffer.byteLength(line, "utf8") > MAX_STDIO_LINE_BYTES) {
    return {
      jsonrpc: "2.0",
      id: null,
      error: {
        code: -32600,
        message: `Request exceeds maximum line size of ${MAX_STDIO_LINE_BYTES} bytes.`,
      },
    };
  }
  const trimmed = line.trim();
  if (!trimmed) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return {
      jsonrpc: "2.0",
      id: null,
      error: { code: -32700, message: "Parse error: invalid JSON." },
    };
  }
  return handleMcpServerRequest(parsed);
}

/**
 * Starts Arturo's local stdio MCP server loop on the given streams (defaults to
 * `process.stdin` / `process.stdout`). Writes ONLY JSON-RPC 2.0 lines to `output`.
 *
 * SIDE EFFECT: Reads `input` stream and writes JSON-RPC responses to `output`.
 */
export function startMcpStdioServer(
  input: Readable = process.stdin,
  output: Writable = process.stdout
): readline.Interface {
  const rl = readline.createInterface({
    input,
    crlfDelay: Infinity,
    terminal: false,
  });

  rl.on("line", (line) => {
    const response = handleMcpStdioLine(line);
    if (response) {
      output.write(`${JSON.stringify(response)}\n`);
    }
  });

  return rl;
}

if (require.main === module) {
  startMcpStdioServer();
}

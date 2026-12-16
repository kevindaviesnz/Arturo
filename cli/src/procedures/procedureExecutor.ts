/**
 * Deterministic multi-step Procedure executor.
 *
 * Executes `mode: "deterministic"` Procedures strictly through Arturo's
 * zero-trust contract:
 *   1. Resolves & verifies the Procedure's exact version, HMAC integrity,
 *      schema validity, and Worker capability authorization via
 *      `resolveProcedureForExecution` (fail closed before running any step).
 *   2. Refuses generative Procedures and refuses any `shell-execute` /
 *      `shell.exec` step (no free-form LLM or OS shell execution).
 *   3. Runs each step sequentially through an explicit typed handler registry,
 *      emitting immutable runtime events per step and halting immediately on
 *      any step failure.
 */

import crypto from "node:crypto";

import {
  createHttpGetRequest,
  type HttpFetchFunction,
  type HttpHostnameResolver,
} from "../integrations/httpCapabilityAdapter";
import { executeHttpCapabilityRuntime } from "../integrations/httpCapabilityRuntime";
import { listEnterprises } from "../enterprise/enterpriseStore";
import { callPinnedMcpTool, callPinnedMcpWriteTool } from "../mcp/mcpHttpClient";
import { appendRuntimeEventToStore } from "../runtime/runtimeEventStore";
import { getLocalApprovalSigningSecret } from "../runtime/runtimeSecrets";
import type { ProcedureStep } from "./procedure";
import { resolveProcedureForExecution } from "./procedureResolution";

const DISALLOWED_DETERMINISTIC_CAPABILITIES: ReadonlySet<string> = new Set([
  "shell-execute",
  "shell.exec",
]);

const DEFAULT_HTTP_TIMEOUT_MS = 15_000;

export type DeterministicStepExecutionContext = {
  readonly procedureRef: string;
  readonly stepIndex: number;
  readonly step: ProcedureStep;
  readonly inputs: Readonly<Record<string, unknown>>;
  readonly previousOutputs: readonly unknown[];
  readonly fetchFn: HttpFetchFunction;
  readonly resolver?: HttpHostnameResolver;
  readonly approvedJobId?: string;
  readonly workerCapabilities?: readonly string[];
  readonly procedureRequiredCapabilities?: readonly string[];
};

export type DeterministicStepOutcome =
  | { readonly ok: true; readonly output: unknown; readonly summary: string }
  | { readonly ok: false; readonly error: string };

export type DeterministicStepHandler = (
  ctx: DeterministicStepExecutionContext
) => Promise<DeterministicStepOutcome> | DeterministicStepOutcome;

export type DeterministicStepReceipt = {
  readonly stepIndex: number;
  readonly capability: string;
  readonly action: string;
  readonly instruction: string;
  readonly ok: boolean;
  readonly summary?: string;
  readonly error?: string;
  readonly output?: unknown;
  readonly executedAt: number;
};

export type DeterministicProcedureReceipt = {
  readonly ok: boolean;
  readonly procedureRef: string;
  readonly mode: "deterministic" | "refused";
  readonly failureReason?: string;
  readonly failedStepIndex?: number;
  readonly steps: readonly DeterministicStepReceipt[];
  readonly finalOutput?: unknown;
  readonly completedAt: number;
};

/**
 * Built-in deterministic HTTP GET handler that delegates strictly to Arturo's
 * `executeHttpCapabilityRuntime` (HTTPS-only, `ARTURO_HTTP_ALLOWED_HOSTS`,
 * DNS/SSRF private-IP blocking, bounded response size, and timeout).
 *
 * Security invariants:
 *   - Requires `step.capability === "web"` so non-network steps cannot invoke HTTP.
 *   - Uses ONLY the HMAC-signed `step.params.url` (never mutable caller `inputs.url`).
 *
 * Params:
 * - ctx: Deterministic step execution context.
 *
 * Returns:
 * - Step outcome containing parsed response body on success or refusal error.
 *
 * SIDE EFFECT: Performs an allowlisted outbound HTTPS GET request.
 */
async function executeDeterministicHttpGet(
  ctx: DeterministicStepExecutionContext
): Promise<DeterministicStepOutcome> {
  if (ctx.step.capability !== "web") {
    return {
      ok: false,
      error: `Deterministic http.get step requires capability "web" (got "${ctx.step.capability}").`,
    };
  }
  const url =
    typeof ctx.step.params?.url === "string"
      ? ctx.step.params.url.trim()
      : "";
  if (!url) {
    return {
      ok: false,
      error: "Deterministic http.get step requires an HMAC-signed params.url string.",
    };
  }
  const timeoutMs =
    typeof ctx.step.params?.timeoutMs === "number" && ctx.step.params.timeoutMs > 0
      ? Math.min(ctx.step.params.timeoutMs, DEFAULT_HTTP_TIMEOUT_MS)
      : DEFAULT_HTTP_TIMEOUT_MS;

  const request = createHttpGetRequest(url, timeoutMs);
  const response = await executeHttpCapabilityRuntime(request, ctx.fetchFn);
  if (!response.ok) {
    return {
      ok: false,
      error: `HTTPS GET refused or failed for ${url}: ${response.error}`,
    };
  }
  return {
    ok: true,
    output: response.body,
    summary: `HTTPS GET ${url} -> HTTP ${response.status}`,
  };
}

/**
 * Built-in deterministic MCP tool call handler (`action: "mcp.call"`).
 *
 * Security invariants:
 * - Requires `step.capability === "web"` so non-network steps cannot invoke MCP.
 * - Uses ONLY HMAC-signed `step.params.server`, `step.params.tool`, and
 *   optional `step.params.arguments` (never mutable caller `inputs`).
 * - Delegates to `callPinnedMcpTool`, which verifies the enrolled server's HMAC
 *   signature, confirms the tool is owner-pinned read-only, and checks live
 *   SHA-256 anti-rug-pull pin integrity before calling `tools/call`.
 *
 * SIDE EFFECT: Reads SQLite MCP registry and performs allowlisted HTTPS requests.
 */
async function executeDeterministicMcpCall(
  ctx: DeterministicStepExecutionContext
): Promise<DeterministicStepOutcome> {
  if (ctx.step.capability !== "web") {
    return {
      ok: false,
      error: `Deterministic mcp.call step requires capability "web" (got "${ctx.step.capability}").`,
    };
  }
  const serverName =
    typeof ctx.step.params?.server === "string"
      ? ctx.step.params.server.trim()
      : "";
  const toolName =
    typeof ctx.step.params?.tool === "string"
      ? ctx.step.params.tool.trim()
      : "";
  if (!serverName || !toolName) {
    return {
      ok: false,
      error:
        "Deterministic mcp.call step requires HMAC-signed params.server and params.tool strings.",
    };
  }
  const explicitEnterpriseId =
    typeof ctx.step.params?.enterpriseId === "string"
      ? ctx.step.params.enterpriseId.trim()
      : "";
  const enterpriseId =
    explicitEnterpriseId ||
    (() => {
      const all = listEnterprises();
      return all.length === 1 ? all[0]!.id : "";
    })();
  if (!enterpriseId) {
    return {
      ok: false,
      error:
        "Deterministic mcp.call step requires a business (params.enterpriseId) when more than one or no business exists.",
    };
  }
  const args =
    ctx.step.params?.arguments &&
    typeof ctx.step.params.arguments === "object" &&
    !Array.isArray(ctx.step.params.arguments)
      ? (ctx.step.params.arguments as Readonly<Record<string, unknown>>)
      : {};

  const outcome = await callPinnedMcpTool({
    enterpriseId,
    serverName,
    toolName,
    arguments: args,
    fetchFn: ctx.fetchFn,
    resolver: ctx.resolver,
  });
  if (!outcome.ok) {
    return { ok: false, error: outcome.error };
  }
  if (outcome.evidence.isError) {
    return {
      ok: false,
      error: `MCP tool "${toolName}" on "${serverName}" reported an error response.`,
    };
  }
  return {
    ok: true,
    output: outcome.evidence,
    summary: `MCP ${serverName}/${toolName} -> external untrusted evidence`,
  };
}

/**
 * Built-in deterministic MCP WRITE handler (`action: "mcp.write"`).
 *
 * Security invariants:
 * - Requires `step.capability === "execution"` AND both `"web"` and `"execution"`
 *   on the HMAC-signed Procedure (`requiredCapabilities`) and executing Worker.
 * - Requires a live `approvedJobId` whose H1 `jobContentHash` + H2 Ed25519
 *   co-signed approval chain verifies via `resolveApprovalGate`.
 * - Uses ONLY HMAC-signed `step.params` (`server`, `tool`, `arguments`,
 *   optional `idempotencyKey`, optional `requirePersonalKey`) — never mutable
 *   caller `inputs`.
 *
 * SIDE EFFECT: Verifies approval & live tool pin, reserves idempotency in
 * SQLite, performs allowlisted HTTPS POST, and records an audit event.
 */
async function executeDeterministicMcpWrite(
  ctx: DeterministicStepExecutionContext
): Promise<DeterministicStepOutcome> {
  if (ctx.step.capability !== "execution") {
    return {
      ok: false,
      error: `Deterministic mcp.write step requires capability "execution" (got "${ctx.step.capability}").`,
    };
  }
  const procCaps = new Set(ctx.procedureRequiredCapabilities ?? []);
  const workerCaps = new Set(ctx.workerCapabilities ?? []);
  if (!procCaps.has("web") || !procCaps.has("execution")) {
    return {
      ok: false,
      error:
        'Deterministic mcp.write step requires Procedure requiredCapabilities to include both "web" and "execution".',
    };
  }
  if (!workerCaps.has("web") || !workerCaps.has("execution")) {
    return {
      ok: false,
      error:
        'Deterministic mcp.write step requires Worker to hold both "web" and "execution" capabilities.',
    };
  }
  const approvedJobId = ctx.approvedJobId?.trim();
  if (!approvedJobId) {
    return {
      ok: false,
      error:
        "[BLOCKED] Deterministic mcp.write step requires a live approved Task (approvedJobId). Nothing was sent.",
    };
  }

  const serverName =
    typeof ctx.step.params?.server === "string"
      ? ctx.step.params.server.trim()
      : "";
  const toolName =
    typeof ctx.step.params?.tool === "string"
      ? ctx.step.params.tool.trim()
      : "";
  if (!serverName || !toolName) {
    return {
      ok: false,
      error:
        "Deterministic mcp.write step requires HMAC-signed params.server and params.tool strings.",
    };
  }
  const explicitEnterpriseId =
    typeof ctx.step.params?.enterpriseId === "string"
      ? ctx.step.params.enterpriseId.trim()
      : "";
  const enterpriseId =
    explicitEnterpriseId ||
    (() => {
      const all = listEnterprises();
      return all.length === 1 ? all[0]!.id : "";
    })();
  if (!enterpriseId) {
    return {
      ok: false,
      error:
        "Deterministic mcp.write step requires a business (params.enterpriseId) when more than one or no business exists.",
    };
  }
  const args =
    ctx.step.params?.arguments &&
    typeof ctx.step.params.arguments === "object" &&
    !Array.isArray(ctx.step.params.arguments)
      ? (ctx.step.params.arguments as Readonly<Record<string, unknown>>)
      : {};
  const idempotencyKey =
    typeof ctx.step.params?.idempotencyKey === "string"
      ? ctx.step.params.idempotencyKey.trim()
      : undefined;
  const requirePersonalKey = ctx.step.params?.requirePersonalKey === true;

  const outcome = await callPinnedMcpWriteTool({
    enterpriseId,
    jobId: approvedJobId,
    procedureRef: ctx.procedureRef,
    stepIndex: ctx.stepIndex,
    serverName,
    toolName,
    arguments: args,
    idempotencyKey,
    requirePersonalKey,
    fetchFn: ctx.fetchFn,
    resolver: ctx.resolver,
  });
  if (!outcome.ok) {
    return { ok: false, error: outcome.error };
  }
  if (outcome.evidence.isError) {
    return {
      ok: false,
      error: `MCP write "${toolName}" on "${serverName}" reported a remote error response.`,
    };
  }
  return {
    ok: true,
    output: outcome.evidence,
    summary: `MCP WRITE ${serverName}/${toolName} for ${approvedJobId} (approved by ${outcome.evidence.approvedBy})`,
  };
}

function defaultFetchAdapter(): HttpFetchFunction {
  return async (url, options) => {
    const response = await fetch(url, options);
    return {
      status: response.status,
      text: () => response.text(),
      headers: { get: (name: string) => response.headers.get(name) },
      body: response.body as ReadableStream<Uint8Array> | null,
    };
  };
}

/**
 * Executes a verified, HMAC-signed deterministic Procedure step-by-step.
 *
 * Params:
 * - input.procedureRef: Exact-version Procedure reference (`proc-<id>@<version>`).
 * - input.workerCapabilities: Capabilities held by the executing Worker.
 * - input.handlers: Explicit map of deterministic action/capability handlers.
 * - input.inputs: Optional structured read-only inputs supplied by the caller.
 * - input.secret: Optional HMAC verification secret (defaults to local approval signing secret).
 * - input.fetchFn: Optional fetch implementation for built-in `http.get` steps (injectable for tests).
 * - input.now: Optional timestamp override.
 *
 * Returns:
 * - Deterministic execution receipt listing every executed step and final output or failure reason.
 *
 * SIDE EFFECT: Executes step handlers (e.g. allowlisted HTTPS requests) and appends runtime events.
 */
export async function executeDeterministicProcedure(input: {
  readonly procedureRef: string;
  readonly workerCapabilities: readonly string[];
  readonly handlers?: Readonly<Record<string, DeterministicStepHandler>>;
  readonly inputs?: Readonly<Record<string, unknown>>;
  readonly secret?: string;
  readonly fetchFn?: HttpFetchFunction;
  readonly resolver?: HttpHostnameResolver;
  readonly approvedJobId?: string;
  readonly now?: number;
}): Promise<DeterministicProcedureReceipt> {
  const now = input.now ?? Date.now();
  const secret = input.secret ?? getLocalApprovalSigningSecret();

  const resolved = resolveProcedureForExecution(
    input.procedureRef,
    input.workerCapabilities,
    secret
  );
  if (!resolved.ok) {
    appendRuntimeEventToStore({
      id: crypto.randomUUID(),
      type: "runtime.procedure.refused",
      level: "warn",
      message: `Deterministic Procedure ${input.procedureRef} refused: ${resolved.reason}`,
      timestamp: now,
      payload: { procedureRef: input.procedureRef, reason: resolved.reason },
    });
    return {
      ok: false,
      procedureRef: input.procedureRef,
      mode: "refused",
      failureReason: resolved.reason,
      steps: [],
      completedAt: now,
    };
  }

  const { document } = resolved;
  if (document.mode !== "deterministic" || !document.workflow?.length) {
    const reason = `Procedure ${input.procedureRef} is not a deterministic workflow Procedure.`;
    return {
      ok: false,
      procedureRef: input.procedureRef,
      mode: "refused",
      failureReason: reason,
      steps: [],
      completedAt: now,
    };
  }

  for (const step of document.workflow) {
    if (
      DISALLOWED_DETERMINISTIC_CAPABILITIES.has(step.capability) ||
      (step.action && DISALLOWED_DETERMINISTIC_CAPABILITIES.has(step.action))
    ) {
      const reason = `Procedure ${input.procedureRef} requests disallowed raw shell capability "${step.capability}" and was refused.`;
      return {
        ok: false,
        procedureRef: input.procedureRef,
        mode: "refused",
        failureReason: reason,
        steps: [],
        completedAt: now,
      };
    }
  }

  const allHandlers: Readonly<Record<string, DeterministicStepHandler>> = {
    "http.get": executeDeterministicHttpGet,
    "mcp.call": executeDeterministicMcpCall,
    "mcp.write": executeDeterministicMcpWrite,
    ...(input.handlers ?? {}),
  };
  const fetchFn = input.fetchFn ?? defaultFetchAdapter();
  const inputs = input.inputs ?? {};
  const stepReceipts: DeterministicStepReceipt[] = [];
  const previousOutputs: unknown[] = [];

  for (let i = 0; i < document.workflow.length; i += 1) {
    const step: ProcedureStep = document.workflow[i]!;
    const actionKey = step.action ?? step.capability;
    const handler = allHandlers[actionKey];
    const stepTime = now + i + 1;

    if (!handler) {
      const error = `No deterministic handler registered for step ${i + 1} action "${actionKey}".`;
      stepReceipts.push({
        stepIndex: i,
        capability: step.capability,
        action: actionKey,
        instruction: step.instruction,
        ok: false,
        error,
        executedAt: stepTime,
      });
      appendRuntimeEventToStore({
        id: crypto.randomUUID(),
        type: "runtime.procedure.failed",
        level: "warn",
        message: `Deterministic Procedure ${input.procedureRef} failed at step ${i + 1}: ${error}`,
        timestamp: stepTime,
        payload: { procedureRef: input.procedureRef, stepIndex: i, action: actionKey, error },
      });
      return {
        ok: false,
        procedureRef: input.procedureRef,
        mode: "deterministic",
        failureReason: error,
        failedStepIndex: i,
        steps: stepReceipts,
        completedAt: stepTime,
      };
    }

    let outcome: DeterministicStepOutcome;
    try {
      outcome = await handler({
        procedureRef: input.procedureRef,
        stepIndex: i,
        step,
        inputs,
        previousOutputs,
        fetchFn,
        resolver: input.resolver,
        approvedJobId: input.approvedJobId,
        workerCapabilities: input.workerCapabilities,
        procedureRequiredCapabilities: document.requiredCapabilities,
      });
    } catch (err: unknown) {
      outcome = {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }

    if (!outcome.ok) {
      stepReceipts.push({
        stepIndex: i,
        capability: step.capability,
        action: actionKey,
        instruction: step.instruction,
        ok: false,
        error: outcome.error,
        executedAt: stepTime,
      });
      appendRuntimeEventToStore({
        id: crypto.randomUUID(),
        type: "runtime.procedure.failed",
        level: "warn",
        message: `Deterministic Procedure ${input.procedureRef} failed at step ${i + 1} (${actionKey}): ${outcome.error}`,
        timestamp: stepTime,
        payload: {
          procedureRef: input.procedureRef,
          stepIndex: i,
          action: actionKey,
          error: outcome.error,
        },
      });
      return {
        ok: false,
        procedureRef: input.procedureRef,
        mode: "deterministic",
        failureReason: outcome.error,
        failedStepIndex: i,
        steps: stepReceipts,
        completedAt: stepTime,
      };
    }

    previousOutputs.push(outcome.output);
    stepReceipts.push({
      stepIndex: i,
      capability: step.capability,
      action: actionKey,
      instruction: step.instruction,
      ok: true,
      summary: outcome.summary,
      output: outcome.output,
      executedAt: stepTime,
    });
    appendRuntimeEventToStore({
      id: crypto.randomUUID(),
      type: "runtime.procedure.step",
      level: "info",
      message: `Procedure ${input.procedureRef} step ${i + 1}/${document.workflow.length} (${actionKey}): ${outcome.summary}`,
      timestamp: stepTime,
      payload: { procedureRef: input.procedureRef, stepIndex: i, action: actionKey },
    });
  }

  const completedAt = now + document.workflow.length + 1;
  appendRuntimeEventToStore({
    id: crypto.randomUUID(),
    type: "runtime.procedure.completed",
    level: "info",
    message: `Deterministic Procedure ${input.procedureRef} completed (${stepReceipts.length} steps verified).`,
    timestamp: completedAt,
    payload: { procedureRef: input.procedureRef, stepCount: stepReceipts.length },
  });

  return {
    ok: true,
    procedureRef: input.procedureRef,
    mode: "deterministic",
    steps: stepReceipts,
    finalOutput: previousOutputs[previousOutputs.length - 1],
    completedAt,
  };
}

/**
 * Formats a deterministic Procedure execution receipt into a concise,
 * borderless, `NO_COLOR`-safe plain-text summary suitable for `/task inspect`
 * and audit logs.
 *
 * Params:
 * - receipt: Completed or failed deterministic Procedure receipt.
 *
 * Returns:
 * - Plain-text multiline receipt clearly stating `(0 LLM calls)`.
 *
 * PURE: No side effects.
 */
export function formatDeterministicProcedureReceipt(
  receipt: DeterministicProcedureReceipt
): string {
  const statusLine = receipt.ok
    ? `VERIFIED EVIDENCE — Deterministic Procedure ${receipt.procedureRef} (0 LLM calls)`
    : `FAILED — Deterministic Procedure ${receipt.procedureRef} (0 LLM calls)`;
  const lines: string[] = [statusLine, ""];

  if (receipt.steps.length === 0 && receipt.failureReason) {
    lines.push(`Refused: ${receipt.failureReason}`);
    return lines.join("\n");
  }

  for (const step of receipt.steps) {
    const tag = step.ok ? "[PASS]" : "[FAIL]";
    const detail = step.ok ? step.summary ?? step.instruction : step.error ?? "Step failed";
    lines.push(
      `${step.stepIndex + 1}. ${tag} ${step.action} [${step.capability}] — ${detail}`
    );
  }

  if (!receipt.ok && receipt.failureReason) {
    lines.push("", `Failure: ${receipt.failureReason}`);
  }

  return lines.join("\n");
}

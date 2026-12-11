/**
 * Governed, parameterized enterprise patch-engine adapters for Phase 3:
 *   - Microsoft Intune / Graph API (`graph.microsoft.com`)
 *   - Ansible AWX (`https://<allowlisted-awx-host>/api/v2/job_templates/{id}/launch/`)
 *
 * Security invariants:
 *   - Zero free-form shell commands — strictly typed API payloads only.
 *   - Strict per-ring credential separation: `ring-0-canary` secret alias MUST
 *     differ from `ring-2-prod` secret alias (fail-closed if reused or missing).
 *   - Mandatory cryptographically verified human person sign-off
 *     (`readResultSignOffStanding(job).state === "signed"`) before ANY
 *     `ring-2-prod` deploy dispatch (AI-only acceptance is refused fail-closed).
 *   - Secret values are injected only into outbound HTTPS headers by
 *     `executeAuthenticatedHttpRequest` and redacted from all receipts/errors.
 *   - Safe-by-default `dryRun: true` unless explicitly signed `dryRun: false`.
 */

import {
  createHttpPostRequest,
  type HttpFetchFunction,
  type HttpHostnameResolver,
} from "../integrations/httpCapabilityAdapter";
import { executeAuthenticatedHttpRequest } from "../integrations/httpAuthenticatedRuntime";
import { getApiSecret, type ApiSecretStore } from "../integrations/apiSecretStore";
import type { DeterministicStepHandler } from "../procedures/procedureExecutor";
import { getJob } from "../runtime/jobQueue";
import { readResultSignOffStanding } from "../runtime/resultSignOff";
import {
  sanitizeExternalAdvisoryText,
  type DeploymentRing,
} from "./patchTuesdayFeeds";

export type PatchEngineKind = "intune" | "ansible-awx";
export type PatchDispatchAction = "deploy" | "rollback";

export type RingSecretScope = {
  readonly ring0SecretName: string;
  readonly ring1SecretName?: string;
  readonly ring2SecretName: string;
};

export type PatchRingDispatchInput = {
  readonly engine: PatchEngineKind;
  readonly action: PatchDispatchAction;
  readonly ring: DeploymentRing;
  readonly cveId: string;
  readonly kbId: string;
  readonly ringSecrets: RingSecretScope;
  /** Required for `ring-2-prod` deploy or rollback: ID of a completed Task signed off by a Human for this CVE/KB. */
  readonly signedOffTaskId?: string;
  /** Optional Enterprise ID that `signedOffTaskId` must belong to when supplied. */
  readonly enterpriseId?: string;
  /** Defaults to `true` (safe dry-run plan); set `false` only for governed live dispatch. */
  readonly dryRun?: boolean;
  /** Required for `ansible-awx`: allowlisted HTTPS base URL (e.g. `https://awx.example.com`). */
  readonly awxBaseUrl?: string;
  /** Required for `ansible-awx`: numeric AWX Job Template ID. */
  readonly awxTemplateId?: number;
  /** Optional Intune target Entra group ID for the ring. */
  readonly intuneGroupId?: string;
  readonly secretStore: ApiSecretStore;
  readonly fetchFn: HttpFetchFunction;
  /** Optional DNS resolver override for offline mock/test runs; production uses real OS DNS + SSRF checks. */
  readonly resolver?: HttpHostnameResolver;
  readonly timeoutMs?: number;
};

export type PatchRingDispatchResult =
  | {
      readonly ok: true;
      readonly modeTag: "[DRY-RUN]" | "[LIVE DISPATCH]";
      readonly action: PatchDispatchAction;
      readonly engine: PatchEngineKind;
      readonly ring: DeploymentRing;
      readonly cveId: string;
      readonly kbId: string;
      readonly secretAlias: string;
      readonly endpointUrl: string;
      readonly signedOffBy?: string;
      readonly httpStatus?: number;
      readonly receiptLine: string;
    }
  | {
      readonly ok: false;
      readonly error: string;
    };

const CVE_PATTERN = /^CVE-\d{4}-\d{4,}$/;
const KB_PATTERN = /^KB\d{6,}$/;
const DEFAULT_DISPATCH_TIMEOUT_MS = 15_000;

/**
 * Resolves the encrypted API secret alias for a deployment ring, enforcing
 * strict per-ring least-privilege separation (fail-closed on reuse or missing
 * ring-specific aliases, including explicit `ring1SecretName` for Pilot).
 */
function resolveSecretAliasForRing(
  ring: DeploymentRing,
  scope: RingSecretScope
): { readonly ok: true; readonly alias: string } | { readonly ok: false; readonly error: string } {
  const r0 = scope.ring0SecretName.trim();
  const r1 = scope.ring1SecretName?.trim() || "";
  const r2 = scope.ring2SecretName.trim();

  if (!r0 || !r2) {
    return {
      ok: false,
      error: "Per-ring credential scoping requires distinct non-empty ring0SecretName and ring2SecretName.",
    };
  }
  if (r0 === r2) {
    return {
      ok: false,
      error: `Security refusal: ring-0-canary and ring-2-prod must not share the same secret alias ("${r0}").`,
    };
  }
  if (r1 && (r1 === r0 || r1 === r2)) {
    return {
      ok: false,
      error: `Security refusal: ring-1-pilot must use a distinct secret alias from ring-0-canary and ring-2-prod ("${r1}").`,
    };
  }

  if (ring === "ring-0-canary") return { ok: true, alias: r0 };
  if (ring === "ring-1-pilot") {
    if (!r1) {
      return {
        ok: false,
        error: "Per-ring credential scoping requires an explicit distinct ring1SecretName for ring-1-pilot.",
      };
    }
    return { ok: true, alias: r1 };
  }
  return { ok: true, alias: r2 };
}

/**
 * Replaces occurrences of a secret value in error/receipt strings with `[REDACTED]`.
 * Values shorter than 4 characters are skipped to avoid corrupting unrelated error text
 * with accidental single-character matches.
 */
function redactSecretValue(text: string, secretValue: string | undefined): string {
  if (!secretValue || secretValue.length < 4) return text;
  return text.split(secretValue).join("[REDACTED]");
}

/**
 * Constructs a strictly parameterized HTTPS endpoint and typed JSON payload for
 * Intune or Ansible AWX. For AWX, `parsedBase.origin` strips any userinfo, path,
 * query string, or fragment so only the fixed `/api/v2/job_templates/{id}/launch/`
 * path can ever be targeted.
 */
function buildEngineEndpointAndPayload(input: PatchRingDispatchInput):
  | { readonly ok: true; readonly url: string; readonly payload: Record<string, unknown> }
  | { readonly ok: false; readonly error: string } {
  if (input.engine === "intune") {
    const base =
      input.action === "rollback"
        ? "https://graph.microsoft.com/v1.0/deviceManagement/windowsQualityUpdateProfiles/rollback"
        : "https://graph.microsoft.com/v1.0/deviceManagement/windowsQualityUpdateProfiles";
    return {
      ok: true,
      url: base,
      payload: {
        displayName: `Arturo ${input.action.toUpperCase()} ${input.cveId} (${input.kbId}) [${input.ring}]`,
        cveId: input.cveId,
        kbId: input.kbId,
        deploymentRing: input.ring,
        action: input.action,
        expeditedUpdateSettings: {
          qualityUpdateRelease: input.kbId,
          daysUntilForcedReboot: input.ring === "ring-0-canary" ? 0 : 1,
        },
        ...(input.intuneGroupId
          ? { targetGroupId: sanitizeExternalAdvisoryText(input.intuneGroupId, 64) }
          : {}),
      },
    };
  }

  // Ansible AWX
  const rawBase = input.awxBaseUrl?.trim() ?? "";
  let parsedBase: URL;
  try {
    parsedBase = new URL(rawBase);
  } catch {
    return {
      ok: false,
      error: "Ansible AWX dispatch requires a valid HTTPS awxBaseUrl.",
    };
  }
  if (parsedBase.protocol !== "https:") {
    return { ok: false, error: "Ansible AWX awxBaseUrl must use HTTPS." };
  }
  const templateId = input.awxTemplateId;
  if (typeof templateId !== "number" || !Number.isInteger(templateId) || templateId < 1) {
    return {
      ok: false,
      error: "Ansible AWX dispatch requires a positive integer awxTemplateId.",
    };
  }

  const normalizedOrigin = parsedBase.origin;
  return {
    ok: true,
    url: `${normalizedOrigin}/api/v2/job_templates/${templateId}/launch/`,
    payload: {
      extra_vars: {
        arturo_action: input.action,
        cve_id: input.cveId,
        kb_id: input.kbId,
        deployment_ring: input.ring,
      },
    },
  };
}

/**
 * Dispatches (or dry-runs) a parameterized patch-ring deploy or rollback to
 * Microsoft Intune (Graph API) or Ansible AWX, enforcing per-ring secret
 * separation, mandatory human sign-off for `ring-2-prod`, HTTPS host allowlist,
 * and secret redaction.
 *
 * Params:
 * - input: Strongly typed dispatch specification, secret store, and HTTP fetch function.
 *
 * Returns:
 * - Structured receipt with explicit `[DRY-RUN]` / `[LIVE DISPATCH]` tag, or `{ ok: false, error }`.
 *
 * SIDE EFFECT: Performs an allowlisted authenticated HTTPS POST when `dryRun === false`.
 */
export async function dispatchPatchRing(
  input: PatchRingDispatchInput
): Promise<PatchRingDispatchResult> {
  const cveId = sanitizeExternalAdvisoryText(input.cveId, 32).toUpperCase();
  const kbId = sanitizeExternalAdvisoryText(input.kbId, 32).toUpperCase();
  if (!CVE_PATTERN.test(cveId)) {
    return { ok: false, error: `Invalid CVE identifier: "${cveId}".` };
  }
  if (!KB_PATTERN.test(kbId)) {
    return { ok: false, error: `Invalid Microsoft KB identifier: "${kbId}".` };
  }

  // 1. Enforce strict per-ring credential scoping
  const secretResolution = resolveSecretAliasForRing(input.ring, input.ringSecrets);
  if (!secretResolution.ok) {
    return secretResolution;
  }
  const secretAlias = secretResolution.alias;
  const secretRecord = getApiSecret(input.secretStore, secretAlias);
  if (!secretRecord) {
    return {
      ok: false,
      error: `Missing encrypted API secret alias "${secretAlias}" for ${input.ring}.`,
    };
  }

  // 2. Enforce mandatory cryptographically verified HUMAN sign-off bound to CVE/KB/Enterprise
  //    before ANY ring-2-prod mutation (both deploy and rollback; autonomous rollback is ring-0 only).
  let signedOffBy: string | undefined;
  if (input.ring === "ring-2-prod") {
    const taskId = input.signedOffTaskId?.trim();
    if (!taskId) {
      return {
        ok: false,
        error: `Production ring (ring-2-prod) ${input.action} refused: requires a completed Task signed off by a registered Human Worker (/task signoff).`,
      };
    }
    const job = getJob(taskId);
    if (!job) {
      return {
        ok: false,
        error: `Production ring (ring-2-prod) ${input.action} refused: sign-off Task "${taskId}" not found.`,
      };
    }
    if (input.enterpriseId && job.enterpriseId && job.enterpriseId !== input.enterpriseId) {
      return {
        ok: false,
        error: `Production ring (ring-2-prod) ${input.action} refused: sign-off Task "${taskId}" belongs to a different Enterprise.`,
      };
    }
    const standing = readResultSignOffStanding(job);
    if (standing.state !== "signed") {
      return {
        ok: false,
        error: `Production ring (ring-2-prod) ${input.action} refused: Task "${taskId}" has no verified human sign-off (standing: ${standing.state}). AI acceptance never unlocks Prod.`,
      };
    }
    const signedContext = `${job.task}\n${job.output ?? ""}`.toUpperCase();
    if (!signedContext.includes(cveId) || !signedContext.includes(kbId)) {
      return {
        ok: false,
        error: `Production ring (ring-2-prod) ${input.action} refused: sign-off Task "${taskId}" does not match requested ${cveId} (${kbId}).`,
      };
    }
    signedOffBy = standing.signOff.worker;
  }

  // 3. Build parameterized engine URL + payload (zero shell strings)
  const built = buildEngineEndpointAndPayload({ ...input, cveId, kbId });
  if (!built.ok) {
    return built;
  }

  const dryRun = input.dryRun !== false;
  const actionTag = input.action === "rollback" ? " [ROLLBACK]" : "";
  const signOffPart = signedOffBy ? ` · signed off by ${signedOffBy}` : "";

  if (dryRun) {
    const receiptLine = `[DRY-RUN]${actionTag} ${input.engine} · ${input.ring} · ${cveId} (${kbId}) · secret:${secretAlias}${signOffPart} -> ${built.url}`;
    return {
      ok: true,
      modeTag: "[DRY-RUN]",
      action: input.action,
      engine: input.engine,
      ring: input.ring,
      cveId,
      kbId,
      secretAlias,
      endpointUrl: built.url,
      ...(signedOffBy ? { signedOffBy } : {}),
      receiptLine,
    };
  }

  // 4. Execute authenticated allowlisted HTTPS POST via Arturo's secure HTTP runtime
  const timeoutMs = Math.min(
    Math.max(1000, input.timeoutMs ?? DEFAULT_DISPATCH_TIMEOUT_MS),
    DEFAULT_DISPATCH_TIMEOUT_MS
  );
  const request = createHttpPostRequest(built.url, built.payload, timeoutMs, {
    bearerTokenSecretName: secretAlias,
  });
  const response = await executeAuthenticatedHttpRequest(
    input.secretStore,
    request,
    input.fetchFn,
    undefined,
    input.resolver
  );
  if (!response.ok) {
    return {
      ok: false,
      error: redactSecretValue(
        `${input.engine} ${input.action} failed on ${input.ring} (${cveId}/${kbId}): ${response.error}`,
        secretRecord.value
      ),
    };
  }

  const receiptLine = `[LIVE DISPATCH]${actionTag} ${input.engine} · ${input.ring} · ${cveId} (${kbId}) · HTTP ${response.status} · secret:${secretAlias}${signOffPart}`;
  return {
    ok: true,
    modeTag: "[LIVE DISPATCH]",
    action: input.action,
    engine: input.engine,
    ring: input.ring,
    cveId,
    kbId,
    secretAlias,
    endpointUrl: built.url,
    ...(signedOffBy ? { signedOffBy } : {}),
    httpStatus: response.status,
    receiptLine,
  };
}

/**
 * Creates typed deterministic Procedure handlers (`patch-ring-dispatch` and
 * `patch-ring-rollback`) backed by `dispatchPatchRing`.
 *
 * Params:
 * - config: Scoped per-ring secret store and alias mapping plus optional AWX host.
 *
 * Returns:
 * - Handler map suitable for `executeDeterministicProcedure`.
 *
 * PURE: Returns handlers (invoking them performs dispatch checks and optional HTTPS POST).
 */
export function createPatchEngineProcedureHandlers(config: {
  readonly secretStore: ApiSecretStore;
  readonly ringSecrets: RingSecretScope;
  readonly enterpriseId?: string;
  readonly awxBaseUrl?: string;
  readonly resolver?: HttpHostnameResolver;
}): Readonly<Record<string, DeterministicStepHandler>> {
  const buildHandler =
    (forcedAction: PatchDispatchAction): DeterministicStepHandler =>
    async (ctx) => {
      // Only steps explicitly signed with the "execution" capability may invoke patch-engine mutations.
      if (ctx.step.capability !== "execution") {
        return {
          ok: false,
          error: `Security refusal: deterministic patch-engine step "${ctx.step.action ?? forcedAction}" requires signed capability "execution" (got "${ctx.step.capability}").`,
        };
      }

      // Signed Procedure params take strict precedence for security-sensitive fields (engine, ring, dryRun).
      const engine =
        ctx.step.params?.engine === "ansible-awx"
          ? "ansible-awx"
          : ctx.step.params?.engine === "intune"
            ? "intune"
            : undefined;
      if (!engine) {
        return {
          ok: false,
          error: 'Deterministic patch step requires signed params.engine ("intune" or "ansible-awx").',
        };
      }
      const ring = ctx.step.params?.ring as DeploymentRing | undefined;
      if (ring !== "ring-0-canary" && ring !== "ring-1-pilot" && ring !== "ring-2-prod") {
        return {
          ok: false,
          error:
            'Deterministic patch step requires signed params.ring ("ring-0-canary", "ring-1-pilot", or "ring-2-prod").',
        };
      }
      const dryRun = ctx.step.params?.dryRun === false ? false : true;
      const awxTemplateId =
        typeof ctx.step.params?.awxTemplateId === "number"
          ? ctx.step.params.awxTemplateId
          : undefined;
      const awxBaseUrl =
        typeof ctx.step.params?.awxBaseUrl === "string"
          ? ctx.step.params.awxBaseUrl
          : config.awxBaseUrl;

      const cveId =
        typeof ctx.step.params?.cveId === "string"
          ? ctx.step.params.cveId
          : typeof ctx.inputs.cveId === "string"
            ? ctx.inputs.cveId
            : "";
      const kbId =
        typeof ctx.step.params?.kbId === "string"
          ? ctx.step.params.kbId
          : typeof ctx.inputs.kbId === "string"
            ? ctx.inputs.kbId
            : "";
      const signedOffTaskId =
        typeof ctx.inputs.signedOffTaskId === "string" ? ctx.inputs.signedOffTaskId : undefined;

      const outcome = await dispatchPatchRing({
        engine,
        action: forcedAction,
        ring,
        cveId,
        kbId,
        ringSecrets: config.ringSecrets,
        ...(config.enterpriseId ? { enterpriseId: config.enterpriseId } : {}),
        ...(signedOffTaskId ? { signedOffTaskId } : {}),
        dryRun,
        ...(awxBaseUrl ? { awxBaseUrl } : {}),
        ...(awxTemplateId !== undefined ? { awxTemplateId } : {}),
        secretStore: config.secretStore,
        fetchFn: ctx.fetchFn,
        ...(config.resolver ? { resolver: config.resolver } : {}),
      });

      if (!outcome.ok) {
        return { ok: false, error: outcome.error };
      }
      return {
        ok: true,
        output: outcome,
        summary: outcome.receiptLine,
      };
    };

  return {
    "patch-ring-dispatch": buildHandler("deploy"),
    "patch-ring-rollback": buildHandler("rollback"),
  };
}

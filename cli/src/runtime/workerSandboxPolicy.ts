import type {
  Worker,
  WorkerCapability,
} from "../control/workers";

import type {
  Job,
  JobCapability,
} from "./jobQueue";

import { listEnterprises } from "../enterprise/enterpriseStore";
import { isOffTerminalPathOn } from "../offterminal/offTerminalPathState";

export const HOST_EFFECT_WORKER_CAPABILITIES = [
  "file-read",
  "file-write",
  "shell-read",
  "shell-execute",
] as const satisfies readonly WorkerCapability[];

export type WorkerSandboxMode =
  | "required"
  | "trusted-host-dev";

export type WorkerSandboxViolation = {
  readonly capabilities: WorkerCapability[];
  readonly message: string;
};

/**
 * Resolves the worker sandbox mode.
 *
 * `required` is the fail-closed default: AI Workers may not execute host
 * filesystem/process capabilities until a real sandbox runner exists.
 * `trusted-host-dev` is an explicit local-development escape hatch.
 *
 * PURE: Reads only the supplied environment-like object.
 */
export function resolveWorkerSandboxMode(
  env: NodeJS.ProcessEnv = process.env
): WorkerSandboxMode {
  const configured =
    env.ARTURO_WORKER_SANDBOX_MODE
      ?.trim()
      .toLowerCase();

  if (
    !configured ||
    configured === "required"
  ) {
    return "required";
  }

  if (configured === "trusted-host-dev") {
    return "trusted-host-dev";
  }

  throw new Error(
    "ARTURO_WORKER_SANDBOX_MODE must be required or trusted-host-dev"
  );
}

/**
 * Whether off-terminal sign-off is on for any business here: then Arturo is
 * reachable from outside this computer.
 *
 * SIDE EFFECT: Reads businesses and their off-terminal settings.
 */
export function isOffTerminalSignOffOnAnywhere(): boolean {
  return listEnterprises().some((enterprise) => isOffTerminalPathOn(enterprise.id));
}

/**
 * Why trusted-host-dev may not be used here, or undefined (fences work list
 * B8, 1 Dec 2026). It is refused when NODE_ENV is production, and when
 * off-terminal sign-off is on: in both, Arturo is not a trusted developer's
 * own computer. Refused, it counts as `required`.
 *
 * PURE: Reads only the supplied values.
 */
export function refuseTrustedHostDev(input: {
  readonly env: NodeJS.ProcessEnv;
  readonly offTerminalOn: boolean;
}): string | undefined {
  if (input.env.NODE_ENV?.trim().toLowerCase() === "production") {
    return "ARTURO_WORKER_SANDBOX_MODE=trusted-host-dev is refused because NODE_ENV is production. AI workers' file and shell work stays blocked until a sandbox runs it.";
  }
  if (input.offTerminalOn) {
    return "ARTURO_WORKER_SANDBOX_MODE=trusted-host-dev is refused because off-terminal sign-off is on, so Arturo can be reached from outside this computer. AI workers' file and shell work stays blocked until a sandbox runs it.";
  }
  return undefined;
}

/**
 * The sandbox mode actually in force: trusted-host-dev only when it is set
 * and not refused.
 *
 * PURE: Reads only the supplied values.
 */
export function effectiveWorkerSandboxMode(
  env: NodeJS.ProcessEnv,
  offTerminalOn: boolean
): WorkerSandboxMode {
  const configured = resolveWorkerSandboxMode(env);
  if (configured !== "trusted-host-dev") return configured;
  return refuseTrustedHostDev({ env, offTerminalOn }) ? "required" : configured;
}

/**
 * The warning line shown at startup when trusted-host-dev is set, refused or
 * not, or undefined when it isn't set.
 *
 * PURE: Reads only the supplied values.
 */
export function formatSandboxStartupWarning(
  env: NodeJS.ProcessEnv,
  offTerminalOn: boolean
): string | undefined {
  let configured: WorkerSandboxMode;
  try {
    configured = resolveWorkerSandboxMode(env);
  } catch (error) {
    return `Warning: ${error instanceof Error ? error.message : String(error)}. AI workers' file and shell work is blocked.`;
  }
  if (configured !== "trusted-host-dev") return undefined;
  const refused = refuseTrustedHostDev({ env, offTerminalOn });
  if (refused) return `Warning: ${refused}`;
  return "Warning: ARTURO_WORKER_SANDBOX_MODE=trusted-host-dev is on. AI workers can read and write files and run commands on this computer with no sandbox. Use it only for trusted local development, never with real client work.";
}

export function isHostEffectWorkerCapability(
  capability: JobCapability
): capability is WorkerCapability {
  return (
    HOST_EFFECT_WORKER_CAPABILITIES as readonly string[]
  ).includes(
    capability
  );
}

export function hostEffectCapabilitiesForJob(
  job: Job
): WorkerCapability[] {
  return (
    job.requiredCapabilities ??
    []
  ).filter(
    isHostEffectWorkerCapability
  );
}

/**
 * Returns a fail-closed sandbox violation for host filesystem/process work.
 *
 * PURE: Reads only supplied values.
 */
export function validateWorkerSandboxForJob(
  job: Job,
  worker: Worker<unknown, unknown>,
  env: NodeJS.ProcessEnv = process.env,
  offTerminalOn: () => boolean = isOffTerminalSignOffOnAnywhere
): WorkerSandboxViolation | undefined {
  if (worker.kind !== "ai" && worker.kind !== "workflow") {
    return undefined;
  }

  const capabilities =
    hostEffectCapabilitiesForJob(
      job
    );

  if (capabilities.length === 0) {
    return undefined;
  }

  if (
    resolveWorkerSandboxMode(
      env
    ) === "trusted-host-dev"
  ) {
    const refused = refuseTrustedHostDev({ env, offTerminalOn: offTerminalOn() });
    if (!refused) return undefined;
    return {
      capabilities,
      message: `Worker sandbox is required before Task ${job.id} can execute host capability ${capabilities.join(", ")}. ${refused}`,
    };
  }

  return {
    capabilities,
    message:
      `Worker sandbox is required before Task ${job.id} can execute host capability ` +
      `${capabilities.join(", ")}. Set ARTURO_WORKER_SANDBOX_MODE=trusted-host-dev only for trusted local development.`,
  };
}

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
import { resolveRuntimeDataDirectory } from "../storage/runtimeStoragePaths";
import { getPracticeSetting } from "../work/practiceSetting";
import { isWorkTypeLocked } from "../work/workRecord";
import { effectiveNoAi, listWorkFor } from "../work/workStore";
import { isMarkedTestFolder } from "./testFolder";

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
 * Facts used to decide whether trusted-host-dev may be used (Grace's item 3).
 * Missing a test-folder marker fails closed.
 */
export type TrustedHostDevFacts = {
  readonly offTerminalOn: boolean;
  readonly lawPractice: boolean;
  readonly hasLockedWork: boolean;
  readonly hasNoAiWork: boolean;
  readonly isTestFolder: boolean;
};

/** A developer's own test folder with nothing that refuses trusted-host-dev. PURE. */
export const TRUSTED_HOST_DEV_ALLOWED: TrustedHostDevFacts = {
  offTerminalOn: false,
  lawPractice: false,
  hasLockedWork: false,
  hasNoAiWork: false,
  isTestFolder: true,
};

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
 * Locked work, "no AI" work and a law-practice setting anywhere in this
 * data folder. Unverified work or an unverified practice setting fails
 * closed (treated as present).
 *
 * SIDE EFFECT: Reads businesses, settings and work records.
 */
export function liveSensitiveWorkFacts(): Pick<TrustedHostDevFacts, "lawPractice" | "hasLockedWork" | "hasNoAiWork"> {
  let lawPractice = false;
  let hasLockedWork = false;
  let hasNoAiWork = false;
  for (const enterprise of listEnterprises()) {
    const setting = getPracticeSetting(enterprise.id);
    if (setting.lawPractice || setting.state === "unverified") lawPractice = true;
    const listed = listWorkFor(enterprise.id);
    if (listed.unverified.length > 0) hasLockedWork = true;
    for (const work of listed.work) {
      if (isWorkTypeLocked(work, setting.customMatterTypes) || work.typeHeld) hasLockedWork = true;
      if (effectiveNoAi(work.id).noAi) hasNoAiWork = true;
    }
  }
  return { lawPractice, hasLockedWork, hasNoAiWork };
}

/**
 * The facts trusted-host-dev is refused against, read from this process.
 *
 * SIDE EFFECT: Reads the environment, businesses, work records and the data folder.
 */
export function liveTrustedHostDevFacts(
  env: NodeJS.ProcessEnv = process.env
): TrustedHostDevFacts {
  return {
    offTerminalOn: isOffTerminalSignOffOnAnywhere(),
    ...liveSensitiveWorkFacts(),
    isTestFolder: isMarkedTestFolder(resolveRuntimeDataDirectory(env)),
  };
}

/**
 * Why trusted-host-dev may not be used here, or undefined (fences work list
 * B8 and Grace's item 3, 2 Dec 2026). It is refused when NODE_ENV is
 * production, when off-terminal sign-off is on, when the data folder is not
 * marked as a test folder, and when any business here has locked work,
 * "no AI" work or the law-practice setting. Refused, it counts as `required`.
 *
 * PURE: Reads only the supplied values.
 */
export function refuseTrustedHostDev(input: { readonly env: NodeJS.ProcessEnv } & TrustedHostDevFacts): string | undefined {
  if (input.env.NODE_ENV?.trim().toLowerCase() === "production") {
    return "ARTURO_WORKER_SANDBOX_MODE=trusted-host-dev is refused because NODE_ENV is production. AI workers' file and shell work stays blocked until a sandbox runs it.";
  }
  if (input.offTerminalOn) {
    return "ARTURO_WORKER_SANDBOX_MODE=trusted-host-dev is refused because off-terminal sign-off is on, so Arturo can be reached from outside this computer. AI workers' file and shell work stays blocked until a sandbox runs it.";
  }
  if (!input.isTestFolder) {
    return "ARTURO_WORKER_SANDBOX_MODE=trusted-host-dev is refused because this data folder is not marked as a test folder. AI workers' file and shell work stays blocked until a sandbox runs it.";
  }
  if (input.lawPractice) {
    return "ARTURO_WORKER_SANDBOX_MODE=trusted-host-dev is refused because a business here is a law practice. AI workers' file and shell work stays blocked until a sandbox runs it.";
  }
  if (input.hasLockedWork) {
    return "ARTURO_WORKER_SANDBOX_MODE=trusted-host-dev is refused because this data folder has locked work. AI workers' file and shell work stays blocked until a sandbox runs it.";
  }
  if (input.hasNoAiWork) {
    return "ARTURO_WORKER_SANDBOX_MODE=trusted-host-dev is refused because this data folder has work with \"no AI\" on. AI workers' file and shell work stays blocked until a sandbox runs it.";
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
  facts: TrustedHostDevFacts
): WorkerSandboxMode {
  const configured = resolveWorkerSandboxMode(env);
  if (configured !== "trusted-host-dev") return configured;
  return refuseTrustedHostDev({ env, ...facts }) ? "required" : configured;
}

/**
 * The warning line shown at startup when trusted-host-dev is set, refused or
 * not, or undefined when it isn't set.
 *
 * PURE: Reads only the supplied values.
 */
export function formatSandboxStartupWarning(
  env: NodeJS.ProcessEnv,
  facts: TrustedHostDevFacts
): string | undefined {
  let configured: WorkerSandboxMode;
  try {
    configured = resolveWorkerSandboxMode(env);
  } catch (error) {
    return `Warning: ${error instanceof Error ? error.message : String(error)}. AI workers' file and shell work is blocked.`;
  }
  if (configured !== "trusted-host-dev") return undefined;
  const refused = refuseTrustedHostDev({ env, ...facts });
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
  facts: TrustedHostDevFacts | (() => TrustedHostDevFacts) = liveTrustedHostDevFacts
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
    const resolvedFacts = typeof facts === "function" ? facts() : facts;
    const refused = refuseTrustedHostDev({ env, ...resolvedFacts });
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

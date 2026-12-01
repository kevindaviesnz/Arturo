import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  Worker,
} from "../control/workers";

import type {
  Job,
} from "./jobQueue";

import {
  TRUSTED_HOST_DEV_ALLOWED,
  effectiveWorkerSandboxMode,
  formatSandboxStartupWarning,
  hostEffectCapabilitiesForJob,
  refuseTrustedHostDev,
  resolveWorkerSandboxMode,
  validateWorkerSandboxForJob,
} from "./workerSandboxPolicy";

const shellJob: Job = {
  id: "task-1",
  task: "Run a shell command",
  worker: "operator",
  requiredCapabilities: [
    "shell-execute",
  ],
  status: "queued",
  createdAt: 1,
};

const aiWorker: Worker<unknown, unknown> = {
  name: "operator",
  kind: "ai",
  run: function* (input: unknown) {
    return input;
  },
};

describe("workerSandboxPolicy", () => {
  it("defaults to requiring a sandbox", () => {
    expect(
      resolveWorkerSandboxMode({})
    ).toBe("required");
  });

  it("finds host filesystem and process capabilities on a Job", () => {
    expect(
      hostEffectCapabilitiesForJob(shellJob)
    ).toEqual([
      "shell-execute",
    ]);
  });

  it("fails closed for AI host capability work by default", () => {
    const violation =
      validateWorkerSandboxForJob(
        shellJob,
        aiWorker,
        {}
      );

    expect(
      violation
    ).toMatchObject({
      capabilities: [
        "shell-execute",
      ],
    });

    expect(
      violation?.message
    ).toContain(
      "Worker sandbox is required"
    );
  });

  it("allows explicit trusted-host development mode", () => {
    expect(
      validateWorkerSandboxForJob(
        shellJob,
        aiWorker,
        {
          ARTURO_WORKER_SANDBOX_MODE:
            "trusted-host-dev",
        },
        TRUSTED_HOST_DEV_ALLOWED
      )
    ).toBeUndefined();
  });

  it("rejects unknown sandbox modes", () => {
    expect(() =>
      resolveWorkerSandboxMode({
        ARTURO_WORKER_SANDBOX_MODE:
          "disabled",
      })
    ).toThrow(
      "ARTURO_WORKER_SANDBOX_MODE must be required or trusted-host-dev"
    );
  });

  describe("trusted-host-dev is refused off a trusted developer's own computer (fences work list B8)", () => {
    const trusted = { ARTURO_WORKER_SANDBOX_MODE: "trusted-host-dev" };

    it("refuses it when NODE_ENV is production, and the Task's host work stays blocked", () => {
      const env = { ...trusted, NODE_ENV: "production" };
      expect(refuseTrustedHostDev({ env, ...TRUSTED_HOST_DEV_ALLOWED })).toContain("NODE_ENV is production");
      expect(effectiveWorkerSandboxMode(env, TRUSTED_HOST_DEV_ALLOWED)).toBe("required");
      expect(validateWorkerSandboxForJob(shellJob, aiWorker, env, TRUSTED_HOST_DEV_ALLOWED)?.message).toContain("NODE_ENV is production");
    });

    it("refuses it when off-terminal sign-off is on", () => {
      const facts = { ...TRUSTED_HOST_DEV_ALLOWED, offTerminalOn: true };
      expect(refuseTrustedHostDev({ env: trusted, ...facts })).toContain("off-terminal sign-off is on");
      expect(effectiveWorkerSandboxMode(trusted, facts)).toBe("required");
      expect(validateWorkerSandboxForJob(shellJob, aiWorker, trusted, facts)?.message).toContain("off-terminal sign-off is on");
    });

    it("refuses it on a folder that is not marked as a test folder, and for locked work, no-AI work or a law practice", () => {
      expect(refuseTrustedHostDev({ env: trusted, ...TRUSTED_HOST_DEV_ALLOWED, isTestFolder: false })).toContain("not marked as a test folder");
      expect(refuseTrustedHostDev({ env: trusted, ...TRUSTED_HOST_DEV_ALLOWED, lawPractice: true })).toContain("law practice");
      expect(refuseTrustedHostDev({ env: trusted, ...TRUSTED_HOST_DEV_ALLOWED, hasLockedWork: true })).toContain("locked work");
      expect(refuseTrustedHostDev({ env: trusted, ...TRUSTED_HOST_DEV_ALLOWED, hasNoAiWork: true })).toContain("no AI");
    });

    it("still allows it on a marked test folder with off-terminal sign-off off and no locked, no-AI or law-practice work", () => {
      expect(refuseTrustedHostDev({ env: { ...trusted, NODE_ENV: "development" }, ...TRUSTED_HOST_DEV_ALLOWED })).toBeUndefined();
      expect(validateWorkerSandboxForJob(shellJob, aiWorker, trusted, TRUSTED_HOST_DEV_ALLOWED)).toBeUndefined();
    });

    it("shows a warning line at startup whenever it is set, saying whether it is refused", () => {
      expect(formatSandboxStartupWarning({}, TRUSTED_HOST_DEV_ALLOWED)).toBeUndefined();
      expect(formatSandboxStartupWarning(trusted, TRUSTED_HOST_DEV_ALLOWED)).toContain("no sandbox");
      expect(formatSandboxStartupWarning(trusted, { ...TRUSTED_HOST_DEV_ALLOWED, offTerminalOn: true })).toContain("is refused because off-terminal sign-off is on");
      expect(formatSandboxStartupWarning({ ...trusted, NODE_ENV: "production" }, TRUSTED_HOST_DEV_ALLOWED)).toContain("is refused because NODE_ENV is production");
      expect(formatSandboxStartupWarning({ ARTURO_WORKER_SANDBOX_MODE: "loose" }, TRUSTED_HOST_DEV_ALLOWED)).toContain("must be required or trusted-host-dev");
    });
  });
});

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { keyFingerprint, keySurvivesWipe, readSigningKeyStanding, rotateAutoProvisionedKey, survivingKeyLine } from "./resetSigningKey";

const made: string[] = [];
const temp = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "arturo-reset-key-"));
  made.push(dir);
  return dir;
};

/** Runs with only the given key settings in process.env, as production reads it. */
function withEnv<T>(values: Record<string, string>, run: () => T): T {
  const saved = { ...process.env };
  delete process.env.APPROVAL_SIGNING_SECRET;
  delete process.env.APPROVAL_SIGNING_SECRET_FILE;
  Object.assign(process.env, values);
  try {
    return run();
  } finally {
    for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key];
    Object.assign(process.env, saved);
  }
}

describe("the signing key on a wipe", () => {
  afterEach(() => {
    for (const dir of made.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
  });

  it("rotates the auto-provisioned key: the old one is gone and the new one differs", () => {
    const data = temp();
    fs.writeFileSync(path.join(data, "approval-signing-secret"), "old-key-0000000000000000000000000000000\n", { mode: 0o600 });
    withEnv({ ARTURO_DATA_DIRECTORY: data }, () => {
    const before = readSigningKeyStanding();
    expect(before.fingerprint).toBe(keyFingerprint("old-key-0000000000000000000000000000000"));
    expect(keySurvivesWipe(before)).toBe(false);

    const after = rotateAutoProvisionedKey();
    expect(after.fingerprint).toBeDefined();
    expect(after.fingerprint).not.toBe(before.fingerprint);
    expect(fs.readFileSync(path.join(data, "approval-signing-secret"), "utf8")).not.toContain("old-key");
    });
  });

  it("does not create a key just to read its fingerprint", () => {
    const data = temp();
    const standing = withEnv({ ARTURO_DATA_DIRECTORY: data }, () => readSigningKeyStanding());
    expect(standing.fingerprint).toBeUndefined();
    expect(fs.existsSync(path.join(data, "approval-signing-secret"))).toBe(false);
  });

  it("never touches an external key file, and says it survives", () => {
    const outside = temp();
    const file = path.join(outside, "signing-key");
    fs.writeFileSync(file, "external-key-00000000000000000000000000000\n", { mode: 0o600 });
    const { before, after } = withEnv({ ARTURO_DATA_DIRECTORY: temp(), APPROVAL_SIGNING_SECRET_FILE: file }, () => ({ before: readSigningKeyStanding(), after: rotateAutoProvisionedKey() }));
    expect(after.fingerprint).toBe(before.fingerprint);
    expect(fs.existsSync(file)).toBe(true);
    expect(keySurvivesWipe(before)).toBe(true);
    expect(survivingKeyLine(before)).toContain("forge");
  });
});

import fs from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { markBotSessionActive, resetBotSessionForTests } from "../bot/botSession";
import { setUpBusiness } from "../clients/clientCommands";
import { clearWorkers } from "../control/workers";
import { clearEnterprises, listEnterprises } from "../enterprise/enterpriseStore";
import { setClaimOnceSenderForTests, type ClaimOnceMail } from "../offterminal/claimOnceEmail";
import { RESET_REGISTRY } from "../reset/resetRegistry";
import { refuseOutsideDirectory, resolveResetPaths } from "../reset/resetPaths";
import { OWNER_CHANGE_LOOSENING_HOURS, OWNER_RECOVERY_LOCKOUT_HOURS, OWNER_RECOVERY_MAX_GUESSES } from "../runtime/chainLimits";
import { runtimeDb } from "../storage/runtimeDatabase";
import { saveOwnerRecoveryCodeRow } from "../storage/ownerRecoveryRepository";
import { addEnterprisePerson } from "../testing/cliTestSetup";
import { accountFromSession, clearSignIn, clearSignInGuesses, isOwner, listAuthorityChanges, ownerPasswordStatus, redeemInvite, setOwnerPasswordAtTerminal, signIn, turnOnSignIn } from "./companySignIn";
import { sanitizedRecordSegment, writeOutsideIdentityRecord } from "./ownerAuditRecord";
import { completeOwnerChange, requestOwnerChange } from "./ownerChange";
import { runOwnerChangeCommand } from "./ownerChangeCommand";
import {
  cancelOwnerRecovery,
  changeOwnerEmail,
  checkOwnerRecoveryCode,
  clearOwnerRecovery,
  completeOwnerRecovery,
  describeOwnerRecovery,
  getOwnerEmail,
  getOwnerRecovery,
  issueOwnerRecoveryCode,
  ownerRecoveryLockoutMs,
  ownerRecoveryRecordDirectory,
  ownerRecoveryWaitMs,
  recordOwnerEmail,
  requestOwnerRecovery,
  rotateOwnerRecoveryCode,
} from "./ownerRecoveryCode";

const PASSWORD = "a long enough password";
const NEW_PASSWORD = "a new long password";
const HOUR = 60 * 60 * 1000;

function setUp(now = Date.now()) {
  expect(setUpBusiness(["Harbour Legal", "--owner", "Amy Wise", "--about", "A practice"]).created).toBe(true);
  const enterpriseId = listEnterprises()[0].id;
  addEnterprisePerson({ enterpriseId, name: "Ben Clerk", role: "approver" });
  const turned = turnOnSignIn({ enterpriseId, owner: "Amy Wise" });
  if ("refused" in turned) throw new Error(turned.refused);
  const joined = redeemInvite({ code: turned.code, password: PASSWORD });
  if ("refused" in joined) throw new Error(joined.refused);
  const session = signIn({ name: "Amy Wise", password: PASSWORD, from: "test" });
  if ("refused" in session) throw new Error(session.refused);
  const amy = accountFromSession(session.token)!;
  const email = recordOwnerEmail({ enterpriseId, address: "amy@example.com", now: now - 12 * HOUR });
  if ("refused" in email) throw new Error(email.refused);
  const issued = issueOwnerRecoveryCode({
    enterpriseId,
    ownerWorker: "Amy Wise",
    ownerUserId: amy.userId,
    reason: "issued",
    by: "Amy Wise",
    now: now - 12 * HOUR,
  });
  if ("refused" in issued) throw new Error(issued.refused);
  return { enterpriseId, amy, code: issued.code, now };
}

const recordFiles = (): string[] => (fs.existsSync(ownerRecoveryRecordDirectory()) ? fs.readdirSync(ownerRecoveryRecordDirectory()).sort() : []);
const recordTexts = (): string => recordFiles().map((name) => fs.readFileSync(`${ownerRecoveryRecordDirectory()}/${name}`, "utf8")).join("\n");
const authorityText = (enterpriseId: string): string => listAuthorityChanges(enterpriseId).map((entry) => JSON.stringify(entry)).join("\n");
const storedRows = (enterpriseId: string): string => {
  const tables = ["owner_recovery_codes", "owner_recoveries", "owner_emails"];
  return tables.map((table) => {
    const row = runtimeDb.prepare(`SELECT record_json AS r FROM ${table} WHERE enterprise_id = ?`).get(enterpriseId) as { r: string } | undefined;
    return row?.r ?? "";
  }).join("\n");
};

describe("owner recovery code (THREAT_MODEL item 36)", () => {
  const sent: ClaimOnceMail[] = [];
  const reset = () => {
    sent.length = 0;
    setClaimOnceSenderForTests(undefined);
    fs.rmSync(ownerRecoveryRecordDirectory(), { recursive: true, force: true });
    clearOwnerRecovery();
    clearSignIn();
    clearSignInGuesses();
    resetBotSessionForTests();
    for (const table of ["identity_sessions", "enterprise_worker_memberships", "enterprise_user_memberships", "identity_users"]) runtimeDb.prepare(`DELETE FROM ${table}`).run();
    clearWorkers();
    clearEnterprises();
  };
  beforeEach(() => {
    reset();
    setClaimOnceSenderForTests(async (mail) => {
      sent.push(mail);
      return "accepted";
    });
  });
  afterEach(reset);

  it("issues a code once, stores only a salted hash, and never writes the clear code to the log, Events, or the outside record", () => {
    const { enterpriseId, code } = setUp();
    expect(code).toMatch(/^[A-Z0-9]{5}(?:-[A-Z0-9]{5}){3}$/);
    expect(storedRows(enterpriseId)).not.toContain(code);
    expect(storedRows(enterpriseId)).toContain('"hash"');
    expect(storedRows(enterpriseId)).toContain('"salt"');
    expect(authorityText(enterpriseId)).not.toContain(code);
    expect(recordTexts()).not.toContain(code);
    expect(recordTexts()).toContain("issued");
  });

  it("refuses a bare reason, a failed notice, or an email that has not been on record for 12 hours, and writes no waiting recovery", async () => {
    const now = Date.now();
    const { enterpriseId, amy, code } = setUp(now);
    expect(await requestOwnerRecovery({ enterpriseId, reason: "yes", code, now })).toMatchObject({ refused: expect.stringContaining("not only yes") });
    setClaimOnceSenderForTests(async () => "failed");
    expect(await requestOwnerRecovery({ enterpriseId, reason: "I forgot my password", code, now })).toMatchObject({ refused: expect.stringContaining("notice could not be sent") });
    expect(getOwnerRecovery(enterpriseId)).toEqual({ state: "none" });
    setClaimOnceSenderForTests(async (mail) => { sent.push(mail); return "accepted"; });
    expect(await changeOwnerEmail({ enterpriseId, actor: amy, address: "new-amy@example.com", now })).toHaveProperty("message");
    expect(await requestOwnerRecovery({ enterpriseId, reason: "I forgot my password", code, now: now + HOUR })).toMatchObject({ refused: expect.stringContaining("has been on record long enough") });
    expect(getOwnerRecovery(enterpriseId)).toEqual({ state: "none" });
  });

  it("refuses when no owner email is on record, without asking to guess the code", async () => {
    const now = Date.now();
    expect(setUpBusiness(["North Legal", "--owner", "Amy Wise", "--about", "A practice"]).created).toBe(true);
    const enterpriseId = listEnterprises().find((one) => one.name === "North Legal")!.id;
    const turned = turnOnSignIn({ enterpriseId, owner: "Amy Wise" });
    if ("refused" in turned) throw new Error(turned.refused);
    const joined = redeemInvite({ code: turned.code, password: PASSWORD });
    if ("refused" in joined) throw new Error(joined.refused);
    const session = signIn({ name: "Amy Wise", password: PASSWORD, from: "test" });
    if ("refused" in session) throw new Error(session.refused);
    const amy = accountFromSession(session.token)!;
    const issued = issueOwnerRecoveryCode({
      enterpriseId,
      ownerWorker: "Amy Wise",
      ownerUserId: amy.userId,
      reason: "issued",
      by: "Amy Wise",
      now,
    });
    if ("refused" in issued) throw new Error(issued.refused);
    expect(await requestOwnerRecovery({ enterpriseId, reason: "I forgot my password", code: issued.code, now })).toMatchObject({
      refused: expect.stringContaining("no owner email on record"),
    });
    expect(getOwnerRecovery(enterpriseId)).toEqual({ state: "none" });
  });

  it("waits 12 hours after an accepted notice to the email on record, can be cancelled by someone who can sign off, then resets only the same owner's password and shows a new code once", async () => {
    const { enterpriseId, amy, code, now } = setUp();
    const first = await requestOwnerRecovery({ enterpriseId, reason: "I forgot my password", code, now });
    expect(first).toHaveProperty("message");
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe("amy@example.com");
    expect(sent[0].text).toContain("I forgot my password");
    expect(sent[0].text).toContain("never name a new owner");
    expect(recordFiles()).toHaveLength(3); // email-set, issued, requested (email was set 12h ago)
    expect(await requestOwnerRecovery({ enterpriseId, reason: "Trying again", code, now })).toMatchObject({ refused: expect.stringContaining("already waiting") });
    await expect(completeOwnerRecovery({ enterpriseId, code, password: NEW_PASSWORD, now: now + 11 * HOUR })).resolves.toMatchObject({ refused: expect.stringContaining("can't be completed until") });
    expect(cancelOwnerRecovery({ enterpriseId, as: "Nobody", now })).toHaveProperty("refused");
    expect(cancelOwnerRecovery({ enterpriseId, as: "Ben Clerk", now: now + HOUR })).toHaveProperty("message");
    expect(await completeOwnerRecovery({ enterpriseId, code, password: NEW_PASSWORD, now: now + 13 * HOUR })).toMatchObject({ refused: expect.stringContaining("No recovery is waiting") });

    const again = now + 2 * HOUR;
    expect(await requestOwnerRecovery({ enterpriseId, reason: "I still forgot my password", code, now: again })).toHaveProperty("message");
    expect(describeOwnerRecovery(enterpriseId, again)).toContain("waiting");
    expect(await completeOwnerRecovery({ enterpriseId, code, password: "short", now: again + 12 * HOUR })).toMatchObject({ refused: expect.stringContaining("8") });
    const done = await completeOwnerRecovery({ enterpriseId, code, password: NEW_PASSWORD, now: again + 12 * HOUR });
    expect(done).toMatchObject({ message: expect.stringContaining("has been reset") });
    const newCode = "message" in done ? done.message.split("\n").find((line) => /^[A-Z0-9]{5}(?:-[A-Z0-9]{5}){3}$/.test(line)) : undefined;
    expect(newCode).toBeDefined();
    expect(newCode).not.toBe(code);
    expect(isOwner(enterpriseId, "Amy Wise")).toBe(true);
    expect(isOwner(enterpriseId, "Ben Clerk")).toBe(false);
    expect(signIn({ name: "Amy Wise", password: PASSWORD, from: "test" })).toHaveProperty("refused");
    expect(signIn({ name: "Amy Wise", password: NEW_PASSWORD, from: "test" })).toHaveProperty("token");
    // The used code no longer works; the new one does after a later start.
    expect(await checkOwnerRecoveryCode({ enterpriseId, code, now: again + 12 * HOUR })).toMatchObject({ refused: expect.stringContaining("not right") });
    expect(await checkOwnerRecoveryCode({ enterpriseId, code: newCode!, now: again + 12 * HOUR })).toEqual({ ok: true });
    expect(authorityText(enterpriseId)).not.toContain(code);
    expect(authorityText(enterpriseId)).not.toContain(newCode!);
    expect(recordTexts()).not.toContain(code);
    expect(recordTexts()).not.toContain(newCode!);
    const files = recordFiles();
    expect(files.filter((name) => name.includes(" done "))).toHaveLength(1);
    const paths = resolveResetPaths();
    expect(refuseOutsideDirectory(ownerRecoveryRecordDirectory(), paths.dataDirectory, paths.databaseFile)).toBeUndefined();
    expect(RESET_REGISTRY.find((one) => one.id === "owner-recovery")).toMatchObject({
      decision: "clear",
      tables: ["owner_recovery_codes", "owner_recoveries", "owner_emails"],
    });
    for (const entry of RESET_REGISTRY) if (entry.id === "owner-recovery" || entry.id === "sign-in") (entry as { clear: () => void }).clear();
    expect(getOwnerRecovery(enterpriseId)).toEqual({ state: "none" });
    expect(await checkOwnerRecoveryCode({ enterpriseId, code: newCode!, now: again + 13 * HOUR })).toMatchObject({ refused: expect.stringContaining("no recovery code") });
    expect(recordFiles()).toEqual(expect.arrayContaining(files));
  });

  it("locks recovery for 24 hours after 5 wrong codes, keeps the guess count when the lockout ends, and notifies the owner", async () => {
    const { enterpriseId, code, now } = setUp();
    for (let i = 0; i < OWNER_RECOVERY_MAX_GUESSES - 1; i += 1) {
      expect(await checkOwnerRecoveryCode({ enterpriseId, code: "WRONG0-WRONG-WRONG-WRONG", now: now + i })).toMatchObject({ refused: expect.stringContaining("not right") });
    }
    expect(await checkOwnerRecoveryCode({ enterpriseId, code: "WRONG0-WRONG-WRONG-WRONG", now: now + 4 })).toMatchObject({ refused: expect.stringContaining("locked until") });
    expect(sent.some((mail) => mail.subject.includes("locked"))).toBe(true);
    // A correct code is also refused during the lockout, and does not consume the code.
    expect(await checkOwnerRecoveryCode({ enterpriseId, code, now: now + HOUR })).toMatchObject({ refused: expect.stringContaining("locked until") });
    expect(await requestOwnerRecovery({ enterpriseId, reason: "I forgot my password", code, now: now + HOUR })).toMatchObject({ refused: expect.stringContaining("locked until") });
    // After 24 hours a correct code works; a further wrong guess locks again because the count is kept.
    const afterLockout = now + 4 + ownerRecoveryLockoutMs();
    expect(await checkOwnerRecoveryCode({ enterpriseId, code, now: afterLockout })).toEqual({ ok: true });
    expect(await checkOwnerRecoveryCode({ enterpriseId, code: "WRONG0-WRONG-WRONG-WRONG", now: afterLockout + 1 })).toMatchObject({ refused: expect.stringContaining("locked until") });
    process.env.ARTURO_OWNER_RECOVERY_LOCKOUT_HOURS = "0";
    process.env.ARTURO_OWNER_RECOVERY_MAX_GUESSES = "1";
    try {
      expect(OWNER_RECOVERY_LOCKOUT_HOURS).toBe(24);
      expect(OWNER_RECOVERY_MAX_GUESSES).toBe(5);
      expect(ownerRecoveryLockoutMs()).toBe(24 * HOUR);
      expect(ownerRecoveryWaitMs()).toBe(OWNER_CHANGE_LOOSENING_HOURS * HOUR);
    } finally {
      delete process.env.ARTURO_OWNER_RECOVERY_LOCKOUT_HOURS;
      delete process.env.ARTURO_OWNER_RECOVERY_MAX_GUESSES;
    }
  });

  it("lets the signed-in owner rotate the code at once, and a change of owner revokes it", async () => {
    const { enterpriseId, amy, code, now } = setUp();
    const rotated = rotateOwnerRecoveryCode({ enterpriseId, actor: amy, now });
    expect(rotated).toMatchObject({ message: expect.stringContaining("no longer works") });
    const newCode = "message" in rotated ? rotated.message.split("\n").find((line) => /^[A-Z0-9]{5}(?:-[A-Z0-9]{5}){3}$/.test(line)) : undefined;
    expect(newCode).toBeDefined();
    expect(await checkOwnerRecoveryCode({ enterpriseId, code, now })).toMatchObject({ refused: expect.stringContaining("not right") });
    expect(await checkOwnerRecoveryCode({ enterpriseId, code: newCode!, now })).toEqual({ ok: true });
    expect(rotateOwnerRecoveryCode({ enterpriseId, actor: undefined, now })).toHaveProperty("refused");

    expect(await requestOwnerChange({ enterpriseId, actor: amy, to: "Ben Clerk", reason: "Amy is retiring", notifyTo: "amy@example.com", now })).toHaveProperty("message");
    expect(completeOwnerChange({ enterpriseId, as: "Ben Clerk", password: "handover-password-1", now: now + 12 * HOUR })).toMatchObject({ message: expect.stringContaining("has set their password") });
    expect(isOwner(enterpriseId, "Ben Clerk")).toBe(true);
    expect(await checkOwnerRecoveryCode({ enterpriseId, code: newCode!, now: now + 12 * HOUR })).toMatchObject({ refused: expect.stringContaining("not right") });
  });

  it("fails closed on a working copy that does not verify, and bot mode cannot start or complete a recovery", async () => {
    const { enterpriseId, code, now } = setUp();
    await requestOwnerRecovery({ enterpriseId, reason: "I forgot my password", code, now });
    const stored = JSON.parse((runtimeDb.prepare("SELECT record_json AS r FROM owner_recoveries").get() as { r: string }).r);
    const { saveOwnerRecoveryRow } = await import("../storage/ownerRecoveryRepository");
    saveOwnerRecoveryRow(enterpriseId, JSON.stringify({ ...stored, effectiveAt: now }));
    expect(getOwnerRecovery(enterpriseId)).toEqual({ state: "unverified" });
    expect(await completeOwnerRecovery({ enterpriseId, code, password: NEW_PASSWORD, now: now + 12 * HOUR })).toMatchObject({ refused: expect.stringContaining("could not be checked") });
    expect(signIn({ name: "Amy Wise", password: PASSWORD, from: "test" })).toHaveProperty("token");

    const tampered = JSON.parse((runtimeDb.prepare("SELECT record_json AS r FROM owner_recovery_codes").get() as { r: string }).r);
    const originalHash = String(tampered.hash || "ab");
    const flippedPrefix = originalHash.startsWith("00") ? "ff" : "00";
    saveOwnerRecoveryCodeRow(enterpriseId, JSON.stringify({ ...tampered, hash: flippedPrefix + originalHash.slice(2) }));
    expect(await checkOwnerRecoveryCode({ enterpriseId, code, now })).toMatchObject({ refused: expect.stringContaining("could not be checked") });

    resetBotSessionForTests();
    markBotSessionActive();
    // Bot mode refuses recovery before touching any recovery record.
    expect(await requestOwnerRecovery({ enterpriseId, reason: "I forgot my password", code, now })).toMatchObject({ refused: expect.stringContaining("Bot mode cannot") });
    expect(await completeOwnerRecovery({ enterpriseId, code, password: NEW_PASSWORD, now: now + 12 * HOUR })).toMatchObject({ refused: expect.stringContaining("Bot mode cannot") });
    resetBotSessionForTests();
  });

  it("refuses starting an owner change while a password recovery is waiting or unverified", async () => {
    const { enterpriseId, amy, code, now } = setUp();
    expect(await requestOwnerRecovery({ enterpriseId, reason: "I forgot my password", code, now })).toHaveProperty("message");
    expect(await requestOwnerChange({ enterpriseId, actor: amy, to: "Ben Clerk", reason: "Handover", notifyTo: "amy@example.com", now })).toMatchObject({
      refused: expect.stringContaining("password recovery is already waiting"),
    });
    const stored = JSON.parse((runtimeDb.prepare("SELECT record_json AS r FROM owner_recoveries").get() as { r: string }).r);
    const { saveOwnerRecoveryRow } = await import("../storage/ownerRecoveryRepository");
    saveOwnerRecoveryRow(enterpriseId, JSON.stringify({ ...stored, reason: "tampered" }));
    expect(await requestOwnerChange({ enterpriseId, actor: amy, to: "Ben Clerk", reason: "Handover", notifyTo: "amy@example.com", now })).toMatchObject({
      refused: expect.stringContaining("password recovery could not be checked"),
    });
  });

  it("keeps password, live recovery code, and waiting recovery unchanged when the outside record folder fails", async () => {
    const { enterpriseId, amy, code, now } = setUp();
    expect(await requestOwnerRecovery({ enterpriseId, reason: "I forgot my password", code, now })).toHaveProperty("message");
    const paths = resolveResetPaths();
    const prevOutside = process.env.ARTURO_RESET_COPY_DIRECTORY;
    // Point outside records inside the data directory so refuseOutsideDirectory refuses.
    process.env.ARTURO_RESET_COPY_DIRECTORY = paths.dataDirectory;
    try {
      const completeOutcome = await completeOwnerRecovery({ enterpriseId, code, password: NEW_PASSWORD, now: now + 12 * HOUR });
      expect(completeOutcome).toMatchObject({ refused: expect.stringContaining("Nothing was changed.") });
      // Old password still works, new password does not, recovery is still waiting, and old code still verifies.
      expect(signIn({ name: "Amy Wise", password: PASSWORD, from: "test" })).toHaveProperty("token");
      expect(signIn({ name: "Amy Wise", password: NEW_PASSWORD, from: "test" })).toHaveProperty("refused");
      clearSignInGuesses();
      expect(getOwnerRecovery(enterpriseId)).toMatchObject({ state: "verified", recovery: { state: "waiting" } });
      expect(await checkOwnerRecoveryCode({ enterpriseId, code, now: now + 12 * HOUR })).toEqual({ ok: true });

      // Rotation must also leave the live code intact when the outside record folder refuses.
      const rotateOutcome = rotateOwnerRecoveryCode({ enterpriseId, actor: amy, now: now + 12 * HOUR });
      expect(rotateOutcome).toMatchObject({ refused: expect.stringContaining("Nothing was changed.") });
      expect(await checkOwnerRecoveryCode({ enterpriseId, code, now: now + 12 * HOUR })).toEqual({ ok: true });
    } finally {
      if (prevOutside === undefined) delete process.env.ARTURO_RESET_COPY_DIRECTORY;
      else process.env.ARTURO_RESET_COPY_DIRECTORY = prevOutside;
    }
  });

  it("rolls back sign-in and password in setOwnerPasswordAtTerminal when outside recovery record fails", () => {
    expect(setUpBusiness(["South Legal", "--owner", "Amy Wise", "--about", "A practice"]).created).toBe(true);
    const enterpriseId = listEnterprises().find((one) => one.name === "South Legal")!.id;
    const paths = resolveResetPaths();
    const prevOutside = process.env.ARTURO_RESET_COPY_DIRECTORY;
    process.env.ARTURO_RESET_COPY_DIRECTORY = paths.dataDirectory;
    try {
      const outcome = setOwnerPasswordAtTerminal({ enterpriseId, owner: "Amy Wise", password: PASSWORD });
      expect(outcome).toMatchObject({ refused: expect.stringContaining("Nothing was changed.") });
      expect(ownerPasswordStatus(enterpriseId)).toEqual({ state: "off" });
    } finally {
      if (prevOutside === undefined) delete process.env.ARTURO_RESET_COPY_DIRECTORY;
      else process.env.ARTURO_RESET_COPY_DIRECTORY = prevOutside;
    }
  });

  it("sanitizes enterpriseId segments when writing outside audit records", () => {
    expect(sanitizedRecordSegment("../../etc/passwd")).not.toContain("/");
    expect(sanitizedRecordSegment("../../etc/passwd")).not.toContain("..");
    const refused = writeOutsideIdentityRecord({
      directory: ownerRecoveryRecordDirectory(),
      subject: "a recovery",
      step: "issued",
      enterpriseId: "../../escape",
      record: { kind: "test" },
      at: Date.now(),
    });
    expect(refused).toBeUndefined();
    const files = recordFiles();
    expect(files.some((name) => name.includes("escape") && !name.includes(".."))).toBe(true);
  });

  it("the command asks for a reason first, then hides the code, and status mentions the email and any waiting recovery", () => {
    const { now } = setUp();
    expect(runOwnerChangeCommand(["recover"], now)[0]).toMatchObject({ label: "Refused" });
    expect(runOwnerChangeCommand(["recover", "--reason", "I forgot my password"], now)[0]).toMatchObject({ label: "Recovery code" });
    expect(runOwnerChangeCommand(["status"], now)[0].body).toContain("amy@example.com");
    expect(runOwnerChangeCommand(["email"])[0]).toMatchObject({ label: "Refused" });
    expect(runOwnerChangeCommand(["email", "--address", "amy@example.com"], now)[0]).toMatchObject({ label: "Sign in as the owner" });
    expect(runOwnerChangeCommand(["rotate-recovery"], now)[0]).toMatchObject({ label: "Sign in as the owner" });
  });
});

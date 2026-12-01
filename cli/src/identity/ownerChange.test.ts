import fs from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { setUpBusiness } from "../clients/clientCommands";
import { clearWorkers } from "../control/workers";
import { clearEnterprises, listEnterprises } from "../enterprise/enterpriseStore";
import { setClaimOnceSenderForTests, type ClaimOnceMail } from "../offterminal/claimOnceEmail";
import { RESET_REGISTRY } from "../reset/resetRegistry";
import { refuseOutsideDirectory, resolveResetPaths } from "../reset/resetPaths";
import { OWNER_CHANGE_LOOSENING_HOURS } from "../runtime/chainLimits";
import { runtimeDb } from "../storage/runtimeDatabase";
import { saveOwnerChangeRow } from "../storage/ownerChangeRepository";
import { addEnterprisePerson } from "../testing/cliTestSetup";
import { accountFromSession, clearSignIn, clearSignInGuesses, isOwner, maySignOff, ownerOnSignInRecord, redeemInvite, signIn, turnOnSignIn } from "./companySignIn";
import { cancelOwnerChange, clearOwnerChanges, completeOwnerChange, describeOwnerChange, getOwnerChange, ownerChangeRecordDirectory, ownerChangeWaitMs, requestOwnerChange } from "./ownerChange";
import { runOwnerChangeCommand } from "./ownerChangeCommand";

const PASSWORD = "a long enough password";
const HOUR = 60 * 60 * 1000;

function setUp() {
  expect(setUpBusiness(["Harbour Legal", "--owner", "Amy Wise", "--about", "A practice"]).created).toBe(true);
  const enterpriseId = listEnterprises()[0].id;
  addEnterprisePerson({ enterpriseId, name: "Ben Clerk", role: "approver" });
  addEnterprisePerson({ enterpriseId, name: "Cara Reader", role: "worker" });
  const turned = turnOnSignIn({ enterpriseId, owner: "Amy Wise" });
  if ("refused" in turned) throw new Error(turned.refused);
  const joined = redeemInvite({ code: turned.code, password: PASSWORD });
  if ("refused" in joined) throw new Error(joined.refused);
  const session = signIn({ name: "Amy Wise", password: PASSWORD, from: "test" });
  if ("refused" in session) throw new Error(session.refused);
  return { enterpriseId, amy: accountFromSession(session.token)! };
}

const recordFiles = (): string[] => (fs.existsSync(ownerChangeRecordDirectory()) ? fs.readdirSync(ownerChangeRecordDirectory()).sort() : []);

describe("change of owner (THREAT_MODEL item 4)", () => {
  const sent: ClaimOnceMail[] = [];
  const reset = () => {
    sent.length = 0;
    setClaimOnceSenderForTests(undefined);
    fs.rmSync(ownerChangeRecordDirectory(), { recursive: true, force: true });
    clearOwnerChanges(); clearSignIn(); clearSignInGuesses();
    for (const table of ["identity_sessions", "enterprise_worker_memberships", "enterprise_user_memberships", "identity_users"]) runtimeDb.prepare(`DELETE FROM ${table}`).run();
    clearWorkers(); clearEnterprises();
  };
  beforeEach(() => { reset(); setClaimOnceSenderForTests(async (mail) => { sent.push(mail); return "accepted"; }); });
  afterEach(reset);

  it("refuses anyone but the signed-in owner, a bare reason, a bad address, a non-signer or a failed notice, and writes nothing", async () => {
    const { enterpriseId, amy } = setUp();
    const ask = (over: Partial<Parameters<typeof requestOwnerChange>[0]>) => requestOwnerChange({ enterpriseId, actor: amy, to: "Ben Clerk", reason: "Amy is retiring", notifyTo: "amy@example.com", ...over });
    expect(await ask({ actor: undefined })).toHaveProperty("refused");
    expect(await ask({ actor: { ...amy, roles: new Map([[enterpriseId, "member" as const]]) } })).toHaveProperty("refused");
    expect(await ask({ reason: "yes" })).toMatchObject({ refused: expect.stringContaining("not only yes") });
    expect(await ask({ notifyTo: "nobody" })).toHaveProperty("refused");
    expect(await ask({ to: "Nobody Here" })).toHaveProperty("refused");
    expect(await ask({ to: "Cara Reader" })).toMatchObject({ refused: expect.stringContaining("cannot sign off") });
    expect(await ask({ to: "Amy Wise" })).toMatchObject({ refused: expect.stringContaining("already the owner") });
    setClaimOnceSenderForTests(async () => "failed");
    expect(await ask({})).toMatchObject({ refused: expect.stringContaining("notice could not be sent") });
    expect(getOwnerChange(enterpriseId)).toEqual({ state: "none" });
    expect(recordFiles()).toEqual([]);
    expect(isOwner(enterpriseId, "Amy Wise")).toBe(true);
  });

  it("waits 12 hours after an accepted notice, can be cancelled, then the new owner completes it; every step is recorded outside the data folder and survives /reset", async () => {
    const { enterpriseId, amy } = setUp();
    const now = Date.now();
    const first = await requestOwnerChange({ enterpriseId, actor: amy, to: "Ben Clerk", reason: "Amy is retiring", notifyTo: "amy@example.com", now });
    expect(first).toHaveProperty("message");
    expect(sent).toHaveLength(1);
    expect(sent[0].text).toContain("Amy is retiring");
    expect(recordFiles()).toHaveLength(1);
    expect(await requestOwnerChange({ enterpriseId, actor: amy, to: "Ben Clerk", reason: "Again", notifyTo: "amy@example.com", now })).toMatchObject({ refused: expect.stringContaining("already waiting") });

    expect(completeOwnerChange({ enterpriseId, as: "Ben Clerk", password: "handover-password-1", now: now + 11 * HOUR })).toMatchObject({ refused: expect.stringContaining("can't be completed until") });
    expect(isOwner(enterpriseId, "Ben Clerk")).toBe(false);
    expect(cancelOwnerChange({ enterpriseId, as: "Cara Reader", now })).toHaveProperty("refused");
    expect(cancelOwnerChange({ enterpriseId, as: "Ben Clerk", now: now + HOUR })).toHaveProperty("message");
    expect(completeOwnerChange({ enterpriseId, as: "Ben Clerk", password: "handover-password-1", now: now + 13 * HOUR })).toMatchObject({ refused: expect.stringContaining("No change of owner is waiting") });
    expect(recordFiles()).toHaveLength(2);

    const again = now + 2 * HOUR;
    expect(await requestOwnerChange({ enterpriseId, actor: amy, to: "Ben Clerk", reason: "Amy is retiring after all", notifyTo: "amy@example.com", now: again })).toHaveProperty("message");
    expect(describeOwnerChange(enterpriseId, again)).toContain("waiting");
    expect(completeOwnerChange({ enterpriseId, as: "Amy Wise", password: "handover-password-1", now: again + 12 * HOUR })).toMatchObject({ refused: expect.stringContaining("Only Ben Clerk") });
    expect(completeOwnerChange({ enterpriseId, as: "Ben Clerk", password: "short", now: again + 12 * HOUR })).toMatchObject({ refused: expect.stringContaining("10") });
    expect(isOwner(enterpriseId, "Amy Wise")).toBe(true);
    expect(completeOwnerChange({ enterpriseId, as: "Ben Clerk", password: "handover-password-1", now: again + 12 * HOUR })).toMatchObject({ message: expect.stringContaining("has set their password") });
    expect(isOwner(enterpriseId, "Ben Clerk")).toBe(true);
    expect(signIn({ name: "Ben Clerk", password: "handover-password-1", from: "test" })).toHaveProperty("token");
    expect(isOwner(enterpriseId, "Amy Wise")).toBe(false);
    expect(ownerOnSignInRecord(enterpriseId)?.worker).toBe("Ben Clerk");
    expect(maySignOff(enterpriseId, "Amy Wise")).toBe(true);
    const files = recordFiles();
    expect(files).toHaveLength(4);
    expect(files.filter((name) => name.includes(" done "))).toHaveLength(1);

    // The record is outside the data folder, and /reset's clears leave it.
    const paths = resolveResetPaths();
    expect(refuseOutsideDirectory(ownerChangeRecordDirectory(), paths.dataDirectory, paths.databaseFile)).toBeUndefined();
    expect(RESET_REGISTRY.find((one) => one.id === "owner-changes")).toMatchObject({ decision: "clear", tables: ["owner_changes"] });
    for (const entry of RESET_REGISTRY) if (entry.id === "owner-changes" || entry.id === "sign-in") (entry as { clear: () => void }).clear();
    expect(getOwnerChange(enterpriseId)).toEqual({ state: "none" });
    expect(recordFiles()).toEqual(files);
    const done = JSON.parse(fs.readFileSync(`${ownerChangeRecordDirectory()}/${files.find((name) => name.includes(" done "))}`, "utf8"));
    expect(done).toMatchObject({ kind: "arturo-owner-change-record", step: "done", business: "Harbour Legal", from: "Amy Wise", to: "Ben Clerk", reason: "Amy is retiring after all" });
  });

  it("fails closed on a working copy that does not verify, and no setting shortens the wait", async () => {
    const { enterpriseId, amy } = setUp();
    process.env.ARTURO_OWNER_CHANGE_HOURS = "0";
    try {
      expect(OWNER_CHANGE_LOOSENING_HOURS).toBe(12);
      expect(ownerChangeWaitMs()).toBe(12 * HOUR);
    } finally {
      delete process.env.ARTURO_OWNER_CHANGE_HOURS;
    }
    const now = Date.now();
    await requestOwnerChange({ enterpriseId, actor: amy, to: "Ben Clerk", reason: "Amy is retiring", notifyTo: "amy@example.com", now });
    const stored = JSON.parse((runtimeDb.prepare("SELECT record_json AS r FROM owner_changes").get() as { r: string }).r);
    saveOwnerChangeRow(enterpriseId, JSON.stringify({ ...stored, effectiveAt: now }));
    expect(getOwnerChange(enterpriseId)).toEqual({ state: "unverified" });
    expect(completeOwnerChange({ enterpriseId, as: "Ben Clerk", password: "handover-password-1", now: now + HOUR })).toMatchObject({ refused: expect.stringContaining("could not be checked") });
    expect(isOwner(enterpriseId, "Amy Wise")).toBe(true);
  });

  it("the command asks the owner to sign in before a request, and checks its arguments first", () => {
    setUp();
    expect(runOwnerChangeCommand(["request", "--to", "Ben Clerk"])[0]).toMatchObject({ label: "Refused" });
    expect(runOwnerChangeCommand(["request", "--to", "Ben Clerk", "--reason", "Retiring", "--notify-to", "amy@example.com"])[0]).toMatchObject({ label: "Sign in as the owner" });
    expect(runOwnerChangeCommand(["status"])[0].body).toContain("The owner is Amy Wise.");
    expect(runOwnerChangeCommand(["complete"])[0]).toMatchObject({ label: "Refused" });
  });
});

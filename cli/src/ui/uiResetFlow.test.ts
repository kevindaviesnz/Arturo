import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { setUpBusiness } from "../clients/clientCommands";
import { clearWorkers } from "../control/workers";
import { clearEnterprises, listEnterprises } from "../enterprise/enterpriseStore";
import { accountFromSession, clearSignIn, clearSignInGuesses, redeemInvite, signIn, turnOnSignIn } from "../identity/companySignIn";
import { clearIdentityRecords } from "../identity/organisationIdentity";
import { clearApprovalChains, storeApprovalChain } from "../runtime/approvalChainStore";
import { listRuntimeEventStore } from "../runtime/runtimeEventStore";
import { clearKeepSignedRecords, tightenKeepSignedRecords } from "../reset/keepSignedRecords";
import { resolveResetPaths } from "../reset/resetPaths";
import { clearEverything } from "../reset/resetRegistry";
import { loadAllResultSignOffs, saveResultSignOff } from "../storage/resultSignOffRepository";
import { answerResetFlow, clearResetFlow, startResetFlow } from "./uiResetFlow";
import { isOwnerSignInSecret } from "./uiOwnerSignIn";
import { routeUiLine } from "./uiLineRouter";

const PASSWORD = "a long enough password";

function businessWithSignIn(name: string, owner: string): string {
  expect(setUpBusiness([name, "--owner", owner, "--about", "A business"]).created).toBe(true);
  const enterpriseId = listEnterprises().find((one) => one.name === name)!.id;
  const turned = turnOnSignIn({ enterpriseId, owner });
  if ("refused" in turned) throw new Error(turned.refused);
  const joined = redeemInvite({ code: turned.code, password: PASSWORD });
  if ("refused" in joined) throw new Error(joined.refused);
  return enterpriseId;
}

function signedRecords(): void {
  saveResultSignOff({ jobId: "task-9", jobCreatedAt: 1, worker: "Amy Wise", resultSha256: "abc", timestamp: Date.parse("2026-11-20T01:00:00Z"), signature: "sig-1" });
  storeApprovalChain({ jobId: "task-9", requiredApprovals: 1, status: "approved", decisions: [{ worker: "Amy Wise", decision: "approved", timestamp: Date.parse("2026-11-19T01:00:00Z") }] });
}

async function signInAsOwner(name: string, password = PASSWORD) {
  const asked = startResetFlow();
  expect(asked[0].body).toContain("Your name:");
  await answerResetFlow(name);
  expect(isOwnerSignInSecret()).toBe(true);
  return answerResetFlow(password);
}

const records = () => fs.existsSync(resolveResetPaths().recordDirectory) ? fs.readdirSync(resolveResetPaths().recordDirectory) : [];

describe("/reset in the maintained terminal", () => {
  const reset = () => {
    clearResetFlow();
    clearEverything();
    clearSignIn();
    clearSignInGuesses();
    clearIdentityRecords();
    clearWorkers();
    clearEnterprises();
    clearApprovalChains();
    clearKeepSignedRecords();
    fs.rmSync(resolveResetPaths().outsideDirectory, { recursive: true, force: true });
  };
  beforeEach(reset);
  afterEach(reset);

  it("refuses a wrong password without showing any records", async () => {
    businessWithSignIn("Harbour Legal", "Amy Wise");
    signedRecords();
    const reply = await signInAsOwner("Amy Wise", "the wrong password!!");
    expect(reply?.[0].body).toBe("Only the owner can wipe Arturo. Nothing was deleted.");
    expect(loadAllResultSignOffs()).toHaveLength(1);
  });

  it("warns with real counts, signed records first, and the folder and database", async () => {
    businessWithSignIn("Harbour Legal", "Amy Wise");
    signedRecords();
    const warning = (await signInAsOwner("Amy Wise"))![0].body;
    expect(warning.startsWith("Wipe everything in Arturo?")).toBe(true);
    expect(warning).toContain("There is no undo.");
    expect(warning.indexOf("1 sign-off and 1 go-ahead")).toBeLessThan(warning.indexOf("the full history"));
    expect(warning).toContain("Harbour Legal");
    expect(warning).toContain("limitation or court dates");
    expect(warning).toContain(resolveResetPaths().dataDirectory);
    expect(warning).toContain("Not undone: anything already sent outside Arturo");
    expect(warning).toContain("1 Save a copy of signed records");
    expect(warning).toContain('"no copy"');
    expect(warning).toContain("client information");
  });

  it("never skips the copy on a bare 2, yes or y", async () => {
    businessWithSignIn("Harbour Legal", "Amy Wise");
    signedRecords();
    await signInAsOwner("Amy Wise");
    const reply = await answerResetFlow("yes");
    expect(reply?.[0].body).toContain("nothing was deleted");
    expect(await answerResetFlow("Harbour Legal")).toBeUndefined();
    expect(loadAllResultSignOffs()).toHaveLength(1);
  });

  it("saves and checks a copy, refuses a bare yes, then wipes on the business name after writing the record", async () => {
    businessWithSignIn("Harbour Legal", "Amy Wise");
    signedRecords();
    await signInAsOwner("Amy Wise");
    const saved = (await answerResetFlow("1"))![0].body;
    expect(saved).toContain("Copy saved: 1 sign-off, 1 go-ahead");
    const folder = /Folder: (.+)/.exec(saved)![1];
    const manifest = JSON.parse(fs.readFileSync(path.join(folder, "manifest.json"), "utf8"));
    expect(Object.keys(manifest.files)).toEqual(expect.arrayContaining(["README.txt", "signed-records.txt", "sign-offs.json", "go-aheads.json", "events.json", "passkeys.json", "verification.json"]));
    expect(fs.readFileSync(path.join(folder, "signed-records.txt"), "utf8")).toContain("Signed off by Name typed: Amy Wise (not checked)");
    expect(fs.existsSync(path.join(folder, "signing-key-SECRET.txt"))).toBe(false);

    const yes = await answerResetFlow("yes");
    expect(yes?.[0].body).toBe("That isn't the business name, so nothing was deleted. Type Harbour Legal to wipe, or b to go back.");
    expect(loadAllResultSignOffs()).toHaveLength(1);

    const done = (await answerResetFlow("  harbour legal "))![0];
    expect(done.label).toBe("Records deleted");
    expect(done.body).toContain("were deleted");
    expect(done.body).not.toContain("as though you had just installed it");
    expect(done.body).toContain(folder);
    expect(loadAllResultSignOffs()).toHaveLength(0);
    expect(listEnterprises()).toHaveLength(0);

    const [recordFile] = records();
    const record = JSON.parse(fs.readFileSync(path.join(resolveResetPaths().recordDirectory, recordFile), "utf8"));
    expect(record).toMatchObject({ ranBy: "Amy Wise", verifiedOwner: true, businesses: ["Harbour Legal"], destroyed: { signOffs: 1, goAheads: 1 }, copy: { taken: true, folder } });
    expect(record.atNz).toMatch(/NZ[DS]T/);
    expect(JSON.stringify(record)).not.toContain("task-9");
    // The reset Event is the first in the fresh log.
    expect(listRuntimeEventStore()[0]?.type).toBe("runtime.reset");
  });

  it("skips the copy only on the typed phrase, and says no copy was saved", async () => {
    businessWithSignIn("Harbour Legal", "Amy Wise");
    signedRecords();
    await signInAsOwner("Amy Wise");
    const skipped = (await answerResetFlow("no copy"))![0].body;
    expect(skipped).toContain("No copy saved.");
    const done = (await answerResetFlow("Harbour Legal"))![0].body;
    expect(done).toContain("No copy was saved.");
    expect(loadAllResultSignOffs()).toHaveLength(0);
  });

  it("refuses the no-copy phrase while signed records are set to be kept", async () => {
    const enterpriseId = businessWithSignIn("Harbour Legal", "Amy Wise");
    const session = signIn({ name: "Amy Wise", password: PASSWORD, from: "test" });
    if ("refused" in session) throw new Error(session.refused);
    expect(tightenKeepSignedRecords({ enterpriseId, what: "keep-on", actor: accountFromSession(session.token) })).toHaveProperty("message");
    signedRecords();
    await signInAsOwner("Amy Wise");
    const reply = (await answerResetFlow("no copy"))![0].body;
    expect(reply).toBe("A checked copy is required, because signed records at Harbour Legal are set to be kept. Nothing was deleted.");
    expect(loadAllResultSignOffs()).toHaveLength(1);
  });

  it("refuses altogether while a legal hold is recorded, even for the owner", async () => {
    const enterpriseId = businessWithSignIn("Harbour Legal", "Amy Wise");
    const session = signIn({ name: "Amy Wise", password: PASSWORD, from: "test" });
    if ("refused" in session) throw new Error(session.refused);
    expect(tightenKeepSignedRecords({ enterpriseId, what: "legal-hold", note: "IRD audit of the 2025 year", actor: accountFromSession(session.token) })).toHaveProperty("message");
    signedRecords();
    const reply = (await signInAsOwner("Amy Wise"))![0].body;
    expect(reply).toBe("A legal hold is recorded at Harbour Legal, so Arturo can't be wiped. Nothing was deleted.");
    expect(reply).not.toContain("You'll lose");
    expect(loadAllResultSignOffs()).toHaveLength(1);
  });

  it("asks for every business name in turn when there are several", async () => {
    businessWithSignIn("Harbour Legal", "Amy Wise");
    const second = businessWithSignIn("Silverdale Publishing", "Amy Wise 2");
    expect(second).toBeTruthy();
    // Amy Wise owns only the first business, so she is refused.
    const reply = await signInAsOwner("Amy Wise");
    expect(reply?.[0].body).toBe("Only the owner can wipe Arturo. Nothing was deleted.");
    expect(listEnterprises()).toHaveLength(2);
  });

  it("writes nothing and wipes nothing when the reset record cannot be written", async () => {
    businessWithSignIn("Harbour Legal", "Amy Wise");
    const outside = resolveResetPaths().outsideDirectory;
    fs.mkdirSync(outside, { recursive: true });
    fs.writeFileSync(path.join(outside, "reset records"), "a file where the folder should be");
    await signInAsOwner("Amy Wise");
    const done = (await answerResetFlow("Harbour Legal"))![0];
    expect(done.label).toBe("Nothing deleted");
    expect(done.body).toContain("Couldn't write the reset record, so nothing was deleted.");
    expect(listEnterprises()).toHaveLength(1);
  });

  it("ends on the second wrong name with nothing deleted", async () => {
    businessWithSignIn("Harbour Legal", "Amy Wise");
    await signInAsOwner("Amy Wise");
    await answerResetFlow("Harbor Legal");
    const second = (await answerResetFlow("Harbour"))![0].body;
    expect(second).toBe("Nothing deleted.");
    expect(await answerResetFlow("Harbour Legal")).toBeUndefined();
    expect(listEnterprises()).toHaveLength(1);
  });

  it("takes a password that starts with a slash as the answer, never as a command, and never shows it", async () => {
    businessWithSignIn("Harbour Legal", "Amy Wise");
    startResetFlow();
    await routeUiLine("Amy Wise");
    const reply = await routeUiLine("/reset-and-more-secret");
    expect(reply.route).toBe("confirmation");
    expect(JSON.stringify(reply.entries)).not.toContain("reset-and-more-secret");
    expect(reply.entries[0].body).toBe("Only the owner can wipe Arturo. Nothing was deleted.");
    expect(listEnterprises()).toHaveLength(1);
  });

  it("stops with nothing deleted when the copy can't be saved", async () => {
    businessWithSignIn("Harbour Legal", "Amy Wise");
    signedRecords();
    await signInAsOwner("Amy Wise");
    const outside = resolveResetPaths().outsideDirectory;
    fs.mkdirSync(path.dirname(outside), { recursive: true });
    fs.writeFileSync(outside, "a file where the copies folder should be");
    const reply = (await answerResetFlow("1"))![0];
    expect(reply.body.startsWith("Couldn't save the copy. Nothing was deleted.")).toBe(true);
    expect(await answerResetFlow("Harbour Legal")).toBeUndefined();
    expect(loadAllResultSignOffs()).toHaveLength(1);
    fs.rmSync(outside, { force: true });
  });
});

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { setUpBusiness } from "../clients/clientCommands";
import { clearWorkers } from "../control/workers";
import { clearEnterprises, listEnterprises } from "../enterprise/enterpriseStore";
import {
  clearSignIn,
  clearSignInGuesses,
  issueInvite,
  OWNER_CHANGE_ON_PAGE,
  OWNER_RESET_REFUSAL,
  ownerPasswordStatus,
  redeemInvite,
  setOwnerPasswordAtTerminal,
  setPasswordWithInviteCode,
  signIn,
  turnOnSignIn,
} from "../identity/companySignIn";
import { clearIdentityRecords } from "../identity/organisationIdentity";
import { clearOwnerRecovery } from "../identity/ownerRecoveryCode";
import { addEnterprisePerson } from "../testing/cliTestSetup";
import { clearResetFlow } from "./uiResetFlow";
import {
  activeOwnerPromptKind,
  answerDecisionOrHandoverPassword,
  clearOwnerSignIn,
  isOwnerSignInOpen,
  isOwnerSignInSecret,
  startOwnerPassword,
  startOwnerSignIn,
  startRecoveryCode,
} from "./uiOwnerSignIn";
import { routeUiLine } from "./uiLineRouter";
import { OWNER_PASSWORD_USAGE, runOwnerPasswordCommand } from "./uiOwnerPasswordCommand";

/**
 * Demo 1 Dec 2026, must-fix 3: the owner's sign-in sent people to the company
 * page (removed 24 Nov) for a password, and nothing could set one. The
 * terminal's /owner-password now does, with every password line hidden.
 */
const PASSWORD = "a long enough password";
const NEW_PASSWORD = "another long password";

const reset = () => {
  clearResetFlow();
  clearOwnerSignIn();
  clearOwnerRecovery();
  clearSignIn();
  clearSignInGuesses();
  clearIdentityRecords();
  clearWorkers();
  clearEnterprises();
};

function business(name = "Harbour Legal"): string {
  expect(setUpBusiness([name, "--owner", "Amy Wise", "--about", "A law practice"]).created).toBe(true);
  return listEnterprises().find((one) => one.name === name)!.id;
}

const say = async (line: string) => (await routeUiLine(line)).entries;
const text = (entries: readonly { label: string; body: string }[]) => entries.map((one) => `${one.label}: ${one.body}`).join("\n");

describe("setOwnerPasswordAtTerminal", () => {
  beforeEach(reset);
  afterEach(reset);

  it("with sign-in off, names a person who can sign off as owner, turns sign-in on and sets the password", () => {
    const enterpriseId = business();
    addEnterprisePerson({ enterpriseId, name: "Amy Wise", role: "approver" });
    expect(ownerPasswordStatus(enterpriseId)).toEqual({ state: "off" });

    const outcome = setOwnerPasswordAtTerminal({ enterpriseId, owner: "Amy Wise", password: PASSWORD });
    expect(outcome).toMatchObject({ owner: "Amy Wise", turnedOn: true, recoveryCode: expect.stringMatching(/^[A-Z0-9]{5}(?:-[A-Z0-9]{5}){3}$/) });
    expect(ownerPasswordStatus(enterpriseId)).toMatchObject({ state: "has-password", owner: "Amy Wise" });
    expect("token" in signIn({ name: "Amy Wise", password: PASSWORD, from: "terminal" })).toBe(true);
  });

  it("refuses, changing nothing, an owner who is not a person here or cannot sign off, a short password, or no name", () => {
    const enterpriseId = business();
    addEnterprisePerson({ enterpriseId, name: "Dana Editor", role: "worker" });
    expect(setOwnerPasswordAtTerminal({ enterpriseId, owner: "Nobody Here", password: PASSWORD })).toEqual({ refused: expect.stringContaining("Nobody called Nobody Here works at Harbour Legal") });
    expect(setOwnerPasswordAtTerminal({ enterpriseId, owner: "Dana Editor", password: PASSWORD })).toEqual({ refused: expect.stringContaining("cannot sign off work") });
    expect(setOwnerPasswordAtTerminal({ enterpriseId, password: PASSWORD })).toEqual({ refused: expect.stringContaining("Say who owns Harbour Legal") });
    expect(setOwnerPasswordAtTerminal({ enterpriseId, owner: "Dana Editor", password: "short" })).toEqual({ refused: expect.stringContaining("Nothing was changed.") });
    expect(ownerPasswordStatus(enterpriseId)).toEqual({ state: "off" });
  });

  it("with sign-in on and no password yet, sets it for the recorded owner only", () => {
    const enterpriseId = business();
    addEnterprisePerson({ enterpriseId, name: "Amy Wise", role: "approver" });
    const turned = turnOnSignIn({ enterpriseId, owner: "Amy Wise" });
    if ("refused" in turned) throw new Error(turned.refused);
    expect(ownerPasswordStatus(enterpriseId)).toMatchObject({ state: "no-password", owner: "Amy Wise" });

    // The name given is ignored: the owner on record is the one who gets it,
    // and their first password also issues their one-time recovery code.
    expect(setOwnerPasswordAtTerminal({ enterpriseId, owner: "Someone Else", password: PASSWORD })).toEqual({
      owner: "Amy Wise",
      turnedOn: false,
      recoveryCode: expect.stringMatching(/^[A-Z0-9]{5}(?:-[A-Z0-9]{5}){3}$/),
    });
    expect("token" in signIn({ name: "Amy Wise", password: PASSWORD, from: "terminal" })).toBe(true);
  });

  it("with a password set, changes it only with the current one", () => {
    const enterpriseId = business();
    addEnterprisePerson({ enterpriseId, name: "Amy Wise", role: "approver" });
    const turned = turnOnSignIn({ enterpriseId, owner: "Amy Wise" });
    if ("refused" in turned) throw new Error(turned.refused);
    expect("token" in redeemInvite({ code: turned.code, password: PASSWORD })).toBe(true);

    expect(setOwnerPasswordAtTerminal({ enterpriseId, password: NEW_PASSWORD })).toEqual({ refused: "Type your current password first. Nothing was changed." });
    expect(setOwnerPasswordAtTerminal({ enterpriseId, password: NEW_PASSWORD, currentPassword: "not the password!!" })).toEqual({ refused: expect.stringContaining("Nothing was changed.") });
    expect("token" in signIn({ name: "Amy Wise", password: PASSWORD, from: "terminal" })).toBe(true);
    clearSignInGuesses();

    expect(setOwnerPasswordAtTerminal({ enterpriseId, password: NEW_PASSWORD, currentPassword: PASSWORD })).toEqual({ owner: "Amy Wise", turnedOn: false });
    expect("refused" in signIn({ name: "Amy Wise", password: PASSWORD, from: "terminal" })).toBe(true);
    clearSignInGuesses();
    expect("token" in signIn({ name: "Amy Wise", password: NEW_PASSWORD, from: "terminal" })).toBe(true);
  });

  it("uses an invite code from npm run identity, once", () => {
    const enterpriseId = business();
    addEnterprisePerson({ enterpriseId, name: "Amy Wise", role: "approver" });
    const turned = turnOnSignIn({ enterpriseId, owner: "Amy Wise" });
    if ("refused" in turned) throw new Error(turned.refused);
    expect(setPasswordWithInviteCode({ code: turned.code, password: PASSWORD })).toEqual({ name: "Amy Wise" });
    expect(setPasswordWithInviteCode({ code: turned.code, password: NEW_PASSWORD })).toEqual({ refused: expect.stringContaining("Nothing was changed.") });
    expect("token" in signIn({ name: "Amy Wise", password: PASSWORD, from: "terminal" })).toBe(true);
    // Owner fence (THREAT_MODEL item 4): once the owner has a password, the
    // trusted host can no longer issue them a new code, which would reset it.
    expect(issueInvite({ enterpriseId, person: "Amy Wise", actor: undefined })).toEqual({ refused: OWNER_RESET_REFUSAL });
  });

  it("no longer points anyone at the removed company page", () => {
    expect(OWNER_CHANGE_ON_PAGE).not.toMatch(/company page/i);
    expect(OWNER_CHANGE_ON_PAGE).toContain("Nothing was changed.");
  });
});

describe("/owner-password at the terminal", () => {
  beforeEach(reset);
  afterEach(reset);

  it("asks who owns the business, then the password twice, hiding both, and the owner can then sign in", async () => {
    const enterpriseId = business();
    addEnterprisePerson({ enterpriseId, name: "Amy Wise", role: "approver" });

    const opened = text(await say('/owner-password --enterprise "Harbour Legal"'));
    expect(opened).toContain("Harbour Legal has no owner password yet");
    expect(opened).toContain("Who owns Harbour Legal?");
    expect(opened).toContain("People who can sign off: Amy Wise");
    // The name is not a secret; Enter alone picks nobody.
    expect(isOwnerSignInSecret()).toBe(false);
    expect(text(await say(""))).toContain("Who owns Harbour Legal?");

    expect(text(await say("Amy Wise"))).toContain("Choose a password of at least 10 characters");
    expect(isOwnerSignInSecret()).toBe(true);
    const typedOnce = await routeUiLine(PASSWORD);
    expect(typedOnce.route).toBe("confirmation");
    expect(text(typedOnce.entries)).not.toContain(PASSWORD);
    expect(isOwnerSignInSecret()).toBe(true);
    const done = text(await say(PASSWORD));
    expect(done).toContain("Password set");
    expect(done).toContain('signs in here with the name "Amy Wise"');
    expect(done).toContain("Sign-in is now on for Harbour Legal");
    expect(done).not.toContain(PASSWORD);
    expect(isOwnerSignInSecret()).toBe(false);
    expect(ownerPasswordStatus(enterpriseId)).toMatchObject({ state: "has-password", owner: "Amy Wise" });
  });

  it("writes nothing when the two passwords differ, or on q", async () => {
    const enterpriseId = business();
    addEnterprisePerson({ enterpriseId, name: "Amy Wise", role: "approver" });
    await say("/owner-password");
    await say("Amy Wise");
    await say(PASSWORD);
    expect(text(await say(NEW_PASSWORD))).toContain("The two passwords don't match. Nothing was changed.");
    expect(ownerPasswordStatus(enterpriseId)).toEqual({ state: "off" });

    await say("/owner-password");
    expect(text(await say("q"))).toContain("Nothing was changed.");
    expect(ownerPasswordStatus(enterpriseId)).toEqual({ state: "off" });
  });

  it("takes an invite code, hidden, with --code", async () => {
    const enterpriseId = business();
    addEnterprisePerson({ enterpriseId, name: "Amy Wise", role: "approver" });
    const turned = turnOnSignIn({ enterpriseId, owner: "Amy Wise" });
    if ("refused" in turned) throw new Error(turned.refused);

    expect(text(await say("/owner-password --code"))).toContain("Type the invite code");
    expect(isOwnerSignInSecret()).toBe(true);
    expect(text(await say(turned.code))).not.toContain(turned.code);
    await say(PASSWORD);
    expect(text(await say(PASSWORD))).toContain("Password set");
    expect("token" in signIn({ name: "Amy Wise", password: PASSWORD, from: "terminal" })).toBe(true);
  });

  it("shows its usage for anything else", () => {
    business();
    expect(runOwnerPasswordCommand(["--code", "extra"])[0]!.body).toBe(OWNER_PASSWORD_USAGE);
    expect(runOwnerPasswordCommand(["stray"])[0]!.body).toBe(OWNER_PASSWORD_USAGE);
  });

  it("the owner sign-in now points at /owner-password, not the company page", () => {
    business();
    const asked = startOwnerSignIn("wipe Arturo", () => []);
    expect(asked[0]!.body).toContain("/owner-password");
    expect(asked[0]!.body).not.toMatch(/company page/i);
  });

  it("clears competing secret prompts, reprompts on empty masked input, and directs forgotten passwords to /owner-change recover", async () => {
    const enterpriseId = business();
    addEnterprisePerson({ enterpriseId, name: "Amy Wise", role: "approver" });
    const set = setOwnerPasswordAtTerminal({ enterpriseId, owner: "Amy Wise", password: PASSWORD });
    if ("refused" in set) throw new Error(set.refused);

    const changePrompt = startOwnerPassword({ enterpriseId, business: "Harbour Legal" });
    expect(changePrompt[0]!.body).toContain("/owner-change recover");
    expect(changePrompt[0]!.body).toContain("THREAT_MODEL item 36");
    expect(activeOwnerPromptKind()).toBe("password");

    // Starting a recovery code prompt clears the prior password prompt cleanly.
    startRecoveryCode(() => []);
    expect(activeOwnerPromptKind()).toBe("recovery-code");
    expect(isOwnerSignInOpen()).toBe(true);
    const emptyReply = await answerDecisionOrHandoverPassword("");
    expect(emptyReply?.[0]?.body).toContain("Type the recovery code");
    expect(activeOwnerPromptKind()).toBe("recovery-code");

    // Typing cancel (or ESC) exits the recovery prompt cleanly without changing state.
    const cancelled = await answerDecisionOrHandoverPassword("cancel");
    expect(cancelled?.[0]?.body).toContain("Nothing was changed.");
    expect(activeOwnerPromptKind()).toBeUndefined();
    expect(isOwnerSignInOpen()).toBe(false);

    // Starting owner sign-in clears any prior prompt cleanly.
    startOwnerSignIn("rotate recovery code", () => []);
    expect(activeOwnerPromptKind()).toBe("owner-name");
  });
});

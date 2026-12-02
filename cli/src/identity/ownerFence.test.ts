import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { setUpBusiness } from "../clients/clientCommands";
import { addWorker, clearWorkers, createHumanWorker } from "../control/workers";
import { clearEnterprises, listEnterprises } from "../enterprise/enterpriseStore";
import { addEnterprisePerson } from "../testing/cliTestSetup";
import { runtimeDb } from "../storage/runtimeDatabase";
import {
  accountFromSession, clearSignIn, clearSignInGuesses, isOwner, issueInvite, listPeople, OWNER_CHANGE_REFUSAL, OWNER_RESET_REFUSAL,
  ownerPasswordStatus, redeemInvite, setOwnerPasswordAtTerminal, setRole, setSignOffRight, signIn, signInOn, turnOnSignIn,
} from "./companySignIn";
import { runIdentityAdmin } from "./identityAdmin";
import { listEnterpriseMemberships, listEnterpriseWorkers } from "./organisationIdentity";

const PASSWORD = "a long enough password";

function clearIdentityTables(): void {
  for (const table of ["identity_sessions", "enterprise_worker_memberships", "enterprise_user_memberships", "identity_users"]) runtimeDb.prepare(`DELETE FROM ${table}`).run();
}

/** Harbour Legal, owner Amy Wise with a password, and Ben Clerk who can sign off. */
function businessWithOwner() {
  expect(setUpBusiness(["Harbour Legal", "--owner", "Amy Wise", "--about", "A practice"]).created).toBe(true);
  const enterpriseId = listEnterprises()[0].id;
  addEnterprisePerson({ enterpriseId, name: "Ben Clerk", role: "approver" });
  const turned = turnOnSignIn({ enterpriseId, owner: "Amy Wise" });
  if ("refused" in turned) throw new Error(turned.refused);
  const joined = redeemInvite({ code: turned.code, password: PASSWORD });
  if ("refused" in joined) throw new Error(joined.refused);
  const ownerUserId = listEnterpriseWorkers(enterpriseId).find((row) => row.workerName === "Amy Wise")!.userId!;
  const benUserId = listEnterpriseWorkers(enterpriseId).find((row) => row.workerName === "Ben Clerk")!.userId!;
  return { enterpriseId, ownerUserId, benUserId };
}

const authoritySnapshot = (enterpriseId: string) => JSON.stringify({ memberships: listEnterpriseMemberships(enterpriseId), invites: runtimeDb.prepare("SELECT COUNT(*) AS n FROM sign_in_invites").get(), sessions: runtimeDb.prepare("SELECT COUNT(*) AS n FROM identity_sessions").get() });

describe("owner fence (THREAT_MODEL item 4)", () => {
  const reset = () => { clearSignIn(); clearSignInGuesses(); clearIdentityTables(); clearWorkers(); clearEnterprises(); };
  beforeEach(reset);
  afterEach(reset);

  it("the identity tool never resets the owner's password or makes anyone the owner, and writes nothing when it refuses", () => {
    const { enterpriseId, ownerUserId, benUserId } = businessWithOwner();
    const before = authoritySnapshot(enterpriseId);
    expect(() => runIdentityAdmin(["invite", "Harbour Legal", "Amy Wise"])).toThrow(OWNER_RESET_REFUSAL);
    expect(() => runIdentityAdmin(["member", enterpriseId, benUserId, "owner"])).toThrow(OWNER_RESET_REFUSAL);
    expect(() => runIdentityAdmin(["member", enterpriseId, ownerUserId, "member"])).toThrow(OWNER_RESET_REFUSAL);
    expect(() => runIdentityAdmin(["member", enterpriseId, ownerUserId, "owner", "suspended"])).toThrow(OWNER_RESET_REFUSAL);
    expect(() => runIdentityAdmin(["worker", enterpriseId, "Amy Wise", benUserId])).toThrow(OWNER_RESET_REFUSAL);
    expect(() => runIdentityAdmin(["worker", enterpriseId, "Ben Clerk", ownerUserId])).toThrow(OWNER_RESET_REFUSAL);
    expect(() => runIdentityAdmin(["session", ownerUserId, "15"])).toThrow(OWNER_RESET_REFUSAL);
    expect(authoritySnapshot(enterpriseId)).toBe(before);
    expect(isOwner(enterpriseId, "Amy Wise")).toBe(true);
    expect(isOwner(enterpriseId, "Ben Clerk")).toBe(false);
    // A person who is not the owner still gets a code, as before.
    expect(runIdentityAdmin(["invite", "Harbour Legal", "Ben Clerk"])).toContain("Ben Clerk's invite code");
  });

  it("the identity tool's signin-on refuses anyone but an owner on record, and writes nothing", () => {
    expect(setUpBusiness(["Kowhai Books", "--owner", "Mere Tane", "--about", "Books"]).created).toBe(true);
    const enterpriseId = listEnterprises()[0].id;
    addEnterprisePerson({ enterpriseId, name: "Tom Hand", role: "approver" });
    expect(() => runIdentityAdmin(["signin-on", "Kowhai Books", "Tom Hand"])).toThrow(OWNER_RESET_REFUSAL);
    expect(() => runIdentityAdmin(["signin-on", "Kowhai Books", "Mere Tane"])).toThrow(/\/owner-password/);
    expect(signInOn(enterpriseId)).toBe(false);
    expect(listEnterpriseMemberships(enterpriseId).map((row) => ({ role: row.role }))).toEqual([{ role: "owner" }]);
    expect(listPeople(enterpriseId).filter((person) => person.role === "owner").map((person) => person.name)).toEqual(["Mere Tane"]);
  });

  it("turning sign-in on refuses a non-owner when an owner is on record, at the terminal too", () => {
    expect(setUpBusiness(["Kowhai Books", "--owner", "Mere Tane", "--about", "Books"]).created).toBe(true);
    const enterpriseId = listEnterprises()[0].id;
    addWorker(createHumanWorker("Tom Hand", "guardian"));
    runtimeDb.prepare("INSERT INTO enterprise_worker_memberships VALUES(?,?,NULL)").run("Tom Hand", enterpriseId);
    // Setup's staff step: the first person given the sign-off right is the owner on record.
    expect(setSignOffRight({ enterpriseId, person: "Mere Tane", canSignOff: true, actor: undefined })).not.toHaveProperty("refused");
    const memberships = JSON.stringify(listEnterpriseMemberships(enterpriseId));
    expect(turnOnSignIn({ enterpriseId, owner: "Tom Hand" })).toMatchObject({ refused: expect.stringContaining("the owner on record is Mere Tane") });
    expect(setOwnerPasswordAtTerminal({ enterpriseId, owner: "Tom Hand", password: PASSWORD })).toMatchObject({ refused: expect.stringContaining("not the owner") });
    expect(signInOn(enterpriseId)).toBe(false);
    expect(JSON.stringify(listEnterpriseMemberships(enterpriseId))).toBe(memberships);
    // The owner's own sign-in still works as it does today.
    expect(setOwnerPasswordAtTerminal({ enterpriseId, owner: "Mere Tane", password: PASSWORD })).toMatchObject({ owner: "Mere Tane", turnedOn: true });
    expect(signIn({ name: "Mere Tane", password: PASSWORD, from: "test" })).toHaveProperty("token");
  });

  it("an invite for an owner with a password needs that owner signed in; role changes never touch the owner", () => {
    const { enterpriseId } = businessWithOwner();
    expect(issueInvite({ enterpriseId, person: "Amy Wise", actor: undefined })).toEqual({ refused: OWNER_RESET_REFUSAL });
    const session = signIn({ name: "Amy Wise", password: PASSWORD, from: "test" });
    if ("refused" in session) throw new Error(session.refused);
    const amy = accountFromSession(session.token)!;
    expect(issueInvite({ enterpriseId, person: "Amy Wise", actor: amy })).toHaveProperty("code");
    expect(setRole({ enterpriseId, person: "Ben Clerk", role: "owner", actor: amy })).toEqual({ refused: OWNER_CHANGE_REFUSAL });
    expect(setRole({ enterpriseId, person: "Amy Wise", role: "admin", actor: amy })).toEqual({ refused: OWNER_CHANGE_REFUSAL });
    expect(setRole({ enterpriseId, person: "Ben Clerk", role: "owner", actor: undefined })).toEqual({ refused: OWNER_CHANGE_REFUSAL });
    expect(listPeople(enterpriseId).filter((p) => p.role === "owner").map((p) => p.name)).toEqual(["Amy Wise"]);
  });

  it("the owner's own sign-in and password change still work", () => {
    const { enterpriseId } = businessWithOwner();
    expect(ownerPasswordStatus(enterpriseId)).toMatchObject({ state: "has-password", ownerWorker: "Amy Wise" });
    expect(setOwnerPasswordAtTerminal({ enterpriseId, password: "another long password", currentPassword: PASSWORD })).toEqual({ owner: "Amy Wise", turnedOn: false });
    expect(signIn({ name: "Amy Wise", password: "another long password", from: "test" })).toHaveProperty("token");
  });
});

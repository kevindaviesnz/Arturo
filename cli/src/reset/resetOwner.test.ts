import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { setUpBusiness } from "../clients/clientCommands";
import { clearWorkers } from "../control/workers";
import { clearEnterprises, listEnterprises } from "../enterprise/enterpriseStore";
import { clearSignIn, clearSignInGuesses, redeemInvite, turnOnSignIn } from "../identity/companySignIn";
import { clearIdentityRecords } from "../identity/organisationIdentity";
import { addEnterprisePerson } from "../testing/cliTestSetup";
import { runtimeDb } from "../storage/runtimeDatabase";
import { checkResetOwner, refuseResetBeforeSignIn, refuseResetUnlessOwner, RESET_OWNER_REFUSAL } from "./resetOwner";

const PASSWORD = "a long enough password";

const reset = () => {
  clearSignIn();
  clearSignInGuesses();
  clearIdentityRecords();
  clearWorkers();
  clearEnterprises();
};

/** A business with sign-in on and the owner's password chosen. */
function businessWithSignIn(name: string, owner: string): string {
  expect(setUpBusiness([name, "--owner", owner, "--about", "A business"]).created).toBe(true);
  const enterpriseId = listEnterprises().find((one) => one.name === name)!.id;
  const turned = turnOnSignIn({ enterpriseId, owner });
  if ("refused" in turned) throw new Error(turned.refused);
  const joined = redeemInvite({ code: turned.code, password: PASSWORD });
  if ("refused" in joined) throw new Error(joined.refused);
  return enterpriseId;
}

describe("the /reset owner check", () => {
  beforeEach(reset);
  afterEach(reset);

  it("passes a signed-in owner, names them, and says they were verified", () => {
    businessWithSignIn("Harbour Legal", "Amy Wise");
    const outcome = checkResetOwner({ name: "Amy Wise", password: PASSWORD });
    expect(outcome).toEqual({ operator: expect.objectContaining({ name: "Amy Wise", verifiedOwner: true }) });
  });

  it("ends the session it started, so no sign-in is left behind", () => {
    businessWithSignIn("Harbour Legal", "Amy Wise");
    const before = (runtimeDb.prepare("SELECT COUNT(*) AS n FROM identity_sessions").get() as { n: number }).n;
    checkResetOwner({ name: "Amy Wise", password: PASSWORD });
    const after = (runtimeDb.prepare("SELECT COUNT(*) AS n FROM identity_sessions").get() as { n: number }).n;
    expect(after).toBe(before);
  });

  it("refuses a wrong password", () => {
    businessWithSignIn("Harbour Legal", "Amy Wise");
    expect(checkResetOwner({ name: "Amy Wise", password: "not the password at all" })).toEqual({ refused: RESET_OWNER_REFUSAL });
  });

  it("refuses when sign-in is off, so nobody can be signed in", () => {
    expect(setUpBusiness(["Silverdale Publishing", "--owner", "John Smith", "--about", "Books"]).created).toBe(true);
    expect(refuseResetBeforeSignIn()).toBe(RESET_OWNER_REFUSAL);
    expect(checkResetOwner({ name: "John Smith", password: PASSWORD })).toEqual({ refused: RESET_OWNER_REFUSAL });
  });

  it("never takes the trusted-host branch: no actor is a refusal", () => {
    businessWithSignIn("Harbour Legal", "Amy Wise");
    expect(refuseResetUnlessOwner(undefined)).toEqual({ refused: RESET_OWNER_REFUSAL });
  });

  it("refuses a signed-in person who is not the owner", () => {
    const enterpriseId = businessWithSignIn("Harbour Legal", "Amy Wise");
    expect(addEnterprisePerson({ enterpriseId, name: "Dana Editor", role: "worker" }).added).toBe(true);
    const fakeActor = { userId: "u-dana", workerName: "Dana Editor", displayName: "Dana Editor", roles: new Map([[enterpriseId, "member" as const]]) };
    expect(refuseResetUnlessOwner(fakeActor)).toEqual({ refused: RESET_OWNER_REFUSAL });
  });

  it("refuses an owner of one business when another business is on the installation", () => {
    businessWithSignIn("Harbour Legal", "Amy Wise");
    businessWithSignIn("Silverdale Publishing", "John Smith");
    expect(checkResetOwner({ name: "Amy Wise", password: PASSWORD })).toEqual({ refused: RESET_OWNER_REFUSAL });
  });
});

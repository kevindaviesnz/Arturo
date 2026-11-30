import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { setUpBusiness } from "../clients/clientCommands";
import { clearWorkers, getWorker, registerAiWorker } from "../control/workers";
import { clearEnterprises, listEnterprises } from "../enterprise/enterpriseStore";
import { addEnterprisePerson, ensureTestSigner } from "../testing/cliTestSetup";
import { runtimeDb } from "../storage/runtimeDatabase";
import { loadGoAheadRight, saveGoAheadRight } from "../storage/goAheadRightRepository";
import { setterStillSigns } from "../runtime/standingPermission";
import { formatStaffList } from "../setup/setupStaff";
import { clearSignIn, goAheadWithheld, listPeople, mayGiveGoAhead, maySignOff, setGoAheadRight, setSignOffRight } from "./companySignIn";

const reset = () => {
  clearSignIn();
  clearWorkers();
  clearEnterprises();
  runtimeDb.prepare("DELETE FROM enterprise_worker_memberships").run();
  runtimeDb.prepare("DELETE FROM enterprise_user_memberships").run();
  runtimeDb.prepare("DELETE FROM identity_users").run();
  runtimeDb.prepare("DELETE FROM identity_sessions").run();
};

describe("the go-ahead right is kept apart from the sign-off right (worker sign-off final, story 2)", () => {
  let enterpriseId: string;

  beforeEach(() => {
    reset();
    expect(setUpBusiness(["Harbour Legal", "--owner", "Amy Wise", "--about", "A law practice"]).created).toBe(true);
    enterpriseId = listEnterprises()[0]!.id;
    ensureTestSigner({ enterpriseId, name: "Dana Editor" });
  });
  afterEach(reset);

  it("follows the sign-off right until the owner changes it", () => {
    expect(maySignOff(enterpriseId, "Dana Editor")).toBe(true);
    expect(mayGiveGoAhead(enterpriseId, "Dana Editor")).toBe(true);
    expect(goAheadWithheld(enterpriseId, "Dana Editor")).toBe(false);
    expect(formatStaffList(enterpriseId)).toContain("Dana Editor: Signs off: Yes · Gives go-aheads: Yes.");
  });

  it("can be taken away on its own, leaving the sign-off right, and given back", () => {
    const taken = setGoAheadRight({ enterpriseId, person: "Dana Editor", canGiveGoAheads: false, actor: undefined });
    if ("refused" in taken) throw new Error(taken.refused);
    expect(taken.message).toBe("Dana Editor can still sign off work, but can no longer give go-aheads.");
    expect(maySignOff(enterpriseId, "Dana Editor")).toBe(true);
    expect(mayGiveGoAhead(enterpriseId, "Dana Editor")).toBe(false);
    expect(goAheadWithheld(enterpriseId, "Dana Editor")).toBe(true);
    expect(setterStillSigns(enterpriseId, "Dana Editor")).toBe(false);
    expect(listPeople(enterpriseId).find((person) => person.name === "Dana Editor")?.canGiveGoAheads).toBe(false);
    expect(formatStaffList(enterpriseId)).toContain("Dana Editor: Signs off: Yes · Gives go-aheads: No.");
    expect(loadGoAheadRight(enterpriseId, "Dana Editor")?.workerId).toBe(getWorker("Dana Editor")?.id);

    const regranted = setSignOffRight({ enterpriseId, person: "Dana Editor", canSignOff: true, actor: undefined });
    if ("refused" in regranted) throw new Error(regranted.refused);
    expect(regranted.message).toBe("Dana Editor can now sign off work. They still can't give go-aheads.");

    const back = setGoAheadRight({ enterpriseId, person: "Dana Editor", canGiveGoAheads: true, actor: undefined });
    if ("refused" in back) throw new Error(back.refused);
    expect(mayGiveGoAhead(enterpriseId, "Dana Editor")).toBe(true);
  });

  it("is never wider than the sign-off right", () => {
    expect(addEnterprisePerson({ enterpriseId, name: "Ira Clerk", role: "worker" }).added).toBe(true);
    expect(maySignOff(enterpriseId, "Ira Clerk")).toBe(false);
    const refused = setGoAheadRight({ enterpriseId, person: "Ira Clerk", canGiveGoAheads: true, actor: undefined });
    expect("refused" in refused && refused.refused).toMatch(/can't sign off work, so they can't give go-aheads/);
    expect(mayGiveGoAhead(enterpriseId, "Ira Clerk")).toBe(false);
  });

  it("is never given to an AI worker", () => {
    registerAiWorker("Reviewer", "creator");
    const refused = setGoAheadRight({ enterpriseId, person: "Reviewer", canGiveGoAheads: true, actor: undefined });
    expect("refused" in refused && refused.refused).toMatch(/AI worker\. Only a person can give go-aheads/);
    expect(mayGiveGoAhead(enterpriseId, "Reviewer")).toBe(false);
  });

  it("fails closed on a record that does not verify or names another worker", () => {
    const given = setGoAheadRight({ enterpriseId, person: "Dana Editor", canGiveGoAheads: true, actor: undefined });
    if ("refused" in given) throw new Error(given.refused);
    const record = loadGoAheadRight(enterpriseId, "Dana Editor")!;
    saveGoAheadRight({ ...record, by: "someone else" });
    expect(goAheadWithheld(enterpriseId, "Dana Editor")).toBe(true);
    expect(mayGiveGoAhead(enterpriseId, "Dana Editor")).toBe(false);
    saveGoAheadRight({ ...record, workerId: "not-this-worker" });
    expect(goAheadWithheld(enterpriseId, "Dana Editor")).toBe(true);
  });
});

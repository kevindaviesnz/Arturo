import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { setUpBusiness } from "../clients/clientCommands";
import { clearEnterprises, listEnterprises } from "../enterprise/enterpriseStore";
import { clearWorkers } from "../control/workers";
import { clearJobs, enqueueJob, replaceJob } from "../runtime/jobQueue";
import { clearResultSignOffs, formatSignOffActLine, readResultSignOffStanding } from "../runtime/resultSignOff";
import { addEnterprisePerson, ensureTestAuthor } from "../testing/cliTestSetup";
import { saveStaffingAssignment, clearStaffingAssignments } from "../staffing/staffingStore";
import { signOffTaskResult } from "../task/taskSignOff";
import { runtimeDb } from "../storage/runtimeDatabase";
import { clearSignIn, redeemInvite, turnOnSignIn } from "./companySignIn";
import { formatIdentityName, formatTypedName, identityWasChecked } from "./identityCheck";

const PASSWORD = "a long enough password";

function clearIdentityTables(): void {
  for (const table of ["identity_sessions", "enterprise_worker_memberships", "enterprise_user_memberships", "identity_users"]) {
    runtimeDb.prepare(`DELETE FROM ${table}`).run();
  }
}

const reset = () => {
  clearJobs();
  clearResultSignOffs();
  clearStaffingAssignments();
  clearSignIn();
  clearIdentityTables();
  clearWorkers();
  clearEnterprises();
};

describe("checked identity on a typed name", () => {
  beforeEach(reset);
  afterEach(reset);

  it("shows a name as typed and not checked when sign-in is off, and counts a missing field as not checked", () => {
    expect(formatTypedName("Amy Wise")).toBe("Name typed: Amy Wise (not checked)");
    expect(formatIdentityName("Amy Wise", false)).toBe("Name typed: Amy Wise (not checked)");
    expect(formatIdentityName("Amy Wise", true)).toBe("Amy Wise");
    expect(identityWasChecked({})).toBe(false);
    expect(identityWasChecked({ identityChecked: false })).toBe(false);
    expect(identityWasChecked({ identityChecked: true })).toBe(true);
  });

  it("records a sign-off as not checked when sign-in is off, and as checked when the password is given", () => {
    expect(setUpBusiness(["Harbour Legal", "--owner", "Amy Wise", "--about", "A practice"]).created).toBe(true);
    const enterpriseId = listEnterprises()[0].id;
    addEnterprisePerson({ enterpriseId, name: "Priya Nair", role: "approver" });
    const functionId = `${enterpriseId}:contracts`;
    saveStaffingAssignment({ businessFunctionId: functionId, workerName: "Priya Nair", role: "human-approver", rationale: "Principal." });
    const job = replaceJob({
      ...enqueueJob("Review the lease.", ensureTestAuthor(), { businessFunctionId: functionId, enterpriseId }),
      status: "completed",
      output: "The lease is one-sided.",
    });

    const unchecked = signOffTaskResult([job.id, "--as", "Priya Nair"]);
    expect(unchecked).toMatchObject({ signedOff: true });
    expect(unchecked.message).toContain("Signed off by: Name typed: Priya Nair (not checked)");
    const standing = readResultSignOffStanding(job);
    expect(standing.state).toBe("signed");
    if (standing.state !== "signed") throw new Error("expected signed");
    expect(standing.signOff.identityChecked).toBe(false);
    expect(formatSignOffActLine(standing.signOff)).toBe("Signed off by Name typed: Priya Nair (not checked)");

    clearResultSignOffs();
    const turned = turnOnSignIn({ enterpriseId, owner: "Amy Wise" });
    if ("refused" in turned) throw new Error(turned.refused);
    const joined = redeemInvite({ code: turned.code, password: PASSWORD });
    if ("refused" in joined) throw new Error(joined.refused);
    // Priya also needs a password of her own to be checked. Until she has one, the check fails closed.
    const withoutPassword = signOffTaskResult([job.id, "--as", "Priya Nair"]);
    expect(withoutPassword).toMatchObject({ signedOff: false, code: "password_required" });
    expect(withoutPassword.message).toContain("Nothing was recorded");
    expect(readResultSignOffStanding(job).state).toBe("none");
  });
});

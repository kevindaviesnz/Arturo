import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setUpBusiness } from "../clients/clientCommands";
import { clearWorkers } from "../control/workers";
import { clearEnterprises, listEnterprises } from "../enterprise/enterpriseStore";
import { accountFromSession, clearSignIn, clearSignInGuesses, redeemInvite, signIn, turnOnSignIn } from "../identity/companySignIn";
import { setClaimOnceSenderForTests } from "../offterminal/claimOnceEmail";
import { clearJobs, enqueueJob, replaceJob } from "../runtime/jobQueue";
import { clearResultSignOffs } from "../runtime/resultSignOff";
import { clearStaffingAssignments } from "../staffing/staffingStore";
import { clearAiAcceptanceSeen, loadAiAcceptanceSeenAt } from "../storage/aiAcceptanceSeenRepository";
import { setUpEnterpriseArea } from "../testing/cliTestSetup";
import { createWhatsWaitingEntries } from "../ui/uiOverviewEntries";
import { clearBusinessFunctionDefinitions, listBusinessFunctionDefinitions } from "./businessFunctionDefinitionStore";
import { clearFunctionMarks } from "./functionMark";
import { formatSignOffHomeLines, formatSignOffSessionStart, formatWaitingSignOffChanges, takeAiAcceptanceSessionLine } from "./signOffHomeLines";
import { cancelSignOffRuleLoosening, clearSignOffRules, recordSetupSignOffAnswer, requestSignOffRuleLoosening } from "./signOffRules";

// Worker sign-off final, stories 7 and 9: the terminal's Home lines.

const PASSWORD = "a long enough password";
let enterpriseId: string;
let functionId: string;

function ownerAccount() {
  const turned = turnOnSignIn({ enterpriseId, owner: "Amy Wise" });
  if ("refused" in turned) throw new Error(turned.refused);
  const joined = redeemInvite({ code: turned.code, password: PASSWORD });
  if ("refused" in joined) throw new Error(joined.refused);
  const session = signIn({ name: "Amy Wise", password: PASSWORD, from: "test" });
  if ("refused" in session) throw new Error(session.refused);
  return accountFromSession(session.token)!;
}

describe("the sign-off Home lines", () => {
  const reset = () => {
    setClaimOnceSenderForTests(undefined);
    clearSignOffRules(); clearSignIn(); clearSignInGuesses(); clearJobs(); clearResultSignOffs(); clearStaffingAssignments();
    clearFunctionMarks(); clearBusinessFunctionDefinitions(); clearWorkers(); clearEnterprises(); clearAiAcceptanceSeen();
  };
  beforeEach(() => {
    reset();
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    setUpBusiness(["Harbour Legal", "--owner", "Amy Wise", "--about", "Sole law practice"]);
    enterpriseId = listEnterprises()[0]!.id;
    expect(setUpEnterpriseArea({ enterpriseId, name: "Wills", purpose: "Wills", helperName: "Drafter", helperKind: "auto", archetype: "creator", approver: "Amy Wise", as: "Amy Wise" }).created).toBe(true);
    functionId = listBusinessFunctionDefinitions().find((one) => one.label === "Wills")!.id;
    setClaimOnceSenderForTests(async () => "accepted");
  });
  afterEach(() => { vi.restoreAllMocks(); reset(); });

  it("says nothing when nothing is waiting, then gives the waiting line", () => {
    expect(formatSignOffHomeLines()).toEqual([]);
    for (const output of ["Draft one.", "Draft two."]) replaceJob({ ...enqueueJob("Draft the will.", "Drafter", { businessFunctionId: functionId, enterpriseId }), status: "completed", output });
    expect(formatSignOffHomeLines()).toEqual(["Waiting for a sign-off: 2 need a person \u00b7 0 an AI worker can accept."]);
    expect(createWhatsWaitingEntries().some((entry) => entry.label === "Sign-offs" && entry.body.includes("2 need a person"))).toBe(true);
  });

  it("shows a waiting loosening with how to Cancel it, until it is cancelled", async () => {
    recordSetupSignOffAnswer({ functionId, answer: "person", as: "Amy Wise" });
    const now = Date.UTC(2026, 10, 26, 20, 26);
    expect(await requestSignOffRuleLoosening({ functionId, actor: ownerAccount(), reason: "The checker is reliable.", notifyTo: "amy@example.com", now })).toHaveProperty("message");
    expect(formatWaitingSignOffChanges(now + 1)).toEqual([
      "Wills: This changes at 9:26 pm NZDT on 27 Nov unless you cancel. Until then a person must still sign off.",
      '  Cancel: /sign-off-rule cancel --function "Wills" --as "<your name>"',
    ]);
    expect(cancelSignOffRuleLoosening({ functionId, as: "Amy Wise", now: now + 2 })).toHaveProperty("message");
    expect(formatWaitingSignOffChanges(now + 3)).toEqual([]);
  });

  it("gives the quiet session line only for what is new since it was last shown", () => {
    expect(takeAiAcceptanceSessionLine(1000)).toBeUndefined();
    expect(loadAiAcceptanceSeenAt("terminal")).toBe(1000);
    expect(formatSignOffSessionStart(2000)).toEqual([]);
    expect(loadAiAcceptanceSeenAt("terminal")).toBe(2000);
  });
});

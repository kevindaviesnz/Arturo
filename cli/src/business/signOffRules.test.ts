import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setUpBusiness } from "../clients/clientCommands";
import { clearWorkers, getWorker, registerAiWorker } from "../control/workers";
import { clearEnterprises, listEnterprises } from "../enterprise/enterpriseStore";
import { accountFromSession, clearSignIn, clearSignInGuesses, redeemInvite, signIn, turnOnSignIn } from "../identity/companySignIn";
import { setClaimOnceSenderForTests, type ClaimOnceMail } from "../offterminal/claimOnceEmail";
import { clearJobs, enqueueJob, replaceJob } from "../runtime/jobQueue";
import { clearResultSignOffs } from "../runtime/resultSignOff";
import { clearStaffingAssignments, saveStaffingAssignment } from "../staffing/staffingStore";
import { saveSignOffRuleRow } from "../storage/signOffRuleRepository";
import { setUpEnterpriseArea } from "../testing/cliTestSetup";
import { clearBusinessFunctionDefinitions, listBusinessFunctionDefinitions } from "./businessFunctionDefinitionStore";
import { clearFunctionMarks, setFunctionMark } from "./functionMark";
import {
  cancelSignOffRuleLoosening,
  clearSignOffRules,
  describeSignOffRule,
  getAiSignOffGrant,
  getSignOffRuleStanding,
  recordSetupSignOffAnswer,
  removeAiSignOffGrant,
  requestAiSignOffGrant,
  requestSignOffRuleLoosening,
  signOffLooseningWaitMs,
  summariseSignOffRule,
  tightenSignOffRule,
} from "./signOffRules";

// Worker sign-off final, points 4, 8, 9 and 14; stories 6 and 7.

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

describe("who may sign off a business function's work", () => {
  const sent: ClaimOnceMail[] = [];
  const reset = () => {
    sent.length = 0;
    setClaimOnceSenderForTests(undefined);
    clearSignOffRules(); clearSignIn(); clearSignInGuesses(); clearJobs(); clearResultSignOffs(); clearStaffingAssignments();
    clearFunctionMarks(); clearBusinessFunctionDefinitions(); clearWorkers(); clearEnterprises();
  };
  beforeEach(() => {
    reset();
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    setUpBusiness(["Harbour Legal", "--owner", "Amy Wise", "--about", "Sole law practice"]);
    enterpriseId = listEnterprises()[0].id;
    expect(setUpEnterpriseArea({ enterpriseId, name: "Wills", purpose: "Wills", helperName: "Drafter", helperKind: "auto", archetype: "creator", approver: "Amy Wise", as: "Amy Wise" }).created).toBe(true);
    functionId = listBusinessFunctionDefinitions().find((one) => one.label === "Wills")!.id;
    setClaimOnceSenderForTests(async (mail) => { sent.push(mail); return "accepted"; });
  });
  afterEach(() => { vi.restoreAllMocks(); reset(); });

  it("is only a person until it is answered, and setup records the first answer, signed", () => {
    expect(getSignOffRuleStanding(functionId)).toMatchObject({ effective: "person", state: "undecided" });
    expect(describeSignOffRule(functionId)).toBe("Not decided yet: only a person can sign off.");
    expect(summariseSignOffRule(functionId)).toBe("Only a person (not answered)");
    expect(recordSetupSignOffAnswer({ functionId, answer: "person-or-ai", as: "Amy Wise" })).toHaveProperty("message");
    expect(getSignOffRuleStanding(functionId)).toMatchObject({ effective: "person-or-ai", state: "verified" });
    expect(recordSetupSignOffAnswer({ functionId, answer: "person", as: "Amy Wise" })).toHaveProperty("refused");
  });

  it("fails closed as only a person when the rule does not verify", () => {
    recordSetupSignOffAnswer({ functionId, answer: "person-or-ai", as: "Amy Wise" });
    saveSignOffRuleRow(functionId, JSON.stringify({ functionId, enterpriseId, rule: "person-or-ai", how: "setup", version: 1, changedBy: "x", at: 1, signature: "forged" }));
    expect(getSignOffRuleStanding(functionId)).toMatchObject({ effective: "person", state: "unverified" });
  });

  it("always needs a person for a locked or people-only function", async () => {
    expect(setFunctionMark({ functionId, mark: "people-only", actor: undefined, as: "Amy Wise", reason: "Client work." })).not.toHaveProperty("refused");
    expect(recordSetupSignOffAnswer({ functionId, answer: "person-or-ai", as: "Amy Wise" })).toMatchObject({ refused: "A person must always sign off Wills work. Nothing was recorded." });
    expect(summariseSignOffRule(functionId)).toBe("a person must sign off (always)");
    const outcome = await requestSignOffRuleLoosening({ functionId, actor: ownerAccount(), reason: "We trust the checker.", notifyTo: "amy@example.com" });
    expect(outcome).toHaveProperty("refused");
    expect(sent).toHaveLength(0);
  });

  it("makes a person sign off at once, and says how many waiting results now need one", () => {
    recordSetupSignOffAnswer({ functionId, answer: "person-or-ai", as: "Amy Wise" });
    for (const output of ["Draft one.", "Draft two."]) replaceJob({ ...enqueueJob("Draft the will.", "Drafter", { businessFunctionId: functionId, enterpriseId }), status: "completed", output });
    expect(tightenSignOffRule({ functionId, as: "Amy Wise" })).toEqual({ message: "From now on a person must sign off Wills work. 2 results already waiting now need a person." });
    expect(getSignOffRuleStanding(functionId).effective).toBe("person");
  });

  it("lets AI workers accept only after the full loosening steps, and anyone who can sign off may cancel", async () => {
    recordSetupSignOffAnswer({ functionId, answer: "person", as: "Amy Wise" });
    const now = Date.UTC(2026, 10, 26, 20, 26);
    expect(await requestSignOffRuleLoosening({ functionId, actor: undefined, reason: "Because.", notifyTo: "amy@example.com", now })).toHaveProperty("refused");
    const actor = ownerAccount();
    expect(await requestSignOffRuleLoosening({ functionId, actor, reason: "yes", notifyTo: "amy@example.com", now })).toHaveProperty("refused");
    setClaimOnceSenderForTests(async () => "failed");
    expect(await requestSignOffRuleLoosening({ functionId, actor, reason: "The checker is reliable.", notifyTo: "amy@example.com", now })).toHaveProperty("refused");
    expect(getSignOffRuleStanding(functionId, now).rule?.pending).toBeUndefined();
    setClaimOnceSenderForTests(async (mail) => { sent.push(mail); return "accepted"; });
    const outcome = await requestSignOffRuleLoosening({ functionId, actor, reason: "The checker is reliable.", notifyTo: "amy@example.com", now });
    expect(outcome).toEqual({ message: "This changes at 9:26 pm NZDT on 27 Nov unless you cancel. Until then a person must still sign off." });
    expect(sent).toHaveLength(1);
    expect(getSignOffRuleStanding(functionId, now + 1).effective).toBe("person");
    expect(getSignOffRuleStanding(functionId, now + signOffLooseningWaitMs()).effective).toBe("person-or-ai");
    expect(cancelSignOffRuleLoosening({ functionId, as: "Amy Wise", now: now + 1 })).toHaveProperty("message");
    expect(getSignOffRuleStanding(functionId, now + signOffLooseningWaitMs()).effective).toBe("person");
  });

  it("grants an AI worker by the same steps, keyed by its Worker ID, and removes it at once", async () => {
    recordSetupSignOffAnswer({ functionId, answer: "person-or-ai", as: "Amy Wise" });
    registerAiWorker("Checker", "assistant", "model-b");
    const workerId = getWorker("Checker")!.id!;
    const now = Date.now();
    const actor = ownerAccount();
    expect(await requestAiSignOffGrant({ functionId, workerName: "Amy Wise", actor, reason: "Checks drafts.", notifyTo: "amy@example.com", now })).toHaveProperty("refused");
    expect(await requestAiSignOffGrant({ functionId, workerName: "Checker", actor, reason: "Checks drafts.", notifyTo: "amy@example.com", now })).toHaveProperty("message");
    expect(getAiSignOffGrant({ functionId, workerId, now: now + 1 })).toBeUndefined();
    expect(getAiSignOffGrant({ functionId, workerId, now: now + signOffLooseningWaitMs() })).toMatchObject({ workerId });
    // Making a person sign off takes every grant out of use at once.
    tightenSignOffRule({ functionId, as: "Amy Wise" });
    expect(getAiSignOffGrant({ functionId, workerId, now: now + signOffLooseningWaitMs() })).toBeUndefined();
    expect(removeAiSignOffGrant({ functionId, workerName: "Checker", as: "Amy Wise" })).toHaveProperty("message");
    expect(removeAiSignOffGrant({ functionId, workerName: "Checker", as: "Amy Wise" })).toHaveProperty("refused");
  });

  it("refuses an AI worker as a business function's accountable approver", () => {
    registerAiWorker("Checker", "assistant", "model-b");
    expect(() => saveStaffingAssignment({ businessFunctionId: functionId, workerName: "Checker", role: "human-approver", rationale: "test" })).toThrow("must be a person");
  });
});

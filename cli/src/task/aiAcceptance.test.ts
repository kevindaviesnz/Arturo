import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clearBusinessFunctionDefinitions, listBusinessFunctionDefinitions } from "../business/businessFunctionDefinitionStore";
import { clearSignOffRules, recordSetupSignOffAnswer, requestAiSignOffGrant, signOffLooseningWaitMs } from "../business/signOffRules";
import { markBotSessionActive, resetBotSessionForTests } from "../bot/botSession";
import { setUpBusiness } from "../clients/clientCommands";
import { clearWorkers, registerAiWorker } from "../control/workers";
import { clearEnterprises, listEnterprises } from "../enterprise/enterpriseStore";
import { accountFromSession, clearSignIn, clearSignInGuesses, redeemInvite, signIn, turnOnSignIn } from "../identity/companySignIn";
import { setClaimOnceSenderForTests } from "../offterminal/claimOnceEmail";
import { clearJobs, enqueueJob, replaceJob, type Job } from "../runtime/jobQueue";
import { recordProviderSend } from "../runtime/providerSendLog";
import {
  clearResultSignOffs,
  isOnlyAiAccepted,
  readAiAcceptanceStanding,
  readResultSignOffStanding,
  refuseUnacceptedHandOver,
} from "../runtime/resultSignOff";
import { clearStaffingAssignments } from "../staffing/staffingStore";
import { clearPersistedProviderSends } from "../storage/providerSendRepository";
import { setUpEnterpriseArea } from "../testing/cliTestSetup";
import { acceptTaskResultByAiWorker, aiAcceptancePrompt, parseAiAcceptanceAnswer } from "./aiAcceptance";
import { countWaiting, formatWaitingLine, listAiAcceptancesSince } from "./aiAcceptanceList";
import { signOffTaskResult } from "./taskSignOff";
import { aiActsInRow } from "./aiChainCap";
import { hasGivenGoAhead } from "./taskStartCheck";
import { createTask } from "../repl/taskRoutingCommands";
import { getJob, listJobs } from "../runtime/jobQueue";

// Worker sign-off final, story 4 and section 6: one call, no tools, accept
// or decline only; anything else records nothing; refusals run again after
// the call; the record is kept apart and releases nothing.

const DRAFT = "Evidence status: UNVERIFIED MODEL SYNTHESIS\nDear Sir, the lease is renewed.";
let enterpriseId: string;
let functionId: string;

function owner() {
  const turned = turnOnSignIn({ enterpriseId, owner: "Amy Wise" });
  if ("refused" in turned) throw new Error(turned.refused);
  const joined = redeemInvite({ code: turned.code, password: "a long enough password" });
  if ("refused" in joined) throw new Error(joined.refused);
  const session = signIn({ name: "Amy Wise", password: "a long enough password", from: "test" });
  if ("refused" in session) throw new Error(session.refused);
  return accountFromSession(session.token)!;
}

const finished = (output = DRAFT): Job => {
  const job = replaceJob({ ...enqueueJob("Draft the renewal letter.", "Drafter", { businessFunctionId: functionId, enterpriseId }), status: "completed", output });
  recordProviderSend(job, "task", 1, Date.now(), "llama3.2");
  return job;
};
const answering = (response: string) => vi.fn(async () => ({ response }));

describe("an AI worker's acceptance", () => {
  const reset = () => {
    resetBotSessionForTests(); setClaimOnceSenderForTests(undefined);
    clearJobs(); clearResultSignOffs(); clearSignOffRules(); clearSignIn(); clearSignInGuesses(); clearStaffingAssignments();
    clearBusinessFunctionDefinitions(); clearWorkers(); clearEnterprises(); clearPersistedProviderSends();
  };
  beforeEach(async () => {
    reset();
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    setUpBusiness(["Harbour Legal", "--owner", "Amy Wise", "--about", "Sole law practice"]);
    enterpriseId = listEnterprises()[0].id;
    expect(setUpEnterpriseArea({ enterpriseId, name: "Letters", purpose: "Letters", helperName: "Drafter", helperKind: "auto", archetype: "creator", approver: "Amy Wise", as: "Amy Wise" }).created).toBe(true);
    functionId = listBusinessFunctionDefinitions().find((one) => one.label === "Letters")!.id;
    registerAiWorker("Drafter", "assistant", "llama3.2");
    registerAiWorker("Reviewer", "reviewer", "qwen2.5");
    recordSetupSignOffAnswer({ functionId, answer: "person-or-ai", as: "Amy Wise" });
    setClaimOnceSenderForTests(async () => "accepted");
    const granted = await requestAiSignOffGrant({ functionId, workerName: "Reviewer", actor: owner(), reason: "Checks routine letters.", notifyTo: "amy@example.com", now: Date.now() - signOffLooseningWaitMs() - 1000 });
    expect(granted).toHaveProperty("message");
  });
  afterEach(() => { vi.restoreAllMocks(); reset(); });

  it("records an accept apart from a person's sign-off, says no person has signed it, and releases nothing", async () => {
    const job = finished();
    const generate = answering("ACCEPT");
    const outcome = await acceptTaskResultByAiWorker([job.id, "--by", "Reviewer"], { generate });
    expect(outcome.signedOff).toBe(true);
    const lines = outcome.message.split("\n");
    expect(lines[0]).toBe("Accepted by Reviewer (AI worker).");
    expect(lines[1]).toMatch(/NZ[DS]T/);
    expect(lines[2]).toBe("No person has signed this off. This does not prove it is correct.");
    expect(outcome.message).not.toMatch(/Approve|reviewed|no issues/i);
    expect(generate).toHaveBeenCalledTimes(1);
    const prompt = (generate.mock.calls[0] as unknown as [{ prompt: string }])[0].prompt;
    expect(prompt).toContain("You have no tools");
    expect(prompt).toContain("Dear Sir, the lease is renewed.");
    expect(readAiAcceptanceStanding(job).state).toBe("signed");
    expect(readResultSignOffStanding(job).state).toBe("none");
    expect(isOnlyAiAccepted(job)).toBe(true);
    expect(refuseUnacceptedHandOver(job)).toContain("No person has signed this off");
    expect(listAiAcceptancesSince(0)).toHaveLength(1);
    // A person can still sign it off; theirs is the one that releases it.
    expect(signOffTaskResult([job.id, "--as", "Amy Wise"], { password: "a long enough password" }).signedOff).toBe(true);
    expect(refuseUnacceptedHandOver(job)).toBeUndefined();
  });

  it("never releases work, and counts only as one more AI step inside the business (related decisions C11)", async () => {
    const job = finished();
    const jobsBefore = listJobs().length;
    expect((await acceptTaskResultByAiWorker([job.id, "--by", "Reviewer"], { generate: answering("ACCEPT") })).signedOff).toBe(true);

    // Not handed to a person, and no other Task works from it.
    expect(refuseUnacceptedHandOver(job)).toContain("No person has signed this off");
    const follow = createTask(["Send the renewal letter.", "--function", functionId, "--enterprise", enterpriseId, "--type", "general", "--follows", job.id]);
    expect(follow).toMatchObject({ created: false });
    expect(follow.message).toContain("nobody has signed it off");
    expect(listJobs()).toHaveLength(jobsBefore);
    expect(getJob(job.id)?.status).toBe("completed");
    // Not a go-ahead either.
    expect(hasGivenGoAhead(enterpriseId)).toBe(false);
    // Where it counts: one more AI act in the chain inside the business (its
    // writing, then its acceptance), so a further AI acceptance is capped.
    expect(aiActsInRow(getJob(job.id)!)).toBe(2);

    // A person's sign-off is what releases it.
    expect(signOffTaskResult([job.id, "--as", "Amy Wise"], { password: "a long enough password" }).signedOff).toBe(true);
    expect(refuseUnacceptedHandOver(job)).toBeUndefined();
  });

  it("records nothing on a decline, a malformed answer, a timeout or a failed call", async () => {
    const cases = [
      { generate: answering("DECLINE"), code: "ai_declined" },
      { generate: answering("Accept, looks fine to me"), code: "ai_malformed" },
      { generate: answering(""), code: "ai_malformed" },
      { generate: vi.fn(() => new Promise<{ response: string }>(() => undefined)), code: "ai_no_answer", timeoutMs: 5 },
      { generate: vi.fn(async () => { throw new Error("offline"); }), code: "ai_no_answer" },
    ];
    for (const one of cases) {
      const job = finished(`${DRAFT} ${one.code}`);
      const outcome = await acceptTaskResultByAiWorker([job.id, "--by", "Reviewer"], { generate: one.generate as never, ...(one.timeoutMs ? { timeoutMs: one.timeoutMs } : {}) });
      expect(outcome).toMatchObject({ signedOff: false, code: one.code });
      expect(readAiAcceptanceStanding(job).state).toBe("none");
    }
  });

  it("refuses before any call without a standing grant, or with the model that wrote it", async () => {
    registerAiWorker("Second", "reviewer", "mistral");
    const generate = answering("ACCEPT");
    const job = finished();
    expect(await acceptTaskResultByAiWorker([job.id, "--by", "Second"], { generate })).toMatchObject({ code: "ai_signer_no_grant" });
    registerAiWorker("Reviewer", "reviewer", "llama3.2");
    expect(await acceptTaskResultByAiWorker([job.id, "--by", "Reviewer"], { generate })).toMatchObject({ signedOff: false });
    expect(generate).not.toHaveBeenCalled();
  });

  it("runs the refusals again after the call: a result that changed meanwhile is not accepted", async () => {
    const job = finished();
    const generate = vi.fn(async () => {
      replaceJob({ ...job, output: `${DRAFT} (edited)` });
      return { response: "ACCEPT" };
    });
    expect(await acceptTaskResultByAiWorker([job.id, "--by", "Reviewer"], { generate })).toMatchObject({ signedOff: false, code: "bundle_changed" });
    expect(readAiAcceptanceStanding(job).state).toBe("none");
  });

  it("is refused in bot mode before anything is asked", async () => {
    markBotSessionActive();
    const generate = answering("ACCEPT");
    expect(await acceptTaskResultByAiWorker([finished().id, "--by", "Reviewer"], { generate })).toMatchObject({ code: "bot_mode" });
    expect(generate).not.toHaveBeenCalled();
  });

  it("counts what needs a person apart from what an AI worker can accept", () => {
    finished();
    expect(formatWaitingLine(countWaiting())).toBe("0 need a person \u00b7 1 an AI worker can accept");
    expect(parseAiAcceptanceAnswer("accept.")).toBe("accept");
    expect(parseAiAcceptanceAnswer("ACCEPT\nbecause")).toBeUndefined();
    expect(aiAcceptancePrompt("X")).toContain("ACCEPT or DECLINE");
  });
});

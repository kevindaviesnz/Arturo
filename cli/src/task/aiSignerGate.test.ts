import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clearBusinessFunctionDefinitions, listBusinessFunctionDefinitions } from "../business/businessFunctionDefinitionStore";
import { clearBusinessFunctions } from "../business/businessFunctionRuntimeStore";
import { clearFunctionMarks, setFunctionMark } from "../business/functionMark";
import { clearFunctionOrigins } from "../business/functionOrigin";
import { setUpBusiness } from "../clients/clientCommands";
import { clearClients } from "../clients/clientStore";
import { addWorker, clearWorkers, getWorker, registerAiWorker } from "../control/workers";
import { clearEnterprises, listEnterprises } from "../enterprise/enterpriseStore";
import { accountFromSession, clearSignIn, redeemInvite, turnOnSignIn, type Account } from "../identity/companySignIn";
import { clearJobs, enqueueJob, replaceJob, type Job } from "../runtime/jobQueue";
import { recordProviderSend } from "../runtime/providerSendLog";
import { clearResultSignOffs, readResultSignOffStanding } from "../runtime/resultSignOff";
import { clearStaffingAssignments } from "../staffing/staffingStore";
import { runtimeDb } from "../storage/runtimeDatabase";
import { setUpEnterpriseArea } from "../testing/cliTestSetup";
import { clearPracticeSettings, saveSignedPracticeSetting } from "../work/practiceSetting";
import { changeMatterType, createWork, type CreateWorkInput } from "../work/workChanges";
import { refuseWorkUnderLocks } from "../work/workLocks";
import type { WorkRecord } from "../work/workRecord";
import { clearWork } from "../work/workStore";
import { refuseAiSigner } from "./aiSignerGate";
import { clearSignOffRules, recordSetupSignOffAnswer } from "../business/signOffRules";
import { signOffTaskResult } from "./taskSignOff";
import { clearTerminalOnlyMarks, markTerminalOnly } from "../business/terminalOnlyMark";

// Worker sign-off final, section 1 point 1 (Grace's tests): one refusal test
// each for fixed-locked, owner-locked, a locked or people-only Function, "no
// AI", an unverified or fail-closed chain, a type changed after creation and an
// unknown signer kind; plus a person's sign-off on the same work behaving
// exactly as today; and the "sign off at the terminal only" mark.

const reset = () => {
  clearJobs(); clearResultSignOffs(); clearClients(); clearWorkers(); clearStaffingAssignments(); clearBusinessFunctions();
  clearBusinessFunctionDefinitions(); clearFunctionOrigins(); clearFunctionMarks(); clearSignIn(); clearEnterprises();
  clearWork(); clearPracticeSettings(); clearSignOffRules(); clearTerminalOnlyMarks();
  runtimeDb.prepare("DELETE FROM enterprise_worker_memberships").run();
  runtimeDb.prepare("DELETE FROM enterprise_user_memberships").run();
  runtimeDb.prepare("DELETE FROM identity_users").run();
  runtimeDb.prepare("DELETE FROM identity_sessions").run();
};

let enterpriseId: string;
let functionId: string;

const open = (input: Partial<CreateWorkInput> & { name: string; kind: string }): WorkRecord => {
  const outcome = createWork({ enterpriseId, actor: undefined, as: "Amy Wise", ...input });
  if (!("work" in outcome)) throw new Error(JSON.stringify(outcome));
  return outcome.work;
};

const finishedOn = (workId?: string, createdAt?: number): Job => {
  const queued = enqueueJob("Draft the letter.", "Drafting AI worker", { businessFunctionId: functionId, enterpriseId, ...(workId ? { workId } : {}) });
  return replaceJob({ ...queued, ...(createdAt ? { createdAt } : {}), status: "completed", output: "Dear Sir," });
};

/** The owner, signed in, as a type change from one unlocked type to another needs. */
const ownerAccount = (): Account => {
  const turned = turnOnSignIn({ enterpriseId, owner: "Amy Wise" });
  if ("refused" in turned) throw new Error(turned.refused);
  const joined = redeemInvite({ code: turned.code, password: "a long enough password" });
  if ("refused" in joined) throw new Error(joined.refused);
  return accountFromSession(joined.token)!;
};

const gate = (job: Job, name = "Checker") =>
  refuseAiSigner({ job, signerWorkerId: getWorker(name)?.id, signerName: name, grantFor: () => ({ grantId: "grant-test" }) });

describe("the hard gate for an AI signer", () => {
  beforeEach(() => {
    reset();
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    setUpBusiness(["Harbour Legal", "--owner", "Amy Wise", "--about", "Sole law practice"]);
    enterpriseId = listEnterprises()[0].id;
    expect(setUpEnterpriseArea({ enterpriseId, name: "Drafting", purpose: "Drafting", helperName: "Drafting AI worker", helperKind: "auto", archetype: "creator", approver: "Amy Wise", as: "Amy Wise" }).created).toBe(true);
    functionId = listBusinessFunctionDefinitions().find((one) => one.label === "Drafting")!.id;
    registerAiWorker("Checker", "assistant", "qwen2.5");
    // The Function lets AI workers accept, so each test reaches the check it is about.
    expect(recordSetupSignOffAnswer({ functionId, answer: "person-or-ai", as: "Amy Wise" })).not.toHaveProperty("refused");
  });
  afterEach(() => { vi.restoreAllMocks(); reset(); });

  it("refuses while the Function's rule is only a person, or not yet answered", () => {
    clearSignOffRules();
    const job = finishedOn();
    expect(gate(job)).toMatchObject({ code: "person_must_sign" });
    expect(recordSetupSignOffAnswer({ functionId, answer: "person", as: "Amy Wise" })).not.toHaveProperty("refused");
    expect(gate(job)).toMatchObject({ code: "person_must_sign" });
  });

  it("lets ordinary work through to the grant check, and refuses there with no grant", () => {
    const job = finishedOn(open({ name: "Lease", kind: "matter", matterType: "commercial", matterNumber: "C-1" }).id);
    recordProviderSend(job, "task", 1, Date.now(), "llama3.2");
    expect(gate(job)).toBeUndefined();
    expect(refuseAiSigner({ job, signerWorkerId: getWorker("Checker")!.id, signerName: "Checker" })).toMatchObject({ code: "ai_signer_no_grant" });
  });

  it('refuses work with the "sign off at the terminal only" mark, on its Function or its work type', () => {
    const job = finishedOn(open({ name: "Lease", kind: "matter", matterType: "commercial", matterNumber: "C-1" }).id);
    recordProviderSend(job, "task", 1, Date.now(), "llama3.2");
    expect(gate(job)).toBeUndefined();
    expect(markTerminalOnly({ enterpriseId, kind: "work-type", target: "commercial", actor: undefined })).not.toHaveProperty("refused");
    const refusal = gate(job);
    expect(refusal).toMatchObject({ code: "terminal_only" });
    expect(refusal!.message).toMatch(/Why: Commercial[^\n]* work is signed off at the terminal only\./);
    clearTerminalOnlyMarks();
    expect(markTerminalOnly({ enterpriseId, kind: "function", target: functionId, actor: undefined })).not.toHaveProperty("refused");
    expect(gate(job)).toMatchObject({ code: "terminal_only" });
  });

  it("refuses fixed-locked work", () => {
    const job = finishedOn(open({ name: "A will", kind: "matter", matterType: "will", matterNumber: "W-1" }).id);
    const refusal = gate(job);
    expect(refusal).toMatchObject({ code: "person_must_sign" });
    expect(refusal!.message.split("\n")[0]).toBe("A person must sign off Will work. Checker (AI worker) is an AI worker, so nothing was recorded.");
  });

  it("refuses an owner-locked type", () => {
    saveSignedPracticeSetting({ enterpriseId, lawPractice: true, customMatterTypes: [{ id: "trusts", label: "Trusts", locked: true }], version: 1, changedBy: "Amy Wise", at: 1 } as never);
    const job = finishedOn(open({ name: "Family trust", kind: "matter", matterType: "trusts", matterNumber: "T-1" }).id);
    expect(gate(job)).toMatchObject({ code: "person_must_sign" });
  });

  it("refuses a locked or people-only Function", () => {
    for (const mark of ["locked", "people-only"] as const) {
      expect(setFunctionMark({ functionId, mark, actor: undefined, as: "Amy Wise", reason: "Testing the gate." })).not.toHaveProperty("refused");
      expect(gate(finishedOn())).toMatchObject({ code: "person_must_sign" });
      clearFunctionMarks();
    }
  });

  it('refuses work under "no AI"', () => {
    const job = finishedOn(open({ name: "Private matter", kind: "matter", matterType: "commercial", matterNumber: "C-2", noAi: true }).id);
    expect(gate(job)).toMatchObject({ code: "person_must_sign" });
  });

  it("refuses an unverified work record (fail-closed chain)", () => {
    const work = open({ name: "Lease", kind: "matter", matterType: "commercial", matterNumber: "C-3" });
    const job = finishedOn(work.id);
    const table = (runtimeDb.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '%work%record%'").get() as { name: string } | undefined)?.name ?? "work_records";
    const column = (runtimeDb.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((one) => one.name).find((name) => /json/.test(name))!;
    runtimeDb.prepare(`UPDATE ${table} SET ${column} = replace(${column}, 'Lease', 'Lease (edited)')`).run();
    expect(gate(job)).toMatchObject({ code: "person_must_sign" });
  });

  it("refuses work whose type changed after the Task began, which the sign-off check alone would not", () => {
    const work = open({ name: "Lease", kind: "matter", matterType: "commercial", matterNumber: "C-4" });
    const job = finishedOn(work.id, Date.now() - 60_000);
    expect(changeMatterType({ workId: work.id, matterType: "employment", reason: "It is an employment matter.", actor: ownerAccount() })).not.toHaveProperty("refused");
    expect(refuseWorkUnderLocks({ workId: work.id, enterpriseId, functionId, when: "signoff" })).toBeUndefined();
    expect(gate(job)).toMatchObject({ code: "person_must_sign" });
  });

  it("calls the start-time lock check with the Task's creation time", () => {
    const job = finishedOn();
    const locks = vi.fn(() => undefined);
    refuseAiSigner({ job, signerWorkerId: getWorker("Checker")!.id, signerName: "Checker", locks, grantFor: () => ({ grantId: "g" }) });
    // The request text goes too, so a Task with no Function and no work is still word-checked (start-check work list A).
    expect(locks).toHaveBeenCalledWith({ workId: undefined, enterpriseId, functionId, when: "start", taskCreatedAt: job.createdAt, request: job.task });
  });

  it("treats an unknown or missing signer kind as AI, and refuses", () => {
    addWorker({ name: "Converter", run: function* (input: unknown) { return input; } });
    const job = finishedOn();
    expect(gate(job, "Converter")).toMatchObject({ code: "ai_signer_kind_unknown" });
    expect(refuseAiSigner({ job, signerWorkerId: undefined, signerName: "Someone" })).toMatchObject({ code: "ai_signer_kind_unknown" });
    expect(refuseAiSigner({ job, signerWorkerId: "wkr-not-registered", signerName: "Someone" })).toMatchObject({ code: "ai_signer_kind_unknown" });
  });

  it("keys on the stable Worker ID, not the name: a person's ID passes the gate whatever name is given", () => {
    const job = finishedOn();
    expect(refuseAiSigner({ job, signerWorkerId: getWorker("Amy Wise")!.id, signerName: "Checker" })).toBeUndefined();
    expect(refuseAiSigner({ job, signerWorkerId: getWorker("Checker")!.id, signerName: "Amy Wise" })).toMatchObject({ code: "ai_signer_no_grant" });
  });

  it("leaves a person's sign-off on the same work exactly as today", () => {
    // Locked work: today's sign-off check refuses a person too, with the same words.
    const will = finishedOn(open({ name: "A will", kind: "matter", matterType: "will", matterNumber: "W-2" }).id);
    const today = refuseWorkUnderLocks({ workId: will.workId, enterpriseId, functionId, when: "signoff" });
    const outcome = signOffTaskResult([will.id, "--as", "Amy Wise"], { password: "a long enough password" });
    if (today) expect(outcome).toMatchObject({ signedOff: false, message: `${today} Nothing was recorded.` });
    else expect(outcome.signedOff).toBe(true);
    // Ordinary work, and work whose type changed after it began: a person signs it off as before.
    const lease = open({ name: "Lease", kind: "matter", matterType: "commercial", matterNumber: "C-5" });
    const job = finishedOn(lease.id, Date.now() - 60_000);
    expect(changeMatterType({ workId: lease.id, matterType: "employment", reason: "It is an employment matter.", actor: ownerAccount() })).not.toHaveProperty("refused");
    expect(signOffTaskResult([job.id, "--as", "Amy Wise"], { password: "a long enough password" })).toMatchObject({ signedOff: true });
    expect(readResultSignOffStanding(job).state).toBe("signed");
  });
});

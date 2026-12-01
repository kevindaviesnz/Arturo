import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { queueWorkflowExecution } from "../agents/queueWorkflowExecution";
import { attachRuntimeToBusinessFunctionDefinition, clearBusinessFunctionDefinitions, listBusinessFunctionDefinitions } from "../business/businessFunctionDefinitionStore";
import { clearBusinessFunctions, saveBusinessFunction } from "../business/businessFunctionRuntimeStore";
import { setUpBusiness } from "../clients/clientCommands";
import { clearClients } from "../clients/clientStore";
import { addWorker, clearWorkers, registerWorkflowWorker } from "../control/workers";
import { clearWorkflows, createCapabilityWorkflow } from "../control/workflows";
import { requestDelegatedWork } from "../delegation/delegationRuntime";
import { clearDelegationRequests, listDelegationRequests } from "../delegation/delegationStore";
import { clearEnterprises, listEnterprises } from "../enterprise/enterpriseStore";
import { clearSignIn } from "../identity/companySignIn";
import type { Kernel } from "../kernel/kernel";
import { handleKernelDispatchCommand } from "../repl/kernelDispatchCommands";
import { handleRunCapCommand } from "../repl/manualWorkflowCommands";
import { handleWorkerLifecycleCommand } from "../repl/workerLifecycleCommands";
import { clearApprovalChains, getApprovalChain } from "../runtime/approvalChainStore";
import { clearJobs, listJobs } from "../runtime/jobQueue";
import { clearWorkflowRuns, listWorkflowRuns } from "../runtime/workflowRunStore";
import { clearStaffingAssignments } from "../staffing/staffingStore";
import { runtimeDb } from "../storage/runtimeDatabase";
import { giveFirstGoAhead, setUpEnterpriseArea } from "../testing/cliTestSetup";
import { refuseWorkUnderLocks, UNKNOWN_WORK_REFUSAL } from "../work/workLocks";
import { clearPracticeSettings } from "../work/practiceSetting";
import { clearWork } from "../work/workStore";
import { checkTaskStart, FIRST_TASK_GO_AHEAD_RULE_ID, NOTHING_STARTED } from "./taskStartCheck";

/**
 * Start-check work list A (1 Dec 2026): every way of starting work goes
 * through the one start check. Per path: no work type picked by a person is
 * refused with nothing written; a locked request ("a will") never reaches an
 * AI worker; and before the business's first go-ahead the Task waits for one.
 */
const reset = () => {
  clearJobs(); clearApprovalChains(); clearClients(); clearWorkers(); clearStaffingAssignments(); clearBusinessFunctions();
  clearBusinessFunctionDefinitions(); clearSignIn(); clearEnterprises(); clearWork(); clearPracticeSettings();
  clearDelegationRequests(); clearWorkflowRuns(); clearWorkflows();
  runtimeDb.prepare("DELETE FROM enterprise_worker_memberships").run();
};

let enterpriseId: string;
let functionId: string;
let log: { readonly mock: { readonly calls: unknown[][] } };
const logged = (): string => log.mock.calls.map((call) => call.join(" ")).join("\n");

const heldForFirstGoAhead = (jobId: string) => {
  expect(listJobs().find((job) => job.id === jobId)?.status).toBe("awaiting_approval");
  expect(getApprovalChain(jobId)?.governancePolicyId).toBe(FIRST_TASK_GO_AHEAD_RULE_ID);
};

beforeEach(() => {
  reset();
  log = vi.spyOn(console, "log").mockImplementation(() => undefined) as unknown as typeof log;
  setUpBusiness(["Harbour Legal", "--owner", "Amy Wise", "--about", "Sole law practice"]);
  enterpriseId = listEnterprises()[0]!.id;
  expect(setUpEnterpriseArea({ enterpriseId, name: "Drafting", purpose: "Drafting", helperName: "Drafting AI worker", helperKind: "auto", archetype: "creator", approver: "Amy Wise", as: "Amy Wise" }).created).toBe(true);
  expect(setUpEnterpriseArea({ enterpriseId, name: "Research", purpose: "Research", helperName: "Research AI worker", helperKind: "auto", archetype: "researcher", approver: "Amy Wise", as: "Amy Wise" }).created).toBe(true);
  functionId = listBusinessFunctionDefinitions().find((one) => one.label === "Drafting")!.id;
});
afterEach(() => { vi.restoreAllMocks(); reset(); });

describe("the one start check itself", () => {
  it("refuses an AI start a person made with no work type, and a locked request, before anything", () => {
    expect(checkTaskStart({ path: "delegation", origin: "person", destination: "ai", enterpriseId, functionId, request: "Draft a letter." }))
      .toMatchObject({ ok: false, code: "work_type_missing" });
    expect(checkTaskStart({ path: "delegation", origin: "person", destination: "ai", enterpriseId, functionId, typeReference: "general", request: "Draft a will." }))
      .toMatchObject({ ok: false, code: "work_type_locked" });
  });

  it("word-checks a start no person typed (kernel, deterministic worker), even with a Function", () => {
    const refused = checkTaskStart({ path: "kernel", origin: "kernel", destination: "ai", enterpriseId, functionId, request: "Draft a will for the client." });
    expect(refused).toMatchObject({ ok: false, code: "work_locked" });
    expect(!refused.ok && refused.message).toContain(NOTHING_STARTED);
    expect(checkTaskStart({ path: "workflow-worker", origin: "person", destination: "workflow", request: "Probate papers" }))
      .toMatchObject({ ok: false, code: "work_locked" });
    expect(checkTaskStart({ path: "kernel", origin: "kernel", destination: "ai", enterpriseId, functionId, request: "Draft a letter." }))
      .toMatchObject({ ok: true, holdForGoAhead: true });
  });

  it("a later step of a run needs no new type or go-ahead, but its locks are checked again", () => {
    expect(checkTaskStart({ path: "workflow-step", origin: "arturo", destination: "ai", enterpriseId, functionId, continuesRun: true, request: "Carry on." }))
      .toEqual({ ok: true, holdForGoAhead: false });
    // No Function and no work: the run's request is word-checked.
    expect(checkTaskStart({ path: "revision", origin: "arturo", destination: "ai", continuesRun: true, request: "Revise the will." }))
      .toMatchObject({ ok: false, code: "work_locked" });
  });

  it("a person's own work and a client record need no type; a record is still lock-checked", () => {
    expect(checkTaskStart({ path: "task", origin: "person", destination: "person", request: "Draft a will." })).toEqual({ ok: true, holdForGoAhead: false });
    expect(checkTaskStart({ path: "client-intake", origin: "arturo", destination: "record", enterpriseId, functionId, request: "Take down a new client: Jane" }))
      .toEqual({ ok: true, holdForGoAhead: false });
    expect(checkTaskStart({ path: "client-intake", origin: "arturo", destination: "record", request: "Take down a new client for a will" }))
      .toMatchObject({ ok: false, code: "work_locked" });
  });

  it("stops holding new Tasks once the business has given its first go-ahead", () => {
    giveFirstGoAhead({ enterpriseId, functionId, as: "Amy Wise" });
    expect(checkTaskStart({ path: "kernel", origin: "kernel", destination: "ai", enterpriseId, functionId, request: "Draft a letter." }))
      .toEqual({ ok: true, holdForGoAhead: false });
  });
});

describe("refuseWorkUnderLocks with no Function and no piece of work (fail closed)", () => {
  it("checks the request's words, and refuses when there are none", () => {
    expect(refuseWorkUnderLocks({ when: "start" })).toBe(UNKNOWN_WORK_REFUSAL);
    expect(refuseWorkUnderLocks({ when: "start", request: "   " })).toBe(UNKNOWN_WORK_REFUSAL);
    expect(refuseWorkUnderLocks({ when: "send", request: "Draft the codicil." })).toContain('mentions "codicil"');
    expect(refuseWorkUnderLocks({ when: "send", request: "Draft a supplier letter." })).toBeUndefined();
  });
});

describe("each start path", () => {
  const kernel = (input: string) => ({
    getState: () => ({ pendingCalls: { "call-1": { callId: "call-1", capability: "writing", input } } }),
  }) as unknown as Kernel;

  it("kernel dispatch: a locked call never reaches an AI worker; a clean one waits for the first go-ahead", () => {
    addWorker({ name: "Writer AI", kind: "ai", capabilities: ["writing"], run: function* (input: unknown) { return input; } });
    handleKernelDispatchCommand(kernel("Draft a will for the client."), ["call-1"]);
    expect(listJobs()).toHaveLength(0);
    expect(logged()).toContain("kernel call not dispatched: call-1");
    handleKernelDispatchCommand(kernel("Draft a supplier letter."), ["call-1"]);
    expect(listJobs()).toHaveLength(1);
    heldForFirstGoAhead(listJobs()[0]!.id);
    expect(logged()).toContain("kernel call waiting for a go-ahead");
  });

  it("/run-cap: refused with no type and on a locked request, writing no run; else held", () => {
    addWorker({ name: "Writer AI", kind: "ai", capabilities: ["writing"], run: function* (input: unknown) { return input; } });
    createCapabilityWorkflow("letters", ["writing"]);
    handleRunCapCommand(["letters", "Draft a supplier letter."]);
    handleRunCapCommand(["letters", "Draft a will.", "--type", "general"]);
    expect(listJobs()).toHaveLength(0);
    expect(listWorkflowRuns()).toHaveLength(0);
    handleRunCapCommand(["letters", "Draft a supplier letter.", "--type", "general"]);
    expect(listJobs()).toHaveLength(1);
    heldForFirstGoAhead(listJobs()[0]!.id);
    expect(listWorkflowRuns()[0]?.steps?.[0]?.status).toBe("awaiting_approval");
  });

  it("/workflow-run (a deterministic worker): a locked request is refused; a clean one waits for the first go-ahead", () => {
    registerWorkflowWorker("Formatter", { version: 1, steps: [{ operation: "template", template: "{{input}}" }] });
    handleWorkerLifecycleCommand("/workflow-run", ["Formatter", "Probate papers for the estate"]);
    expect(listJobs()).toHaveLength(0);
    handleWorkerLifecycleCommand("/workflow-run", ["Formatter", "Matter 12"]);
    expect(listJobs()).toHaveLength(1);
    heldForFirstGoAhead(listJobs()[0]!.id);
  });

  it("delegation: refused with no type and on a locked request, writing no request; else held", () => {
    attachRuntimeToBusinessFunctionDefinition("Research", "runtime-research");
    saveBusinessFunction({ id: "runtime-research", label: "Research", objective: "Keep doing Research.", ownerWorker: "Research AI worker", refinements: [], state: "running", jobIds: [] });
    const ask = (work: string, type?: string) => requestDelegatedWork({ fromBusinessFunction: "Drafting", toBusinessFunction: "Research", enterprise: enterpriseId, work, ...(type ? { type } : {}) });
    expect(() => ask("Find the supplier's terms.")).toThrow(NOTHING_STARTED);
    expect(() => ask("Find the will.", "general")).toThrow(NOTHING_STARTED);
    expect(listDelegationRequests()).toHaveLength(0);
    expect(listJobs()).toHaveLength(0);
    const request = ask("Find the supplier's terms.", "general");
    heldForFirstGoAhead(request.jobId!);
    expect(listJobs()[0]).toMatchObject({ businessFunctionId: listBusinessFunctionDefinitions().find((one) => one.label === "Research")!.id, workType: "general" });
  });

  it("a person-started workflow: refused with no type and on a locked objective, writing no run; queued once the go-ahead is given", () => {
    const plan = (objective: string) => ({ objective, steps: [{ archetype: "creator" as const, workerName: "Drafting AI worker", instruction: objective }] });
    expect(() => queueWorkflowExecution(plan("Draft the office notes."), [], enterpriseId)).toThrow(NOTHING_STARTED);
    expect(() => queueWorkflowExecution(plan("Draft the will."), [], enterpriseId, { typeReference: "general" })).toThrow(NOTHING_STARTED);
    expect(listWorkflowRuns()).toHaveLength(0);
    expect(listJobs()).toHaveLength(0);
    const held = queueWorkflowExecution(plan("Draft the office notes."), [], enterpriseId, { typeReference: "general" });
    heldForFirstGoAhead(held.jobIds[0]!);
    giveFirstGoAhead({ enterpriseId, functionId, as: "Amy Wise" });
    const queued = queueWorkflowExecution(plan("Draft the office notes."), [], enterpriseId, { typeReference: "general" });
    expect(listJobs().find((job) => job.id === queued.jobIds[0])?.status).toBe("queued");
  });
});

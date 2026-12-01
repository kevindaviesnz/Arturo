import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearBusinessFunctionDefinitions, listBusinessFunctionDefinitions } from "../business/businessFunctionDefinitionStore";
import { clearBusinessFunctions } from "../business/businessFunctionRuntimeStore";
import { setUpBusiness } from "../clients/clientCommands";
import { clearClients } from "../clients/clientStore";
import { addWorker, clearWorkers, createHumanWorker, getWorker } from "../control/workers";
import { clearEnterprises, listEnterprises } from "../enterprise/enterpriseStore";
import { clearSignIn, mayGiveGoAhead, maySignOff } from "../identity/companySignIn";
import { resolveApprovalCommandIdentity } from "../repl/approvalCommands";
import { createTask } from "../repl/taskRoutingCommands";
import { clearApprovalChains, getApprovalChain } from "../runtime/approvalChainStore";
import { approveJobInChain } from "../runtime/approvalRuntime";
import { clearJobs, getJob } from "../runtime/jobQueue";
import { clearStaffingAssignments, listStaffingAssignments, saveStaffingAssignment } from "../staffing/staffingStore";
import { runtimeDb } from "../storage/runtimeDatabase";
import { refuseAiSigner, isPersonWorker } from "../task/aiSignerGate";
import { hasGivenGoAhead } from "../task/taskStartCheck";
import { setUpEnterpriseArea } from "../testing/cliTestSetup";
import { clearPracticeSettings } from "../work/practiceSetting";
import { clearWork } from "../work/workStore";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import { join } from "node:path";
import { AUTO_APPROVE_REFUSAL, AUTO_LIVE_DATA_REFUSAL, parseBotArguments, refuseAutoOutsideIsolatedData, writeBotIsolatedMarker } from "./botArgs";
import {
  BOT_NOT_A_PERSON,
  BOT_OPERATOR_NAME,
  ensureBotOperatorRegistered,
  revokeBotOperatorRights,
} from "./botOperator";

/**
 * Fences work list B6 and B7 (1 Dec 2026): the bot operator is not a person
 * and never counts as a go-ahead or a sign-off; auto mode runs only on a
 * throwaway data folder and never with --approve.
 */
const reset = () => {
  clearJobs(); clearApprovalChains(); clearClients(); clearWorkers(); clearStaffingAssignments(); clearBusinessFunctions();
  clearBusinessFunctionDefinitions(); clearSignIn(); clearEnterprises(); clearWork(); clearPracticeSettings();
  runtimeDb.prepare("DELETE FROM enterprise_worker_memberships").run();
};

let enterpriseId: string;
let functionId: string;

/** A bot operator as a run from before B6 left it: a human guardian, staffed as approver. */
const legacyBot = () => {
  addWorker(createHumanWorker(BOT_OPERATOR_NAME, "guardian"));
  saveStaffingAssignment({ businessFunctionId: functionId, workerName: BOT_OPERATOR_NAME, role: "human-approver", rationale: "Old bot run." });
};

beforeEach(() => {
  reset();
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  setUpBusiness(["Harbour Legal", "--owner", "Amy Wise", "--about", "Sole law practice"]);
  enterpriseId = listEnterprises()[0]!.id;
  expect(setUpEnterpriseArea({ enterpriseId, name: "Drafting", purpose: "Drafting", helperName: "Drafting AI worker", helperKind: "auto", archetype: "creator", approver: "Amy Wise", as: "Amy Wise" }).created).toBe(true);
  functionId = listBusinessFunctionDefinitions().find((one) => one.label === "Drafting")!.id;
});
afterEach(() => { vi.restoreAllMocks(); reset(); });

describe("the bot operator is not a person (B6)", () => {
  it("is registered as its own kind, with no approver staffing", () => {
    ensureBotOperatorRegistered();
    expect(getWorker(BOT_OPERATOR_NAME)?.kind).toBe("bot");
    expect(listStaffingAssignments().filter((one) => one.workerName === BOT_OPERATOR_NAME)).toEqual([]);
    expect(isPersonWorker(getWorker(BOT_OPERATOR_NAME))).toBe(false);
  });

  it("can't sign off or give a go-ahead, as a bot or as a person registered by an older run", () => {
    ensureBotOperatorRegistered();
    expect(maySignOff(enterpriseId, BOT_OPERATOR_NAME)).toBe(false);
    expect(mayGiveGoAhead(enterpriseId, BOT_OPERATOR_NAME)).toBe(false);
    expect(() => resolveApprovalCommandIdentity(["task-1", "--as", BOT_OPERATOR_NAME])).toThrow(BOT_NOT_A_PERSON);
    legacyBot();
    expect(getWorker(BOT_OPERATOR_NAME)?.kind).toBe("human");
    expect(maySignOff(enterpriseId, BOT_OPERATOR_NAME)).toBe(false);
    expect(maySignOff(undefined, BOT_OPERATOR_NAME)).toBe(false);
    expect(mayGiveGoAhead(enterpriseId, BOT_OPERATOR_NAME)).toBe(false);
    expect(isPersonWorker(getWorker(BOT_OPERATOR_NAME))).toBe(false);
    expect(() => resolveApprovalCommandIdentity(["task-1", "--as", BOT_OPERATOR_NAME])).toThrow(BOT_NOT_A_PERSON);
    // A person is unaffected.
    expect(maySignOff(enterpriseId, "Amy Wise")).toBe(true);
  });

  it("is refused by the AI-signer gate, by its Worker ID or by its name", () => {
    const task = createTask(["Draft a supplier letter.", "--function", functionId, "--enterprise", enterpriseId, "--type", "general"]);
    const job = getJob(task.taskId!)!;
    ensureBotOperatorRegistered();
    expect(refuseAiSigner({ job, signerWorkerId: getWorker(BOT_OPERATOR_NAME)!.id, signerName: BOT_OPERATOR_NAME })).toMatchObject({ code: "bot_signer", message: expect.stringContaining(BOT_NOT_A_PERSON) });
    legacyBot();
    expect(refuseAiSigner({ job, signerWorkerId: getWorker(BOT_OPERATOR_NAME)!.id, signerName: BOT_OPERATOR_NAME })).toMatchObject({ code: "bot_signer" });
    expect(refuseAiSigner({ job, signerWorkerId: undefined, signerName: BOT_OPERATOR_NAME })).toMatchObject({ code: "bot_signer" });
  });

  it("a go-ahead recorded under the bot's name by an older run is not the business's first go-ahead", () => {
    const task = createTask(["Draft a supplier letter.", "--function", functionId, "--enterprise", enterpriseId, "--type", "general"]);
    approveJobInChain(task.taskId!, BOT_OPERATOR_NAME);
    expect(getApprovalChain(task.taskId!)?.status).toBe("approved");
    expect(hasGivenGoAhead(enterpriseId)).toBe(false);
  });

  it("loses the approver rights an older run gave it when a run ends", () => {
    legacyBot();
    expect(revokeBotOperatorRights()).toEqual({ staffingRemoved: 1, reRegistered: true });
    expect(getWorker(BOT_OPERATOR_NAME)?.kind).toBe("bot");
    expect(listStaffingAssignments().filter((one) => one.workerName === BOT_OPERATOR_NAME)).toEqual([]);
    // Amy's own staffing is untouched.
    expect(listStaffingAssignments(functionId).some((one) => one.workerName === "Amy Wise")).toBe(true);
    expect(revokeBotOperatorRights()).toEqual({ staffingRemoved: 0, reRegistered: false });
  });
});

describe("bot auto mode (B7)", () => {
  it("never takes --approve", () => {
    expect(parseBotArguments(["bot", "auto", "grow a practice", "--approve"])).toEqual({ ok: false, error: AUTO_APPROVE_REFUSAL });
    expect(parseBotArguments(["bot", "auto", "grow a practice"])).toMatchObject({ ok: true, mode: { kind: "auto", mayApprove: false } });
    // A script may still type approve lines that name a person.
    expect(parseBotArguments(["bot", "001", "--approve"])).toMatchObject({ ok: true, mode: { kind: "scripted", mayApprove: true } });
  });

  it("runs only on the throwaway data folder ui:bot:isolated makes", () => {
    const folder = mkdtempSync(join(os.tmpdir(), "arturo-bot."));
    const database = join(folder, "runtime.db");
    writeFileSync(database, "");
    const env = { ARTURO_DATA_DIRECTORY: folder, ARTURO_RUNTIME_DATABASE_PATH: database };
    try {
      expect(refuseAutoOutsideIsolatedData({})).toBe(AUTO_LIVE_DATA_REFUSAL);
      expect(refuseAutoOutsideIsolatedData({ ARTURO_DATA_DIRECTORY: "/Users/kevin/Arturo/cli/.data", ARTURO_RUNTIME_DATABASE_PATH: "/Users/kevin/Arturo/cli/.data/runtime.db" })).toBe(AUTO_LIVE_DATA_REFUSAL);
      expect(refuseAutoOutsideIsolatedData({ ...env })).toBe(AUTO_LIVE_DATA_REFUSAL);
      writeFileSync(join(folder, ".arturo-bot-isolated"), "   ");
      expect(refuseAutoOutsideIsolatedData(env)).toBe(AUTO_LIVE_DATA_REFUSAL);
      writeBotIsolatedMarker(folder);
      expect(refuseAutoOutsideIsolatedData(env)).toBeUndefined();
      expect(refuseAutoOutsideIsolatedData({ ARTURO_DATA_DIRECTORY: folder, ARTURO_RUNTIME_DATABASE_PATH: join(os.tmpdir(), "runtime.db") })).toBe(AUTO_LIVE_DATA_REFUSAL);
      const outside = mkdtempSync(join(os.tmpdir(), "arturo-not-bot-"));
      try {
        // A real folder that is not under the same check: missing marker is enough.
        expect(refuseAutoOutsideIsolatedData({ ARTURO_DATA_DIRECTORY: outside, ARTURO_RUNTIME_DATABASE_PATH: join(outside, "runtime.db") })).toBe(AUTO_LIVE_DATA_REFUSAL);
      } finally {
        rmSync(outside, { recursive: true, force: true });
      }
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});

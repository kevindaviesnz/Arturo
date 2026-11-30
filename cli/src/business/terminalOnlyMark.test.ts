import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clearBusinessFunctionDefinitions, listBusinessFunctionDefinitions } from "./businessFunctionDefinitionStore";
import { setUpBusiness } from "../clients/clientCommands";
import { clearWorkers } from "../control/workers";
import { clearEnterprises, listEnterprises } from "../enterprise/enterpriseStore";
import { accountFromSession, clearSignIn, redeemInvite, turnOnSignIn, type Account } from "../identity/companySignIn";
import { clearJobs, enqueueJob, replaceJob } from "../runtime/jobQueue";
import { runtimeDb } from "../storage/runtimeDatabase";
import { loadTerminalOnlyMarkRow, saveTerminalOnlyMarkRow } from "../storage/terminalOnlyMarkRepository";
import { setUpEnterpriseArea } from "../testing/cliTestSetup";
import { clearSignOffRules, describeSignOffRule, formatFunctionSignOffLine, recordSetupSignOffAnswer } from "./signOffRules";
import { formatUiBusinessFunctionDetail } from "../ui/uiCommandHandlers";
import { getBusinessFunctionDefinition } from "./businessFunctionDefinitionStore";
import { runSignOffRuleCommand } from "./signOffRuleCommand";
import {
  clearTerminalOnlyMarks,
  describeTerminalOnlyMarks,
  getTerminalOnlyStanding,
  isTerminalOnly,
  markTerminalOnly,
  removeTerminalOnlyMark,
} from "./terminalOnlyMark";

// The "sign off at the terminal only" mark (off-terminal sign-off final;
// worker sign-off final, story 5).

const reset = () => {
  clearJobs(); clearTerminalOnlyMarks(); clearSignOffRules(); clearBusinessFunctionDefinitions(); clearWorkers(); clearSignIn(); clearEnterprises();
  runtimeDb.prepare("DELETE FROM enterprise_worker_memberships").run();
  runtimeDb.prepare("DELETE FROM enterprise_user_memberships").run();
  runtimeDb.prepare("DELETE FROM identity_users").run();
  runtimeDb.prepare("DELETE FROM identity_sessions").run();
};

let enterpriseId: string;
let functionId: string;

const owner = (): Account => {
  const turned = turnOnSignIn({ enterpriseId, owner: "Amy Wise" });
  if ("refused" in turned) throw new Error(turned.refused);
  const joined = redeemInvite({ code: turned.code, password: "a long enough password" });
  if ("refused" in joined) throw new Error(joined.refused);
  return accountFromSession(joined.token)!;
};

describe('the "sign off at the terminal only" mark', () => {
  beforeEach(() => {
    reset();
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    setUpBusiness(["Harbour Legal", "--owner", "Amy Wise", "--about", "Sole law practice"]);
    enterpriseId = listEnterprises()[0]!.id;
    expect(setUpEnterpriseArea({ enterpriseId, name: "Wills", purpose: "Wills", helperName: "Wills AI worker", helperKind: "auto", archetype: "creator", approver: "Amy Wise", as: "Amy Wise" }).created).toBe(true);
    functionId = listBusinessFunctionDefinitions().find((one) => one.label === "Wills")!.id;
  });
  afterEach(() => { vi.restoreAllMocks(); reset(); });

  it("takes effect at once at the terminal, and makes the Function always need a person", () => {
    const job = replaceJob({ ...enqueueJob("Draft the will.", undefined, { businessFunctionId: functionId, enterpriseId }), status: "completed", output: "A will." });
    expect(isTerminalOnly(job)).toBe(false);
    expect(recordSetupSignOffAnswer({ functionId, answer: "person-or-ai", as: "Amy Wise" })).not.toHaveProperty("refused");
    const marked = markTerminalOnly({ enterpriseId, kind: "function", target: functionId, actor: undefined });
    expect(marked).toMatchObject({ message: expect.stringContaining("From now on Wills work is signed off at the terminal only.") });
    expect(isTerminalOnly(job)).toBe(true);
    expect(describeSignOffRule(functionId)).toBe("A person must always sign off.");
    expect(describeTerminalOnlyMarks(enterpriseId)).toEqual(["Wills work: signed off at the terminal only."]);
    expect(markTerminalOnly({ enterpriseId, kind: "function", target: functionId, actor: undefined })).toMatchObject({ refused: expect.stringContaining("already") });
  });

  it("shows the rule line on the Function detail screen (story 6)", () => {
    expect(formatFunctionSignOffLine(functionId)).toBe("  Who signs off: Not decided yet: only a person can sign off.");
    const detail = formatUiBusinessFunctionDetail(getBusinessFunctionDefinition(functionId)!, "Harbour Legal", enterpriseId);
    expect(detail).toContain("  Who signs off: Not decided yet: only a person can sign off.");
    markTerminalOnly({ enterpriseId, kind: "function", target: functionId, actor: undefined });
    expect(formatFunctionSignOffLine(functionId)).toBe("  Who signs off: A person must always sign off, at the terminal only.");
  });

  it("marks a work type by its id or its words, and refuses an unknown one", () => {
    expect(markTerminalOnly({ enterpriseId, kind: "work-type", target: "Commercial", actor: undefined })).not.toHaveProperty("refused");
    expect(getTerminalOnlyStanding(enterpriseId, "work-type", "commercial").on).toBe(true);
    expect(markTerminalOnly({ enterpriseId, kind: "work-type", target: "pirate treasure", actor: undefined })).toMatchObject({ refused: expect.stringContaining("no work type called") });
  });

  it("needs the owner signed in, and a typed reason, to remove it", () => {
    markTerminalOnly({ enterpriseId, kind: "function", target: functionId, actor: undefined });
    expect(removeTerminalOnlyMark({ enterpriseId, kind: "function", target: functionId, actor: undefined, reason: "No longer needed." })).toMatchObject({ refused: expect.stringContaining("Only the owner, signed in") });
    const account = owner();
    expect(removeTerminalOnlyMark({ enterpriseId, kind: "function", target: functionId, actor: account, reason: "yes" })).toMatchObject({ refused: expect.stringContaining("not only yes") });
    expect(getTerminalOnlyStanding(enterpriseId, "function", functionId).on).toBe(true);
    expect(removeTerminalOnlyMark({ enterpriseId, kind: "function", target: functionId, actor: account, reason: "Amy now signs wills off from the page." })).not.toHaveProperty("refused");
    expect(getTerminalOnlyStanding(enterpriseId, "function", functionId)).toMatchObject({ on: false, state: "verified" });
  });

  it("counts a mark that does not verify as on (fail closed)", () => {
    markTerminalOnly({ enterpriseId, kind: "function", target: functionId, actor: undefined });
    const record = JSON.parse(loadTerminalOnlyMarkRow(enterpriseId, "function", functionId)!);
    saveTerminalOnlyMarkRow(enterpriseId, "function", functionId, JSON.stringify({ ...record, on: false }));
    expect(getTerminalOnlyStanding(enterpriseId, "function", functionId)).toMatchObject({ on: true, state: "unverified" });
    saveTerminalOnlyMarkRow(enterpriseId, "function", functionId, "not json");
    expect(getTerminalOnlyStanding(enterpriseId, "function", functionId).on).toBe(true);
  });

  it("is reached from /sign-off-rule terminal-only and shown in status", () => {
    const out = runSignOffRuleCommand(["terminal-only", "--function", "Wills"]);
    expect(out[0]!.body).toContain("From now on Wills work is signed off at the terminal only.");
    const status = runSignOffRuleCommand(["status"]);
    expect(status[0]!.body).toContain("Signed off at the terminal only:");
    expect(status[0]!.body).toContain("Wills work: signed off at the terminal only.");
    expect(runSignOffRuleCommand(["terminal-only"])[0]!.label).toBe("Refused");
  });
});

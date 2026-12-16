import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearBusinessFunctionDefinitions, listBusinessFunctionDefinitions } from "../business/businessFunctionDefinitionStore";
import { clearBusinessFunctions } from "../business/businessFunctionRuntimeStore";
import { setUpBusiness } from "../clients/clientCommands";
import { clearClients } from "../clients/clientStore";
import { clearWorkers } from "../control/workers";
import { clearEnterprises, listEnterprises, updateEnterpriseMission } from "../enterprise/enterpriseStore";
import { clearSignIn } from "../identity/companySignIn";
import { createTask } from "../repl/taskRoutingCommands";
import { clearApprovalChains } from "../runtime/approvalChainStore";
import { clearJobs, getJob, replaceJob } from "../runtime/jobQueue";
import { clearRuntimeEventStore } from "../runtime/runtimeEventStore";
import {
  exportCompletedTaskOutput,
  resolveTaskOutputDirectory,
} from "../runtime/taskOutputExport";
import { signInSandboxOwner } from "../scenarios/sandboxSession";
import { clearStaffingAssignments } from "../staffing/staffingStore";
import { runtimeDb } from "../storage/runtimeDatabase";
import { setUpEnterpriseArea } from "../testing/cliTestSetup";
import { clearPracticeSettings } from "../work/practiceSetting";
import { clearWork } from "../work/workStore";
import {
  clearCommandMenu,
  handleCommandMenuReply,
  handleUiCommand,
  startTaskSignOffMenu,
} from "./uiCommandHandlers";
import {
  appendCommandHistory,
  isLikelySecretHistoryLine,
  loadCommandHistory,
} from "./uiCommandHistory";
import { createUiOverviewEntries } from "./uiOverviewEntries";
import { answerDecisionOrHandoverPassword, startDecisionPassword } from "./uiOwnerSignIn";
import { clearSetupFlow, replyToSetup, startSetupFlow } from "../setup/setupFlow";
import {
  extractSignOffCheckpoints,
  formatSignOffTaskPreviewLines,
} from "./uiSignOffResumeHelpers";
import { describeRuntimeEventType } from "./uiTimelineEntries";
import { clearTerminalUserSession } from "./uiUserSession";

function resetAll(): void {
  clearCommandMenu();
  clearTerminalUserSession();
  clearJobs();
  clearApprovalChains();
  clearRuntimeEventStore();
  clearClients();
  clearWorkers();
  clearStaffingAssignments();
  clearBusinessFunctions();
  clearBusinessFunctionDefinitions();
  clearSignIn();
  clearEnterprises();
  clearWork();
  clearPracticeSettings();
  runtimeDb.prepare("DELETE FROM enterprise_worker_memberships").run();
}

describe("Wave 2 (v1.0.0) operator readiness fixes (Defects #6–#11)", () => {
  let enterpriseId: string;
  let functionId: string;
  const tempDirs: string[] = [];

  beforeEach(() => {
    resetAll();
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    setUpBusiness(["Harbour Legal", "--owner", "Principal Lawyer", "--about", "Sole law practice"]);
    enterpriseId = listEnterprises()[0]!.id;
    expect(
      setUpEnterpriseArea({
        enterpriseId,
        name: "Client Advice",
        purpose: "Draft client commercial advice",
        helperName: "Advice Drafter",
        helperKind: "auto",
        archetype: "creator",
        approver: "Principal Lawyer",
        as: "Principal Lawyer",
      }).created
    ).toBe(true);
    functionId = listBusinessFunctionDefinitions().find((one) => one.label === "Client Advice")!.id;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetAll();
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("Defect #6: signed-in terminal session lets /approve and /reject run as printed while staying fail-closed when signed out", async () => {
    const created = createTask([
      "Draft an initial engagement letter.",
      "--function",
      functionId,
      "--enterprise",
      enterpriseId,
      "--asked-by",
      "Principal Lawyer",
      "--type",
      "general",
    ]);
    expect(created.created).toBe(true);
    const taskId = created.taskId!;

    // Signed out: bare /approve <id> without --as MUST still fail closed.
    const unsignedOut = await handleUiCommand("/approve", [taskId]);
    expect(unsignedOut[0]!.label).toBe("Refused");
    expect(getJob(taskId)?.status).toBe("awaiting_approval");

    // Sign in as Principal Lawyer: /approve <id> now works directly as printed!
    const signedIn = signInSandboxOwner({
      enterpriseId,
      ownerName: "Principal Lawyer",
      email: "principal@harbourlegal.example",
    });
    expect(signedIn.ok).toBe(true);

    // Mismatched --as while signed in must be refused.
    const mismatch = await handleUiCommand("/approve", [taskId, "--as", "Someone Else"]);
    expect(mismatch[0]!.label).toBe("Refused");
    expect(mismatch[0]!.body).toContain("cannot approve work as Someone Else");

    // Printed command `/approve task-1` succeeds cleanly without re-prompting password.
    const approved = await handleUiCommand("/approve", [taskId]);
    expect(approved[0]!.label).toBe("Approval");
    expect(approved[0]!.body).toContain("The work will run now");
    expect(getJob(taskId)?.status).toBe("queued");
  });

  it("Defect #7: quarantines unsigned drafts in Arturo drafts (unsigned) and never labels them exported in /timeline", () => {
    const defaultDir = resolveTaskOutputDirectory({});
    expect(defaultDir).toContain("Arturo drafts (unsigned)");
    expect(defaultDir).not.toContain("Arturo outputs");

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "arturo-draft-"));
    tempDirs.push(dir);
    const created = createTask([
      "Draft a short memo.",
      "--function",
      functionId,
      "--enterprise",
      enterpriseId,
      "--asked-by",
      "Principal Lawyer",
      "--type",
      "general",
    ]);
    const job = replaceJob({
      ...getJob(created.taskId!)!,
      status: "completed",
      output: "Draft memo text.",
      rawOutput: "Draft memo text.",
      completedAt: Date.now(),
    });
    const saved = exportCompletedTaskOutput(job, { ARTURO_OUTPUT_DIRECTORY: dir });
    expect(saved.exported).toBe(true);
    if (saved.exported) {
      const content = fs.readFileSync(saved.filePath, "utf8");
      expect(content).toContain("UNSIGNED AI DRAFT — NOT SIGNED OFF OR EXPORTED FOR EXTERNAL USE");
    }

    expect(describeRuntimeEventType("task.draft.saved")).toBe("Unsigned draft saved (not signed off)");
    expect(describeRuntimeEventType("task.output.exported")).toBe("Unsigned draft saved (not signed off)");
  });

  it("Defect #8 & #11: /signoff shows full text + checkpoints, offers set-aside, blocks double sign-off, and strips --reason", async () => {
    signInSandboxOwner({
      enterpriseId,
      ownerName: "Principal Lawyer",
      email: "principal@harbourlegal.example",
    });

    const created = createTask([
      "Draft fee estimate.",
      "--function",
      functionId,
      "--enterprise",
      enterpriseId,
      "--asked-by",
      "Principal Lawyer",
      "--type",
      "general",
    ]);
    const taskId = created.taskId!;
    const bodyLines = Array.from({ length: 24 }, (_, idx) => `Paragraph ${idx + 1}: standard terms.`);
    const draft = [
      "Dear [Client],",
      "Our estimated fee is NZ$2,500 plus 15% GST, payable within 14 business days of 16 December 2026.",
      "Assumption: no dispute or tribunal work is included (lawyer must verify scope).",
      ...bodyLines,
    ].join("\n");

    replaceJob({
      ...getJob(taskId)!,
      status: "completed",
      output: `Evidence status: UNVERIFIED MODEL SYNTHESIS\nExternal tools used: none\n\n${draft}`,
      rawOutput: draft,
      completedAt: Date.now(),
    });

    const checkpoints = extractSignOffCheckpoints(draft);
    expect(checkpoints.some((c) => c.includes("NZ$2,500"))).toBe(true);
    expect(checkpoints.some((c) => c.includes("16 December 2026"))).toBe(true);
    expect(checkpoints.some((c) => c.includes("[Client]"))).toBe(true);
    expect(checkpoints.some((c) => c.includes("Assumption"))).toBe(true);

    // Full 27-line draft is shown without truncation.
    const preview = formatSignOffTaskPreviewLines(taskId).join("\n");
    expect(preview).toContain("Check before signing:");
    expect(preview).toContain("Paragraph 24: standard terms.");
    expect(preview).not.toContain("Preview cut short");

    // Sign-off prompt offers "set aside" directly.
    const prompt = startTaskSignOffMenu(taskId, "Principal Lawyer");
    expect(prompt[0]!.body).toContain("set aside to reject this draft");

    // Replying "set aside" transitions directly into set-aside reason flow.
    const setAsidePrompt = await handleCommandMenuReply("set aside");
    expect(setAsidePrompt?.[0]?.body).toContain("Type a short reason");
    clearCommandMenu();

    // Direct /task setaside with --reason strips the flag cleanly.
    const setAsideResult = await handleUiCommand("/task", [
      "setaside",
      taskId,
      "--reason",
      "Wrong GST rate",
    ]);
    expect(setAsideResult[0]!.label).toBe("Result set aside");
    expect(setAsideResult[0]!.body).toContain("Wrong GST rate");
    expect(setAsideResult[0]!.body).not.toContain("--reason");

    // Opening /signoff on a set-aside task refuses instead of reopening.
    const reopened = startTaskSignOffMenu(taskId, "Principal Lawyer");
    expect(reopened[0]!.label).toBe("Result set aside");
  });

  it("Defect #9: /overview distinguishes signed-off vs awaiting sign-off vs set-aside, shows ready (on demand), and does not nag /staff", () => {
    const t1 = createTask([
      "Draft client note.",
      "--function",
      functionId,
      "--enterprise",
      enterpriseId,
      "--asked-by",
      "Principal Lawyer",
      "--type",
      "general",
    ]);
    replaceJob({
      ...getJob(t1.taskId!)!,
      status: "completed",
      output: "Draft note.",
      completedAt: Date.now(),
    });

    const entries = createUiOverviewEntries();
    const business = entries.find((entry) => entry.label === "Your business")!;
    expect(business.body).toContain("1 awaiting sign-off (1 total)");
    expect(business.body).not.toContain("1/1 tasks done");
    expect(business.body).toContain("ready (on demand)");
    expect(business.body).not.toContain('"Client Advice" off');
  });

  it("Defect #11: command history never stores API keys or mistyped passwords after auth commands", () => {
    expect(isLikelySecretHistoryLine("sk-ant-api03-secretkey1234567890")).toBe(true);
    expect(isLikelySecretHistoryLine("AIzaSyA1234567890abcdefghijklmno")).toBe(true);
    expect(isLikelySecretHistoryLine("SandboxDemo-2026!", "/approve task-1")).toBe(true);
    expect(isLikelySecretHistoryLine("/overview", "/approve task-1")).toBe(false);
    expect(isLikelySecretHistoryLine("Draft a letter for Smithers", "/approve task-1")).toBe(false);

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "arturo-hist-"));
    tempDirs.push(dir);
    const histPath = path.join(dir, "command-history.json");
    appendCommandHistory("/approve task-1", histPath);
    appendCommandHistory("SandboxDemo-2026!", histPath);
    appendCommandHistory("sk-proj-1234567890abcdef", histPath);
    appendCommandHistory("/overview", histPath);
    expect(loadCommandHistory(histPath)).toEqual(["/approve task-1", "/overview"]);
  });

  it("v1.0.1: /setup confirms before adding a second business and password prompt escapes cleanly on slash commands", async () => {
    clearSetupFlow();
    updateEnterpriseMission(enterpriseId, "Advise small businesses on commercial matters.");
    signInSandboxOwner({
      enterpriseId,
      ownerName: "Principal Lawyer",
      email: "principal@harbourlegal.example",
    });
    // Harbour Legal is now completely set up (mission + owner + staffed function).
    const prompt = await startSetupFlow();
    expect(prompt[0]!.label).toBe("Step 1 of 4");
    expect(prompt[0]!.body).toContain("already set up");
    expect(prompt[0]!.body).toContain("add another business");

    const invalid = await replyToSetup("maybe");
    expect(invalid[0]!.body).toContain("Please reply 1");

    const kept = await replyToSetup("2");
    expect(kept[0]!.body).toContain("Kept your existing business");

    // Password prompt cancels cleanly instead of treating /exit as a wrong password.
    let called = false;
    startDecisionPassword("Principal Lawyer", () => {
      called = true;
      return [];
    });
    const escaped = await answerDecisionOrHandoverPassword("/exit");
    expect(called).toBe(false);
    expect(escaped?.[0]?.label).toBe("Cancelled");
    expect(escaped?.[0]?.body).toContain("Re-run /exit now");
  });
});

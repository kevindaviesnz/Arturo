import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { clearBusinessFunctionDefinitions, createAndSaveBusinessFunctionDefinition } from "../business/businessFunctionDefinitionStore";
import { clearFunctionMarks, setFunctionMark } from "../business/functionMark";
import { addWorker, clearWorkers, createHumanWorker, registerAiWorker } from "../control/workers";
import { clearEnterprises, createAndSaveEnterprise } from "../enterprise/enterpriseStore";
import { clearSignIn, setSignOffRight, turnOnSignIn } from "../identity/companySignIn";
import { assignWorkerOwnership, clearIdentityRecords } from "../identity/organisationIdentity";
import { addWatchedFolder, clearWatchedFolders } from "../intake/watchedFolderRuntime";
import { clearApprovalChains } from "../runtime/approvalChainStore";
import { clearJobs, enqueueJob, replaceJob } from "../runtime/jobQueue";
import { clearPassOns, setPassOn } from "../runtime/passOnRules";
import { clearStaffingAssignments, saveStaffingAssignment } from "../staffing/staffingStore";
import { clearPolicyRules } from "../storage/policyRepository";
import { createUiOverviewEntries } from "./uiOverviewEntries";
import { startGovernanceMenu } from "./uiCommandHandlers";
import {
  formatCompactSafetyOverviewLines,
  formatLiveGovernancePostureLines,
  formatStartupGovernanceLine,
  formatTaskGovernanceReceipt,
} from "./uiGovernanceSummary";
import { formatCurrentJobSection } from "./uiJobDetailEntries";

function reset(): void {
  clearWatchedFolders();
  clearPolicyRules();
  clearPassOns();
  clearFunctionMarks();
  clearApprovalChains();
  clearJobs();
  clearStaffingAssignments();
  clearWorkers();
  clearBusinessFunctionDefinitions();
  clearSignIn();
  clearIdentityRecords();
  clearEnterprises();
}

function seedPublishingHouse() {
  const enterprise = createAndSaveEnterprise({
    name: "Kid's stories",
    mission: "Writes children's stories.",
  });
  const writerFn = createAndSaveBusinessFunctionDefinition({
    id: `${enterprise.id}:story-writing`,
    enterpriseId: enterprise.id,
    label: "Story Writing",
    objective: "Write children's stories.",
  });
  const editorFn = createAndSaveBusinessFunctionDefinition({
    id: `${enterprise.id}:editor`,
    enterpriseId: enterprise.id,
    label: "Editor",
    objective: "Check children's stories.",
  });
  const hrFn = createAndSaveBusinessFunctionDefinition({
    id: `${enterprise.id}:hiring`,
    enterpriseId: enterprise.id,
    label: "Hiring",
    objective: "Screen job applicants.",
  });

  addWorker(createHumanWorker("Kevin Davies", "guardian"));
  assignWorkerOwnership({ workerName: "Kevin Davies", enterpriseId: enterprise.id });
  setSignOffRight({ enterpriseId: enterprise.id, person: "Kevin Davies", canSignOff: true, actor: undefined });
  turnOnSignIn({ enterpriseId: enterprise.id, owner: "Kevin Davies" });

  addWorker(createHumanWorker("Sammy Editor", "creator"));
  assignWorkerOwnership({ workerName: "Sammy Editor", enterpriseId: enterprise.id });

  registerAiWorker("Story Writing drafter", "creator");
  saveStaffingAssignment({ businessFunctionId: writerFn.id, workerName: "Story Writing drafter", role: "ai", rationale: "Staffed." });
  registerAiWorker("Story Editor", "reviewer");
  saveStaffingAssignment({ businessFunctionId: editorFn.id, workerName: "Story Editor", role: "ai", rationale: "Staffed." });

  setFunctionMark({ functionId: hrFn.id, mark: "people-only", actor: undefined, as: "Kevin Davies" });
  setPassOn({ enterpriseId: enterprise.id, functionId: writerFn.id, mode: "send", to: "Editor", gate: true, as: "Kevin Davies" });

  return { enterprise, writerFn, editorFn, hrFn };
}

describe("governance visibility surfaces", () => {
  beforeEach(reset);
  afterEach(reset);

  it("renders a live startup banner, /overview Trust layer, and /governance dashboard", () => {
    seedPublishingHouse();

    const startup = formatStartupGovernanceLine({});
    expect(startup).toContain("Governance:");
    expect(startup).toContain("Local only");
    expect(startup).toContain("External access blocked");
    expect(startup).toContain("Owner: Kevin Davies");

    const posture = formatLiveGovernancePostureLines({}).join("\n");
    expect(posture).toContain("Model boundary:");
    expect(posture).toContain("External access:");
    expect(posture).toContain("Sign-in on · Owner: Kevin Davies · 1 limited worker (Sammy Editor)");
    expect(posture).toContain("2 AI allowed · 1 people-only · 0 locked");
    expect(posture).toContain("Story Writing -> Editor (AI pass/reject gate)");

    const overview = createUiOverviewEntries();
    const safetyCard = overview.find((entry) => entry.label === "Safety");
    expect(safetyCard?.body).toContain("Owner: Kevin Davies");
    expect(safetyCard?.body).toContain("Run /governance to see every safety rule.");
    // Compact overview keeps total body lines tight and hides zero-count noise
    const totalLines = overview.flatMap((entry) => entry.body.split("\n")).length;
    expect(totalLines).toBeLessThanOrEqual(12);
    expect(overview.map((entry) => entry.body).join("\n")).not.toContain("Custom policies");

    // Non-nominal external access breaks out as an explicit plain-text [NOTE]
    const openNetLines = formatCompactSafetyOverviewLines({
      ARTURO_HTTP_ALLOWED_HOSTS: "www.cisa.gov",
    }).join("\n");
    expect(openNetLines).toContain("[NOTE] Internet access open");
    expect(openNetLines).toContain("www.cisa.gov");
    expect(openNetLines).not.toMatch(/\x1b\[/);

    const govMenu = startGovernanceMenu();
    expect(govMenu[0]!.body).toContain("Model boundary:");
    expect(govMenu[0]!.body).toContain("1. Add a rule");
  });

  it("surfaces active watched folders in startup banner, /overview, and /governance", () => {
    const { enterprise } = seedPublishingHouse();
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "arturo-gov-watch-"));
    try {
      addWatchedFolder({
        folder: tmpDir,
        enterpriseId: enterprise.id,
        enterpriseName: enterprise.name,
        functionLabel: "Story Writing",
        instruction: "Polish submitted story.",
        setUpBy: "Kevin Davies",
      });

      expect(formatStartupGovernanceLine({})).toContain("1 watched folder");
      const posture = formatLiveGovernancePostureLines({}).join("\n");
      expect(posture).toContain(`Watched folders:   1 active (${tmpDir} -> Story Writing)`);
      expect(startGovernanceMenu()[0]!.body).toContain("Watched folders:");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("renders an inline Governance receipt on /task inspect for real Enterprise tasks", () => {
    const { enterprise, writerFn } = seedPublishingHouse();
    const job = replaceJob({
      ...enqueueJob("Write a story about a taniwha", "Story Writing drafter"),
      enterpriseId: enterprise.id,
      businessFunctionId: writerFn.id,
      workType: "general",
      selectedWorker: "Story Writing drafter",
      status: "completed",
      output: "Evidence status: UNVERIFIED MODEL SYNTHESIS\n\nOnce upon a time...",
    });

    expect(formatTaskGovernanceReceipt(job)).toBe(
      "Local model · No external tools · General work · Human sign-off required"
    );
    expect(formatCurrentJobSection(job, [job])).toContain(
      "Governance: Local model · No external tools · General work · Human sign-off required"
    );
  });
});

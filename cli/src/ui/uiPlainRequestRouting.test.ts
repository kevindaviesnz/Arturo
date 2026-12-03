import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { clearBusinessFunctionDefinitions, createAndSaveBusinessFunctionDefinition } from "../business/businessFunctionDefinitionStore";
import { clearBusinessFunctions } from "../business/businessFunctionRuntimeStore";
import { clearWorkers, addWorker, createHumanWorker, registerAiWorker } from "../control/workers";
import { clearWorkflows, createPlannedWorkflow } from "../control/workflows";
import { clearEnterprises, createAndSaveEnterprise } from "../enterprise/enterpriseStore";
import { assignWorkerOwnership, clearIdentityRecords } from "../identity/organisationIdentity";
import { setSignOffRight, clearSignIn } from "../identity/companySignIn";
import { clearApprovalChains } from "../runtime/approvalChainStore";
import { clearJobs, listJobs } from "../runtime/jobQueue";
import { clearStaffingAssignments, saveStaffingAssignment } from "../staffing/staffingStore";
import { clearPracticeSettings } from "../work/practiceSetting";
import { clearWork } from "../work/workStore";
import { clearCommandMenu, handleUiCommand } from "./uiCommandHandlers";
import { routeUiLine } from "./uiLineRouter";
import { looksLikePlainWorkRequest, matchSavedPlannedWorkflow } from "./uiPlainRequestRouting";
import { resetTaskWorkType } from "./uiTaskWorkType";

const reset = () => {
  clearCommandMenu();
  resetTaskWorkType();
  clearWorkflows();
  clearApprovalChains();
  clearJobs();
  clearStaffingAssignments();
  clearWorkers();
  clearBusinessFunctions();
  clearBusinessFunctionDefinitions();
  clearPracticeSettings();
  clearWork();
  clearSignIn();
  clearIdentityRecords();
  clearEnterprises();
};

async function seedStoryBusiness(withFirstGoAhead = true) {
  const enterprise = createAndSaveEnterprise({
    name: "Kid's stories",
    mission: "Writes children's stories.",
  });
  const fn = createAndSaveBusinessFunctionDefinition({
    id: `${enterprise.id}:story-writing`,
    enterpriseId: enterprise.id,
    label: "Story Writing",
    objective: "Write engaging short stories for young children.",
  });
  addWorker(createHumanWorker("Kevin Davies", "guardian"));
  assignWorkerOwnership({ workerName: "Kevin Davies", enterpriseId: enterprise.id });
  setSignOffRight({ enterpriseId: enterprise.id, person: "Kevin Davies", canSignOff: true, actor: undefined });

  registerAiWorker("Story Writing drafter", "creator");
  assignWorkerOwnership({ workerName: "Story Writing drafter", enterpriseId: enterprise.id });
  saveStaffingAssignment({
    businessFunctionId: fn.id,
    workerName: "Story Writing drafter",
    role: "ai",
    rationale: "Staffed.",
  });

  if (withFirstGoAhead) {
    await handleUiCommand("/task", ["create", "Seed task", "--type", "general"]);
    const seedId = listJobs()[0]!.id;
    await handleUiCommand("/approve", [seedId, "--as", "Kevin Davies"]);
  }

  return { enterprise, fn };
}

describe("plain-English auto-routing", () => {
  beforeEach(reset);
  afterEach(reset);

  it("distinguishes work requests from stray replies, control words, and questions", () => {
    expect(looksLikePlainWorkRequest("Write a story about a taniwha")).toBe(true);
    expect(looksLikePlainWorkRequest("Draft a short bedtime tale")).toBe(true);
    expect(looksLikePlainWorkRequest("")).toBe(false);
    expect(looksLikePlainWorkRequest("yes")).toBe(false);
    expect(looksLikePlainWorkRequest("no")).toBe(false);
    expect(looksLikePlainWorkRequest("1")).toBe(false);
    expect(looksLikePlainWorkRequest("help")).toBe(false);
    expect(looksLikePlainWorkRequest("what is going on")).toBe(false);
    expect(looksLikePlainWorkRequest("how do I approve a task?")).toBe(false);
  });

  it("auto-routes plain English to the matching Business Function when no saved Workflow matches", async () => {
    await seedStoryBusiness(true);
    const before = listJobs().length;

    const routed = await routeUiLine("Write a story about a taniwha");
    expect(routed.route).toBe("plain-request");
    expect(listJobs()).toHaveLength(before + 1);
    const created = listJobs().at(-1)!;
    expect(created.task).toContain("taniwha");
    expect(created.selectedWorker).toBe("Story Writing drafter");
  });

  it("auto-routes plain English to a matching saved planned Workflow when one exists", async () => {
    const { enterprise } = await seedStoryBusiness(true);
    const before = listJobs().length;
    registerAiWorker("Nature Fact Checker", "creator");
    assignWorkerOwnership({ workerName: "Nature Fact Checker", enterpriseId: enterprise.id });
    createPlannedWorkflow("story-production", {
      objective: "Write and fact-check a children's story.",
      steps: [
        {
          archetype: "creator",
          instruction: "Assigned Worker: Story Writing drafter\nWrite a short story matching the run topic.",
        },
        {
          archetype: "creator",
          instruction: "Assigned Worker: Nature Fact Checker\nFix any factual wildlife errors in the previous story.",
        },
      ],
    });

    expect(matchSavedPlannedWorkflow("Write a story about a taniwha")?.name).toBe("story-production");

    const routed = await routeUiLine("Write a story about a taniwha");
    expect(routed.route).toBe("plain-request");
    expect(routed.entries[0]!.label).toBe("Auto-routed");
    expect(routed.entries[0]!.body).toContain("story-production");
    expect(routed.entries[0]!.body).toContain("Story Writing drafter -> Nature Fact Checker");
    expect(listJobs()).toHaveLength(before + 1);
    expect(listJobs().at(-1)!.task).toContain("taniwha");
  });

  it("does not bypass locked-work protection for plain-English requests", async () => {
    await seedStoryBusiness(true);
    const before = listJobs().length;

    const routed = await routeUiLine("Write a will for my estate");
    expect(routed.route).toBe("plain-request");
    // In non-interactive vitest, /task refuses locked work rather than queuing AI work.
    expect(listJobs()).toHaveLength(before);
  });

  it("leaves questions unhandled even when a business is staffed", async () => {
    await seedStoryBusiness(true);
    const before = listJobs().length;

    const stray = await routeUiLine("what is going on");
    expect(stray.route).toBe("unhandled");
    expect(listJobs()).toHaveLength(before);
  });
});

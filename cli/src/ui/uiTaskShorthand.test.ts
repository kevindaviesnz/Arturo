import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { clearBusinessFunctionDefinitions, createAndSaveBusinessFunctionDefinition } from "../business/businessFunctionDefinitionStore";
import { clearWorkers, createHumanWorker, addWorker, registerAiWorker } from "../control/workers";
import { clearEnterprises, createAndSaveEnterprise } from "../enterprise/enterpriseStore";
import { clearSignIn, designateOwner, setSignOffRight } from "../identity/companySignIn";
import { assignWorkerOwnership, clearIdentityRecords } from "../identity/organisationIdentity";
import { clearApprovalChains } from "../runtime/approvalChainStore";
import { processNextQueuedJob } from "../runtime/workerRuntime";
import { clearJobs, listJobs } from "../runtime/jobQueue";
import {
  computeNextEventScheduleRun,
  formatEventScheduleRecurrence,
  parseEventScheduleRecurrence,
} from "../scheduling/eventSchedule";
import { clearEventSchedules, listEventSchedules } from "../scheduling/eventScheduleStore";
import { clearStaffingAssignments, saveStaffingAssignment } from "../staffing/staffingStore";
import { clearCommandMenu, handleUiCommand } from "./uiCommandHandlers";

function reset(): void {
  clearCommandMenu();
  clearEventSchedules();
  clearApprovalChains();
  clearJobs();
  clearStaffingAssignments();
  clearBusinessFunctionDefinitions();
  clearSignIn();
  clearIdentityRecords();
  clearWorkers();
  clearEnterprises();
}

function seedStoryHouse(): { enterpriseId: string; functionId: string } {
  const enterprise = createAndSaveEnterprise({
    name: "Story House",
    mission: "Write imaginative short stories for children.",
  });
  const fn = createAndSaveBusinessFunctionDefinition({
    id: `${enterprise.id}:content-creation`,
    enterpriseId: enterprise.id,
    label: "Content Creation",
    objective: "Write and revise short stories for children.",
  });
  addWorker(createHumanWorker("Kevin Davies", "guardian"));
  assignWorkerOwnership({ workerName: "Kevin Davies", enterpriseId: enterprise.id });
  designateOwner({ enterpriseId: enterprise.id, owner: "Kevin Davies" });
  setSignOffRight({ enterpriseId: enterprise.id, person: "Kevin Davies", canSignOff: true, actor: undefined });

  registerAiWorker("Content Creation drafter", "creator");
  assignWorkerOwnership({ workerName: "Content Creation drafter", enterpriseId: enterprise.id });
  saveStaffingAssignment({
    businessFunctionId: fn.id,
    workerName: "Content Creation drafter",
    role: "ai",
    rationale: "Drafts children's stories.",
  });
  return { enterpriseId: enterprise.id, functionId: fn.id };
}

describe("hourly schedules and /task shorthand", () => {
  beforeEach(reset);
  afterEach(reset);

  it("parses, formats, and advances hourly schedules strictly after the current instant", () => {
    expect(parseEventScheduleRecurrence("hourly")).toEqual({ frequency: "hourly" });
    expect(formatEventScheduleRecurrence({ frequency: "hourly" })).toBe("hourly");

    const base = Date.UTC(2026, 11, 3, 9, 15, 0);
    const next = computeNextEventScheduleRun({
      frequency: "hourly",
      hour: 0,
      minute: 0,
      timezone: "Pacific/Auckland",
      after: base,
    });
    expect(next).toBe(Date.UTC(2026, 11, 3, 10, 0, 0));

    const exactTop = Date.UTC(2026, 11, 3, 10, 0, 0);
    const following = computeNextEventScheduleRun({
      frequency: "hourly",
      hour: 0,
      minute: 0,
      timezone: "Pacific/Auckland",
      after: exactTop,
    });
    expect(following).toBe(Date.UTC(2026, 11, 3, 11, 0, 0));
  });

  it("creates a Task directly from /task \"<sentence>\" with automatic Function routing, while /task <id> still inspects", async () => {
    seedStoryHouse();

    const created = await handleUiCommand("/task", ["Write a short story for children"]);
    expect(created[0]?.label).toBe("Task created");
    expect(created[0]?.body).not.toContain("No capability match");
    expect(listJobs()).toHaveLength(1);
    const task = listJobs()[0]!;
    expect(task.task).toContain("Write a short story for children");
    expect(task.selectedWorker ?? task.worker).toBe("Content Creation drafter");

    // Existing Task IDs still inspect rather than creating a second Task.
    const inspected = await handleUiCommand("/task", [task.id]);
    expect(inspected[0]?.body).toContain(task.id);
    expect(listJobs()).toHaveLength(1);
  });

  it("creates an hourly schedule directly from /task \"<sentence>\" --every hourly once a first go-ahead exists", async () => {
    seedStoryHouse();

    // Create & approve the one-time first Task go-ahead required before scheduling.
    await handleUiCommand("/task", ["Write a first test story"]);
    const firstTask = listJobs()[0]!;
    await processNextQueuedJob(() => undefined);
    await handleUiCommand("/approve", [firstTask.id, "--as", "Kevin Davies"]);

    const scheduled = await handleUiCommand("/task", [
      "Write a short story for children",
      "--every",
      "hourly",
    ]);
    expect(scheduled[0]?.label).toBe("Task schedule added");
    expect(scheduled[0]?.body).toContain("hourly");
    expect(listEventSchedules()).toHaveLength(1);
    expect(listEventSchedules()[0]?.frequency).toBe("hourly");
  });

  it("suggests /task inspect on a single-word typo followed by a task ID instead of creating a new task", async () => {
    seedStoryHouse();

    const typo = await handleUiCommand("/task", ["invest", "task-1"]);
    expect(typo[0]?.label).toBe("Unknown /task action");
    expect(typo[0]?.body).toContain("Did you mean /task inspect task-1?");
    expect(listJobs()).toHaveLength(0);
  });
});

import { afterEach, beforeEach, describe, expect, it, onTestFinished } from "vitest";

import { clearBusinessFunctionDefinitions, createAndSaveBusinessFunctionDefinition } from "../business/businessFunctionDefinitionStore";
import { addWorker, clearWorkers, createHumanWorker } from "../control/workers";
import { clearEnterprises, createAndSaveEnterprise } from "../enterprise/enterpriseStore";
import { clearJobs, enqueueJob, replaceJob } from "../runtime/jobQueue";
import { clearResultSetAsides, readResultSetAsideStanding } from "../runtime/resultSetAside";
import { clearResultSignOffs, readResultSignOffStanding } from "../runtime/resultSignOff";
import { clearStaffingAssignments, saveStaffingAssignment } from "../staffing/staffingStore";
import {
  activeCommandMenuModule,
  clearCommandMenu,
  handleCommandMenuReply,
  handleUiCommand,
  isCommandMenuActive,
} from "./uiCommandHandlers";

function resetAll(): void {
  clearCommandMenu();
  clearResultSignOffs();
  clearResultSetAsides();
  clearJobs();
  clearStaffingAssignments();
  clearBusinessFunctionDefinitions();
  clearWorkers();
  clearEnterprises();
}

function asInteractiveTerminal(): void {
  const previous = process.stdin.isTTY;
  Object.defineProperty(process.stdin, "isTTY", { value: true, configurable: true });
  onTestFinished(() => {
    Object.defineProperty(process.stdin, "isTTY", { value: previous, configurable: true });
  });
}

describe("guided menus for task signoff, setaside, reply, and invite", () => {
  beforeEach(resetAll);
  afterEach(resetAll);

  it("guides bare /task signoff through picking a finished task and signer", async () => {
    asInteractiveTerminal();
    const enterprise = createAndSaveEnterprise({ name: "Kid's stories", mission: "Stories." });
    const fn = createAndSaveBusinessFunctionDefinition({
      id: `${enterprise.id}:story-writing`,
      enterpriseId: enterprise.id,
      label: "Story Writing",
      objective: "Write stories.",
    });
    addWorker({
      name: "Story Writer",
      kind: "ai",
      capabilities: ["llm", "writing"],
      run: function* (input: unknown) {
        return input;
      },
    });
    addWorker(createHumanWorker("Kevin Davies", "guardian", undefined, "available", "owner"));
    saveStaffingAssignment({
      businessFunctionId: fn.id,
      workerName: "Story Writer",
      role: "ai",
      rationale: "Drafts stories.",
    });

    const job = replaceJob({
      ...enqueueJob("Write Ken the Kiwi", "Story Writer"),
      enterpriseId: enterprise.id,
      businessFunctionId: fn.id,
      status: "completed",
      output: "Once upon a time, Ken the kiwi lived in a glen.",
    });

    const pickTask = await handleUiCommand("/task", ["signoff"]);
    expect(isCommandMenuActive()).toBe(true);
    expect(activeCommandMenuModule()).toBe("task signoff");
    expect(pickTask[0].label).toBe("Which finished task are you signing off?");
    expect(pickTask[0].body).toContain(job.id);

    const pickSigner = await handleCommandMenuReply("1");
    expect(activeCommandMenuModule()).toBe("task signoff");
    expect(pickSigner?.[0].label).toBe(`Who is signing off ${job.id}?`);
    expect(pickSigner?.[0].body).toContain("Kevin Davies");

    const done = await handleCommandMenuReply("1");
    expect(isCommandMenuActive()).toBe(false);
    expect(done?.[0].label).toBe("Result signed off");
    expect(readResultSignOffStanding(job).state).toBe("signed");
  });

  it("guides bare /task setaside through task, reason, and signer", async () => {
    asInteractiveTerminal();
    const enterprise = createAndSaveEnterprise({ name: "Kid's stories", mission: "Stories." });
    const fn = createAndSaveBusinessFunctionDefinition({
      id: `${enterprise.id}:story-writing`,
      enterpriseId: enterprise.id,
      label: "Story Writing",
      objective: "Write stories.",
    });
    addWorker({
      name: "Story Writer",
      kind: "ai",
      capabilities: ["llm", "writing"],
      run: function* (input: unknown) {
        return input;
      },
    });
    addWorker(createHumanWorker("Kevin Davies", "guardian", undefined, "available", "owner"));

    const job = replaceJob({
      ...enqueueJob("Draft story", "Story Writer"),
      enterpriseId: enterprise.id,
      businessFunctionId: fn.id,
      status: "completed",
      output: "Draft text.",
    });

    const pickTask = await handleUiCommand("/task", ["setaside"]);
    expect(activeCommandMenuModule()).toBe("task setaside");
    expect(pickTask[0].body).toContain(job.id);

    const askReason = await handleCommandMenuReply("1");
    expect(askReason?.[0].label).toContain("Why are you setting");

    const askSigner = await handleCommandMenuReply("Needs a better ending");
    expect(askSigner?.[0].label).toContain(`Who is setting ${job.id} aside?`);

    const done = await handleCommandMenuReply("1");
    expect(isCommandMenuActive()).toBe(false);
    expect(done?.[0].label).toBe("Result set aside");
    expect(readResultSetAsideStanding(job).state).toBe("set_aside");
  });

  it("opens the invite module for bare /invite", async () => {
    asInteractiveTerminal();
    createAndSaveEnterprise({ name: "Kid's stories", mission: "Stories." });
    addWorker(createHumanWorker("Sammy Editor", "guardian", undefined, "available", "task"));

    const pick = await handleUiCommand("/invite", []);
    expect(isCommandMenuActive()).toBe(true);
    expect(activeCommandMenuModule()).toBe("invite");
    expect(pick[0].label).toBe("Who would you like to invite to sign in?");
    expect(pick[0].body).toContain("Sammy Editor");
  });
});

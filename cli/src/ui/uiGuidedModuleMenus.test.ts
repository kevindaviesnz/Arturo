import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, onTestFinished } from "vitest";

import { clearBusinessFunctionDefinitions, createAndSaveBusinessFunctionDefinition } from "../business/businessFunctionDefinitionStore";
import { addWorker, clearWorkers, createHumanWorker } from "../control/workers";
import { clearEnterprises, createAndSaveEnterprise } from "../enterprise/enterpriseStore";
import { addWatchedFolder, clearWatchedFolders, listWatchedFolders } from "../intake/watchedFolderRuntime";
import { ensureTestSigner } from "../testing/cliTestSetup";
import { clearJobs, enqueueJob, replaceJob } from "../runtime/jobQueue";
import { clearResultSetAsides, readResultSetAsideStanding } from "../runtime/resultSetAside";
import { clearResultSignOffs, readResultSignOffStanding } from "../runtime/resultSignOff";
import { clearStaffingAssignments, saveStaffingAssignment } from "../staffing/staffingStore";
import {
  activeCommandMenuModule,
  activeCommandMenuProgress,
  clearCommandMenu,
  handleCommandMenuReply,
  handleUiCommand,
  isCommandMenuActive,
} from "./uiCommandHandlers";

function resetAll(): void {
  clearCommandMenu();
  clearWatchedFolders();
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
    expect(pickTask[0].label).toBe("Which finished task do you want to sign off?");
    expect(pickTask[0].body).toContain("Write Ken the Kiwi");

    const pickSigner = await handleCommandMenuReply("1");
    expect(activeCommandMenuModule()).toBe("task signoff");
    expect(pickSigner?.[0].label).toBe('Review "Write Ken the Kiwi"');
    expect(pickSigner?.[0].body).toContain("Once upon a time, Ken the kiwi lived in a glen.");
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
    expect(activeCommandMenuProgress()).toEqual({ current: 1, total: 1 });
    expect(pick[0].label).toBe("Who would you like to invite to sign in?");
    expect(pick[0].body).toContain("Sammy Editor");
  });

  it("guides bare /artefact watch management and removes a watched folder by number", async () => {
    asInteractiveTerminal();
    const tmpDir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "arturo-watch-guided-")));
    onTestFinished(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

    const enterprise = createAndSaveEnterprise({ name: "Kid's stories", mission: "Stories." });
    const fn = createAndSaveBusinessFunctionDefinition({
      id: `${enterprise.id}:story-writing`,
      enterpriseId: enterprise.id,
      label: "Story Writing",
      objective: "Write stories.",
    });
    addWatchedFolder({
      folder: tmpDir,
      enterpriseId: enterprise.id,
      enterpriseName: enterprise.name,
      functionLabel: fn.label,
      instruction: "Polish submission",
      setUpBy: "Kevin Davies",
    });
    expect(listWatchedFolders()).toHaveLength(1);

    const menu = await handleUiCommand("/artefact", ["watch"]);
    expect(activeCommandMenuModule()).toBe("watch");
    expect(menu[0].body).toContain("3. Stop watching a folder");

    const pickWatch = await handleCommandMenuReply("3");
    expect(activeCommandMenuModule()).toBe("watch");
    expect(activeCommandMenuProgress()).toEqual({ current: 1, total: 1 });
    expect(pickWatch?.[0].body).toContain("watch-1");

    const done = await handleCommandMenuReply("1");
    expect(isCommandMenuActive()).toBe(false);
    expect(done?.[0].body).toContain("Stopped watching");
    expect(listWatchedFolders()).toHaveLength(0);
  });

  it("guides bare /sign-off-rule through picking a Function and signer with step progress", async () => {
    asInteractiveTerminal();
    const enterprise = createAndSaveEnterprise({ name: "Kid's stories", mission: "Stories." });
    createAndSaveBusinessFunctionDefinition({
      id: `${enterprise.id}:story-writing`,
      enterpriseId: enterprise.id,
      label: "Story Writing",
      objective: "Write stories.",
    });
    addWorker(createHumanWorker("Kevin Davies", "guardian", undefined, "available", "owner"));

    const menu = await handleUiCommand("/sign-off-rule", []);
    expect(activeCommandMenuModule()).toBe("sign-off rule");
    expect(menu[0].body).toContain("2. Require a person to sign off a Function");

    const pickFn = await handleCommandMenuReply("2");
    expect(activeCommandMenuProgress()).toEqual({ current: 1, total: 2 });
    expect(pickFn?.[0].body).toContain("Story Writing");

    const pickAs = await handleCommandMenuReply("1");
    expect(activeCommandMenuProgress()).toEqual({ current: 2, total: 2 });
    expect(pickAs?.[0].body).toContain("Kevin Davies");

    const done = await handleCommandMenuReply("1");
    expect(isCommandMenuActive()).toBe(false);
    expect(done?.[0].label).toBe("Who signs off");
  });

  it("guides multi-step editorial routes inside /function edit with step progress", async () => {
    asInteractiveTerminal();
    const enterprise = createAndSaveEnterprise({ name: "Kid's stories", mission: "Stories." });
    const f1 = createAndSaveBusinessFunctionDefinition({
      id: `${enterprise.id}:story-writing`,
      enterpriseId: enterprise.id,
      label: "Story Writing",
      objective: "Write stories.",
    });
    const f2 = createAndSaveBusinessFunctionDefinition({
      id: `${enterprise.id}:fact-checker`,
      enterpriseId: enterprise.id,
      label: "Fact Checker",
      objective: "Check nature facts.",
    });
    addWorker({
      name: "Story Writer",
      kind: "ai",
      capabilities: ["llm", "writing"],
      run: function* (input: unknown) {
        return input;
      },
    });
    addWorker({
      name: "Nature Fact Checker",
      kind: "ai",
      capabilities: ["llm", "writing"],
      run: function* (input: unknown) {
        return input;
      },
    });
    const signer = ensureTestSigner({ enterpriseId: enterprise.id });
    saveStaffingAssignment({ businessFunctionId: f1.id, workerName: "Story Writer", role: "ai", rationale: "Drafts." });
    saveStaffingAssignment({ businessFunctionId: f2.id, workerName: "Nature Fact Checker", role: "ai", rationale: "Checks." });

    const editMenu = await handleUiCommand("/function", ["update", "Story Writing"]);
    expect(editMenu[0].body).toContain("5. Multi-step editorial route");

    const step1Fn = await handleCommandMenuReply("5");
    expect(activeCommandMenuProgress()).toEqual({ current: 1, total: 5 });
    expect(step1Fn?.[0].body).toContain("Fact Checker");

    const step1Task = await handleCommandMenuReply("1");
    expect(activeCommandMenuProgress()).toEqual({ current: 2, total: 5 });
    expect(step1Task?.[0].label).toContain("Fact Checker");

    const stopFirst = await handleCommandMenuReply("Fix wildlife errors.");
    expect(activeCommandMenuProgress()).toEqual({ current: 4, total: 5 });
    expect(stopFirst?.[0].body).toContain("stop for a person to sign off first");

    const askAs = await handleCommandMenuReply("2");
    expect(activeCommandMenuProgress()).toEqual({ current: 5, total: 5 });
    expect(askAs?.[0].body).toContain(signer.name);

    const done = await handleCommandMenuReply("1");
    expect(isCommandMenuActive()).toBe(false);
    expect(done?.[0].body).toContain("Fact Checker");
  });
});

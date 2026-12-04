import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../repl/nextCommands", () => ({
  createNextGuidanceResultForEnterprise: vi.fn(async () => ({
    guidance: "Suggestions.",
    recommendations: [
      { name: "Drafting", objective: "Draft agreements.", reason: "Core work for this business." },
      { name: "Accounts", objective: "Keep the books.", reason: "Every practice needs this." },
    ],
  })),
}));

import { clearBusinessFunctionDefinitions, listBusinessFunctionDefinitions } from "../business/businessFunctionDefinitionStore";
import { getFunctionMark } from "../business/functionMark";
import { clearWorkers, listWorkers } from "../control/workers";
import { clearEnterprises, createAndSaveEnterprise, listEnterprises } from "../enterprise/enterpriseStore";
import { clearCommandMenu, handleCommandMenuReply, handleUiCommand, isCommandMenuActive } from "../ui/uiCommandHandlers";
import { AI_WARNING, clearSetupFlow, replyToSetup, runSetupScript, setDefaultOwnerNameForTests, startSetupFlow, wrapSetupText } from "./setupFlow";
import { clearSignIn } from "../identity/companySignIn";
import { clearOwnerRecovery, ownerRecoveryRecordDirectory } from "../identity/ownerRecoveryCode";
import fs from "node:fs";
import { firstMissingSetupStep } from "./setupProgress";

const realIsTTY = process.stdin.isTTY;

/** Bodies are wrapped at 40 columns, so assertions match on flattened text. */
function flat(entries: readonly { body: string }[]): string {
  return entries.map((entry) => entry.body).join(" ").replace(/\s+/g, " ");
}

const OWNER_PASSWORD = "a long enough password";

async function finishOwner(name = "Amy Wise") {
  const emailAsk = await replyToSetup(name);
  expect(emailAsk[0].body).toContain("email");
  const passwordAsk = await replyToSetup("amy@example.com");
  expect(passwordAsk[0].body).toContain("Enter a password");
  const again = await replyToSetup(OWNER_PASSWORD);
  expect(again[0].body).toContain("again");
  const after = await replyToSetup(OWNER_PASSWORD);
  expect(after.some((entry) => entry.body.includes("Write this recovery code down"))).toBe(true);
  return after;
}

const reset = () => {
  setDefaultOwnerNameForTests("Kevin Davies");
  clearCommandMenu();
  clearSetupFlow();
  clearSignIn();
  clearOwnerRecovery();
  fs.rmSync(ownerRecoveryRecordDirectory(), { recursive: true, force: true });
  clearWorkers();
  clearBusinessFunctionDefinitions();
  clearEnterprises();
};

describe("the /setup route, steps 1-2", () => {
  beforeEach(() => {
    reset();
    process.stdin.isTTY = true;
  });
  afterEach(() => {
    process.stdin.isTTY = realIsTTY;
    reset();
  });

  it("starts at step 1 without a redundant heading or Back option, and uses Esc to leave setup", async () => {
    const entries = await startSetupFlow();
    expect(entries[0].label).toBe("Step 1 of 4");
    expect(entries[0].body).toContain("What is the business called?");
    expect(entries[0].body).not.toContain("Name the business.");
    expect(entries[0].body).not.toContain("b  Back");
    expect(entries[0].body).toContain("Esc to leave setup");
    expect(listEnterprises()).toHaveLength(0);
  });

  it("refuses a duplicate name before anything is saved, and says why", async () => {
    // Start first so /setup does not resume the existing business at step 2.
    await startSetupFlow();
    createAndSaveEnterprise({ name: "Harbour Legal", mission: "Advise local businesses." });
    const refused = await replyToSetup("Harbour Legal");
    expect(flat(refused)).toContain("A business called Harbour Legal is already set up.");
    expect(listEnterprises()).toHaveLength(1);
  });

  it("saves the name and mission, then asks who the owner is, and creates no Functions or Workers", async () => {
    await startSetupFlow();
    const missionAsk = await replyToSetup("Harbour Legal");
    expect(missionAsk[0].label).toBe("Step 1 of 4");
    expect(flat(missionAsk)).toContain("what does Harbour Legal exist to do?");
    expect(listEnterprises()).toHaveLength(0);
    const whoAsk = await replyToSetup("Advise local businesses.");
    expect(flat(whoAsk)).toContain("Who owns this business? Press Enter for Kevin Davies");
    expect(flat(whoAsk)).not.toContain("Arturo will not guess");
    expect(listEnterprises()).toHaveLength(1);
    expect(listEnterprises()[0]).toMatchObject({ name: "Harbour Legal", mission: "Advise local businesses." });
    expect(listBusinessFunctionDefinitions()).toHaveLength(0);
    expect(listWorkers().filter((worker) => worker.kind === "human")).toHaveLength(0);
  });

  it("lets the owner press Enter or type 'me' to use the detected default name and skip email with Enter", async () => {
    await startSetupFlow();
    await replyToSetup("Story House");
    await replyToSetup("Write children's stories.");
    const emailAsk = await replyToSetup("");
    expect(flat(emailAsk)).toContain("What is Kevin Davies' email?");
    const passAsk = await replyToSetup("");
    expect(flat(passAsk)).toContain("Enter a password (at least 8 characters");
    await replyToSetup("12345678");
    const after = await replyToSetup("12345678");
    expect(after.some((entry) => entry.label === "Step 2 of 4")).toBe(true);
  });

  it("resumes at the mission when a stored business has an empty one, and does not ask the name again", async () => {
    createAndSaveEnterprise({ name: "Harbour Legal", mission: "" });
    const entries = await startSetupFlow();
    expect(entries[0].label).toBe("Step 1 of 4");
    expect(flat(entries)).toContain("what does Harbour Legal exist to do?");
    expect(entries[0].body).not.toContain("What is the business called?");
    await replyToSetup("Advise local businesses.");
    expect(listEnterprises()[0].mission).toBe("Advise local businesses.");
  });

  it("shows the model step with Continue, Switch model, and navigation hint before any model call", async () => {
    await startSetupFlow();
    await replyToSetup("Harbour Legal");
    await replyToSetup("Advise local businesses.");
    const warning = await finishOwner("Amy Wise");
    const step2 = warning.find((entry) => entry.label === "Step 2 of 4");
    expect(step2).toBeDefined();
    expect(step2!.body).toContain("1  Continue");
    expect(step2!.body).toContain("2  Switch model");
    expect(flat([step2!])).toContain("Esc to leave setup");
  });

  it("explains Business Function on the first suggestion only, shows 3-choice Permissions, and creates no Worker", async () => {
    await startSetupFlow();
    await replyToSetup("Harbour Legal");
    await replyToSetup("Advise local businesses.");
    await finishOwner("Amy Wise");
    const suggestion = await replyToSetup("1"); // continue
    expect(flat(suggestion)).toContain("Add your first Business Function.");
    expect(flat(suggestion)).toContain("ongoing area of work");
    expect(suggestion[0].body).toContain("Drafting");
    expect(suggestion[0].body).toContain("1  Keep it");
    expect(suggestion[0].body).toContain("2  Leave it out");
    const markAsk = await replyToSetup("1");
    expect(flat(markAsk)).toContain("Permissions for Drafting.");
    expect(markAsk[0].body).toContain("1  AI allowed");
    expect(markAsk[0].body).not.toContain("No mark (AI allowed)");
    const nextSuggestion = await replyToSetup("3"); // locked
    const functions = listBusinessFunctionDefinitions();
    expect(functions.some((row) => row.label === "Drafting")).toBe(true);
    const drafting = functions.find((row) => row.label === "Drafting")!;
    expect(getFunctionMark(drafting.id).mark).toBe("locked");
    expect(listWorkers().some((worker) => worker.kind === "ai")).toBe(false);
    expect(nextSuggestion[0].body).toContain("Accounts");
    expect(flat(nextSuggestion)).not.toContain("Add your first Business Function.");
  });

  it("will not finish step 2 with no Function, and resumes at step 3 once one exists and staff are not in place", async () => {
    await startSetupFlow();
    await replyToSetup("Harbour Legal");
    await replyToSetup("Advise local businesses.");
    await finishOwner("Amy Wise");
    await replyToSetup("1");
    await replyToSetup("2"); // leave Drafting out
    const afterSkip = await replyToSetup("2"); // leave Accounts out
    expect(afterSkip[0].body).toContain("at least one Function");
    expect(listBusinessFunctionDefinitions()).toHaveLength(0);
    expect(firstMissingSetupStep(listEnterprises()[0].id)).toBe(2);
    await replyToSetup("Client letters");
    await replyToSetup("Write letters to clients.");
    const staff = await replyToSetup("1"); // no mark
    expect(listBusinessFunctionDefinitions()).toHaveLength(1);
    expect(staff[0].label).toBe("Step 3 of 4");
    expect(flat(staff)).toContain("Just me");
    expect(firstMissingSetupStep(listEnterprises()[0].id)).toBe(3);
  });

  it("the script form cannot finish setup without the staff step", () => {
    const entries = runSetupScript(["Harbour Legal", "--owner", "Amy Wise", "--about", "Sole law practice"]);
    expect(entries[0].body).toContain("Setup is not finished");
    expect(entries[0].body).toContain("step");
    expect(listEnterprises()).toHaveLength(1);
    expect(firstMissingSetupStep(listEnterprises()[0].id)).toBe(1);
  });

  it("/setup and /enterprise start the same function, and wrapping stays within 40 columns", async () => {
    const viaSetup = await handleUiCommand("/setup", []);
    expect(viaSetup[0].label).toBe("Step 1 of 4");
    expect(isCommandMenuActive()).toBe(true);
    clearCommandMenu();
    const viaEnterprise = await handleUiCommand("/enterprise", []);
    expect(viaEnterprise[0].label).toBe("Step 1 of 4");
    await handleCommandMenuReply("q");
    expect(isCommandMenuActive()).toBe(false);
    for (const line of wrapSetupText(AI_WARNING).split("\n")) {
      expect(line.length).toBeLessThanOrEqual(40);
    }
  });
});

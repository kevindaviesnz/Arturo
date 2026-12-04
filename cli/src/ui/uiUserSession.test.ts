import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { clearBusinessFunctionDefinitions, createAndSaveBusinessFunctionDefinition } from "../business/businessFunctionDefinitionStore";
import { clearWorkers, addWorker, createHumanWorker, registerAiWorker } from "../control/workers";
import { clearEnterprises, createAndSaveEnterprise } from "../enterprise/enterpriseStore";
import {
  clearSignIn,
  clearSignInGuesses,
  redeemInvite,
  turnOnSignIn,
} from "../identity/companySignIn";
import { assignWorkerOwnership, clearIdentityRecords } from "../identity/organisationIdentity";
import { clearHumanTasks, createHumanTask, getHumanTask } from "../runtime/humanTaskStore";
import { clearJobs, listJobs } from "../runtime/jobQueue";
import { clearStaffingAssignments, saveStaffingAssignment } from "../staffing/staffingStore";
import { routeUiLine } from "./uiLineRouter";
import { clearOwnerSignIn, isOwnerSignInSecret } from "./uiOwnerSignIn";
import { resolvePromptBadge } from "./uiPromptState";
import {
  activateTerminalSessionToken,
  clearTerminalUserSession,
  getActiveTerminalUserName,
  isLimitedWorkerSession,
} from "./uiUserSession";

const realIsTTY = process.stdin.isTTY;

function reset(): void {
  clearTerminalUserSession();
  clearOwnerSignIn();
  clearHumanTasks();
  clearJobs();
  clearStaffingAssignments();
  clearWorkers();
  clearBusinessFunctionDefinitions();
  clearSignIn();
  clearSignInGuesses();
  clearIdentityRecords();
  clearEnterprises();
}

function seedMultiUserBusiness() {
  const enterprise = createAndSaveEnterprise({
    name: "Kid's stories",
    mission: "Writes children's stories.",
  });
  const fn = createAndSaveBusinessFunctionDefinition({
    id: `${enterprise.id}:story-writing`,
    enterpriseId: enterprise.id,
    label: "Story Writing",
    objective: "Write children's stories.",
  });

  addWorker(createHumanWorker("Kevin Davies", "guardian"));
  assignWorkerOwnership({ workerName: "Kevin Davies", enterpriseId: enterprise.id });

  registerAiWorker("Story Writing drafter", "creator");
  assignWorkerOwnership({ workerName: "Story Writing drafter", enterpriseId: enterprise.id });
  saveStaffingAssignment({
    businessFunctionId: fn.id,
    workerName: "Story Writing drafter",
    role: "ai",
    rationale: "Staffed.",
  });

  const turned = turnOnSignIn({ enterpriseId: enterprise.id, owner: "Kevin Davies" });
  if ("refused" in turned) throw new Error(turned.refused);
  const ownerJoined = redeemInvite({ code: turned.code, password: "owner-password-99" });
  if ("refused" in ownerJoined) throw new Error(ownerJoined.refused);

  // Add Sam Editor as a limited human worker (no sign-off / go-ahead rights).
  addWorker(createHumanWorker("Sam Editor", "creator"));
  assignWorkerOwnership({ workerName: "Sam Editor", enterpriseId: enterprise.id });

  const samTask = createHumanTask({
    title: "Final edit: Taniwha story",
    instructions: "Polish the story for publication.",
    owner: "Sam Editor",
  });
  const kevinTask = createHumanTask({
    title: "Review annual budget",
    instructions: "Owner-only review.",
    owner: "Kevin Davies",
  });

  return { enterprise, ownerToken: ownerJoined.token, samTask, kevinTask };
}

describe("multi-user terminal login, invites, and role-scoped worker sessions", () => {
  beforeEach(() => {
    reset();
    process.stdin.isTTY = true;
  });

  afterEach(() => {
    process.stdin.isTTY = realIsTTY;
    reset();
  });

  it("lets the owner issue an invite code, lets a Human Worker redeem it, and scopes their view and commands", async () => {
    const { ownerToken, samTask, kevinTask } = seedMultiUserBusiness();

    // 1. Owner signs in and issues a one-time invite code for Sam Editor.
    activateTerminalSessionToken(ownerToken);
    expect(isLimitedWorkerSession()).toBe(false);

    const invited = await routeUiLine('/invite "Sam Editor"');
    expect(invited.entries[0]!.label).toBe("Invite code created");
    const codeMatch = invited.entries[0]!.body.match(/[A-Z0-9]{5}-[A-Z0-9]{5}-[A-Z0-9]{5}-[A-Z0-9]{5}/);
    expect(codeMatch).not.toBeNull();
    const inviteCode = codeMatch![0]!;

    // Owner signs out cleanly.
    const signedOutOwner = await routeUiLine("/sign-out");
    expect(signedOutOwner.entries[0]!.label).toBe("Signed out");
    expect(getActiveTerminalUserName()).toBeUndefined();

    // 2. Sam Editor redeems the invite code via hidden prompts.
    const startRedeem = await routeUiLine("/sign-in --code");
    expect(startRedeem.entries[0]!.label).toBe("Sign in with invite code");
    expect(isOwnerSignInSecret()).toBe(true);

    const askPw = await routeUiLine(inviteCode);
    expect(askPw.entries[0]!.label).toBe("Choose a password");
    expect(isOwnerSignInSecret()).toBe(true);

    const askConfirm = await routeUiLine("sam-secret-pass-42");
    expect(askConfirm.entries[0]!.label).toBe("Confirm password");

    const signedIn = await routeUiLine("sam-secret-pass-42");
    expect(signedIn.entries[0]!.label).toBe("Password set and signed in");
    expect(getActiveTerminalUserName()).toBe("Sam Editor");
    expect(isLimitedWorkerSession()).toBe(true);
    expect(resolvePromptBadge({ signedInUser: getActiveTerminalUserName() })).toBe("Sam Editor");

    // 3. Sam Editor sees ONLY their assigned Human Task.
    const myTasks = await routeUiLine("/human-tasks");
    const myTasksText = myTasks.entries.map((e) => `${e.label}\n${e.body}`).join("\n");
    expect(myTasksText).toContain(samTask.id);
    expect(myTasksText).toContain("Final edit: Taniwha story");
    expect(myTasksText).not.toContain(kevinTask.id);
    expect(myTasksText).not.toContain("Review annual budget");

    // Inspecting own task succeeds; inspecting Kevin's task is refused.
    const ownDetail = await routeUiLine(`/human-task ${samTask.id}`);
    expect(ownDetail.entries[0]!.body).toContain("Final edit: Taniwha story");

    const otherDetail = await routeUiLine(`/human-task ${kevinTask.id}`);
    expect(otherDetail.entries[0]!.label).toBe("Access restricted");

    // 4. Restricted admin / AI / owner commands are refused fail-closed.
    for (const cmd of ["/overview", "/workers", "/staff", "/reset", "/timeline", "/model", "/tasks", '/invite "Someone"']) {
      const denied = await routeUiLine(cmd);
      expect(denied.entries[0]!.label, `${cmd} should be restricted`).toBe("Access restricted");
    }

    // Plain-English requests do NOT trigger AI routing during a limited worker session,
    // and the fallback lists only commands the worker is actually allowed to run.
    const plain = await routeUiLine("Write a story about a taniwha");
    expect(plain.route).toBe("unhandled");
    expect(plain.entries[0]!.body).toContain("/human-tasks");
    expect(plain.entries[0]!.body).not.toContain("/overview");
    expect(plain.entries[0]!.body).not.toContain("/tasks");
    expect(listJobs()).toHaveLength(0);

    // 5. Sam Editor cannot complete their task pretending to be Kevin, but CAN complete it as themselves (auto-attributed).
    const spoofed = await routeUiLine(`/complete-human-task ${samTask.id} "Done." --as "Kevin Davies"`);
    expect(spoofed.entries[0]!.label).toBe("Access restricted");

    const completed = await routeUiLine(`/complete-human-task ${samTask.id} "Edited dialogue and fixed typos."`);
    expect(completed.entries[0]!.label).toBe("Human task completed");
    expect(getHumanTask(samTask.id)?.status).toBe("completed");
    expect(getHumanTask(samTask.id)?.completedBy).toBe("Sam Editor");

    // 6. Sam signs out, then signs back in using their password.
    await routeUiLine("/sign-out");
    expect(getActiveTerminalUserName()).toBeUndefined();

    const askLoginPw = await routeUiLine('/sign-in "Sam Editor"');
    expect(askLoginPw.entries[0]!.label).toBe("Sign in");
    expect(isOwnerSignInSecret()).toBe(true);

    const loggedBackIn = await routeUiLine("sam-secret-pass-42");
    expect(loggedBackIn.entries[0]!.label).toBe("Signed in");
    expect(getActiveTerminalUserName()).toBe("Sam Editor");
    expect(isLimitedWorkerSession()).toBe(true);

    const who = await routeUiLine("/whoami");
    expect(who.entries[0]!.body).toContain("Sam Editor (worker at Kid's stories)");
  });

  it("auto-detects an invite code passed directly to /sign-in", async () => {
    const { ownerToken } = seedMultiUserBusiness();
    activateTerminalSessionToken(ownerToken);

    const invited = await routeUiLine('/invite "Sam Editor"');
    const inviteCode = invited.entries[0]!.body.match(/[A-Z0-9]{5}-[A-Z0-9]{5}-[A-Z0-9]{5}-[A-Z0-9]{5}/)![0]!;
    await routeUiLine("/sign-out");

    const started = await routeUiLine(`/sign-in ${inviteCode}`);
    expect(started.entries[0]!.label).toBe("Choose a password");
    expect(isOwnerSignInSecret()).toBe(true);

    await routeUiLine("direct-code-pass-88");
    const done = await routeUiLine("direct-code-pass-88");
    expect(done.entries[0]!.label).toBe("Password set and signed in");
    expect(getActiveTerminalUserName()).toBe("Sam Editor");
  });
});

import { afterEach, describe, expect, it } from "vitest";

import {
  addWorker,
  listWorkers,
  registerAiWorker,
} from "../control/workers";
import {
  resetClaimsFleetStores,
  seedClaimsFleetEnterprise,
  seedInspectableClaimsFleetSnapshot,
} from "../scenarios/claimsFleetSeed";
import { refuseBotSignOff } from "../bot/botDriver";
import { enqueueJob, replaceJob } from "../runtime/jobQueue";
import { runtimeDb } from "../storage/runtimeDatabase";
import { signInSandboxOwner } from "../scenarios/sandboxSession";
import { clearTerminalUserSession, getActiveTerminalUserName } from "./uiUserSession";
import { handleCommandMenuReply, handleUiCommand, startResumeAreaMenu, startTaskSignOffMenu } from "./uiCommandHandlers";
import { createUiOverviewEntries } from "./uiOverviewEntries";
import {
  createWorkerEntries,
  FLEET_SUMMARY_THRESHOLD,
  formatHumanToAiRatio,
  readWorkerEntries,
} from "./uiWorkerEntries";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

describe("Fleet-scale /workers summary and /overview triage UX", () => {
  afterEach(() => {
    clearTerminalUserSession();
    resetClaimsFleetStores();
  });

  it("keeps the flat numbered Worker list unchanged for teams at or below 20 Workers", () => {
    resetClaimsFleetStores();
    addWorker({
      name: "Dana Chen",
      displayName: "Dana Chen",
      kind: "human",
      humanMode: "approval",
      archetype: "guardian",
      capabilities: ["human-review"],
      run: function* (input: unknown) {
        return input;
      },
    });
    for (let i = 1; i <= FLEET_SUMMARY_THRESHOLD - 1; i += 1) {
      registerAiWorker(`Small Team Worker ${i}`, "analyst");
    }

    const entries = readWorkerEntries();
    expect(entries).toHaveLength(1);
    const body = entries[0]!.body;
    expect(body).toContain("1.\n  Dana Chen");
    expect(body).toContain(`${FLEET_SUMMARY_THRESHOLD}.\n  Small Team Worker ${FLEET_SUMMARY_THRESHOLD - 1}`);
    expect(body).not.toContain("Run /workers all");
  });

  it("renders a compact summary-first view (< 35 lines) for 123 Workers and supports /workers all drill-down", async () => {
    seedClaimsFleetEnterprise();
    const workers = listWorkers();
    expect(workers.length).toBe(123);

    const summaryEntries = createWorkerEntries(workers);
    expect(summaryEntries).toHaveLength(1);
    const summaryBody = summaryEntries[0]!.body;
    const summaryLines = summaryBody.split("\n");

    // Compact & accessible (< 35 lines vs ~1,000 lines flat)
    expect(summaryLines.length).toBeLessThan(35);
    expect(summaryBody).toContain("Workers — 123 total (3 humans · 120 AI · 1:40 ratio)");
    // All 3 Humans listed in full at the top with participation modes
    expect(summaryBody).toContain("Dana Chen · approval");
    expect(summaryBody).toContain("Priya Nair · approval");
    expect(summaryBody).toContain("Sam Taylor · task");
    // AI Workers grouped by single archetype with explicit email-read counts
    expect(summaryBody).toContain("assistant: 20 AI (20 available · 20 with email-read)");
    expect(summaryBody).toContain("analyst: 30 AI (30 available)");
    expect(summaryBody).toContain("creator: 30 AI (30 available)");
    expect(summaryBody).toContain("guardian: 30 AI (30 available)");
    expect(summaryBody).toContain("observer: 10 AI (10 available)");
    expect(summaryBody).toContain("email-read permission: 20 of 123 Workers");
    expect(summaryBody).toContain("Run /workers all");
    // No ANSI escape codes in entry body (WCAG / NO_COLOR compliance)
    expect(summaryBody).not.toMatch(/\x1b\[/);

    // `/workers all` bypasses grouping and renders every Worker untruncated
    const allEntries = await handleUiCommand("/workers", ["all"]);
    expect(allEntries).toHaveLength(1);
    expect(allEntries[0]!.body).toContain("123.\n");
    expect(allEntries[0]!.body).toContain("Fleet Watchdog 10");
  });

  it("surfaces human-to-AI ratio in /overview, explains safety stops in plain English, and lets a signed-in owner /resume", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "arturo-overview-fleet-"));
    try {
      const snapshot = seedInspectableClaimsFleetSnapshot(tmpDir);
      const overview = createUiOverviewEntries();

      // Action-first: Needs you now is the very first card when an area stops for safety
      expect(overview[0]!.label).toBe("Needs you now");
      expect(overview[0]!.body).toContain('[STOPPED FOR SAFETY] "Claims Assessment" was paused');
      expect(overview[0]!.body).toContain("Why:");
      expect(overview[0]!.body).toContain("Step 1: Run /human-tasks");
      expect(overview[0]!.body).toContain("Step 2: Once fixed, run /resume");
      expect(overview[0]!.body).not.toMatch(/\x1b\[/);

      const business = overview.find((entry) => entry.label === "Your business");
      expect(business).toBeDefined();
      expect(business!.body).toContain("Purpose:");
      expect(business!.body).toContain("Areas:");
      expect(business!.body).toContain("123/123 workers ready (3 humans · 120 AI · 1:40 ratio)");
      expect(business!.body).not.toContain("Workflow runs");

      // /human-tasks shows plain-English safety stop with /resume and readable task name
      const humanTaskEntries = await handleUiCommand("/human-tasks", []);
      const escalationEntry = humanTaskEntries.find((e) => e.body.includes("Safety stop"));
      expect(escalationEntry).toBeDefined();
      expect(escalationEntry!.body).toContain("run /resume");
      expect(escalationEntry!.body).not.toContain("--reset-circuit-breaker");
      expect(escalationEntry!.body).not.toMatch(/work to act on: task-\d+$/m);

      // Task-only worker (Sam Taylor) is refused on /resume
      const refused = startResumeAreaMenu("Claims Assessment", "Sam Taylor");
      expect(refused[0]!.label).toBe("Area not restarted");

      // Signed-in Owner (Dana Chen) restarts Claims Assessment via bare /resume -> 1 -> yes
      signInSandboxOwner({
        enterpriseId: snapshot.seeded.enterprise.id,
        ownerName: "Dana Chen",
        email: "dana.chen@southerncross.example",
      });
      const pick = startResumeAreaMenu();
      expect(pick[0]!.body).toContain("1. Claims Assessment");
      const confirm = await handleCommandMenuReply("1");
      expect(confirm![0]!.body).toContain('Turn "Claims Assessment" back on as Dana Chen?');
      const restarted = await handleCommandMenuReply("yes");
      expect(restarted![0]!.label).toBe("Area restarted");
      expect(restarted![0]!.body).toContain("restarted by Dana Chen");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("never rounds human-to-AI ratios to 1:0 when humans outnumber AI", () => {
    expect(formatHumanToAiRatio(3, 120)).toBe("1:40 ratio");
    expect(formatHumanToAiRatio(3, 1)).toBe("3:1 ratio");
    expect(formatHumanToAiRatio(2, 1)).toBe("2:1 ratio");
    expect(formatHumanToAiRatio(2, 5)).toBe("1:2.5 ratio");
    expect(formatHumanToAiRatio(0, 10)).toBeUndefined();
    expect(formatHumanToAiRatio(3, 0)).toBeUndefined();
  });

  it("refuses to interpolate tampered oversight rule fields into /overview Needs you now", () => {
    const seeded = seedClaimsFleetEnterprise();
    const fnId = seeded.functions.assessment.id;
    const raw = runtimeDb
      .prepare("SELECT record_json FROM function_oversight_rules WHERE function_id = ?")
      .get(fnId) as { record_json: string };
    const tampered = {
      ...(JSON.parse(raw.record_json) as Record<string, unknown>),
      auditAssignee: 'Mallory"; evil-inject',
      setBy: 'Mallory"; evil-inject',
    };
    runtimeDb
      .prepare("UPDATE function_oversight_rules SET record_json = ? WHERE function_id = ?")
      .run(JSON.stringify(tampered), fnId);

    const overview = createUiOverviewEntries();
    const attention = overview[0];
    expect(attention?.label).toBe("Needs you now");
    expect(attention!.body).toContain("FAILED HMAC INTEGRITY");
    expect(attention!.body).toContain("Claims Assessment PAUSED");
    expect(attention!.body).not.toContain("Mallory");
    expect(attention!.body).not.toContain("evil-inject");
    expect(attention!.body).not.toContain("--reset-circuit-breaker");
    expect(attention!.body).not.toContain("/resume");
    expect(attention!.body).toContain("--circuit-breaker");

    // /resume refuses tampered safety rules fail-closed
    const tamperedResume = startResumeAreaMenu("Claims Assessment", "Dana Chen");
    expect(tamperedResume[0]!.label).toBe("Cannot resume tampered safety rule");
    expect(tamperedResume[0]!.body).toContain("FAILED HMAC INTEGRITY");
  });

  it("lists tasks waiting for approval to start and sign-off inline (capped at 5, sanitized, empty groups hidden)", async () => {
    const seeded = seedClaimsFleetEnterprise();
    const fnId = seeded.functions.intake.id;

    // 1 task waiting for approval to start (with ANSI + newline to verify sanitization)
    const approvalJob = enqueueJob("\x1b[31mSend payout notice\x1b[0m\nLine two", "Claims Intake Assistant 01");
    replaceJob({
      ...approvalJob,
      enterpriseId: seeded.enterprise.id,
      businessFunctionId: fnId,
      status: "awaiting_approval",
    });

    // Pass-on review task referencing task-1 should resolve its readable name instead of raw ID
    const passOnReview = enqueueJob(
      `Review the result of ${approvalJob.id} against your role and refinement instructions.`,
      "Claims Intake Assistant 01"
    );
    replaceJob({
      ...passOnReview,
      enterpriseId: seeded.enterprise.id,
      businessFunctionId: fnId,
      status: "completed",
      output: "VERDICT: PASS\nLooks clean.",
    });

    // 7 completed tasks waiting for sign-off -> should list 5 inline + "+3 more" (with pass-on review)
    for (let i = 1; i <= 7; i += 1) {
      const done = enqueueJob(`Completed claim review #${i}`, "Claims Intake Assistant 01");
      replaceJob({
        ...done,
        enterpriseId: seeded.enterprise.id,
        businessFunctionId: fnId,
        status: "completed",
        output: `Evidence status: UNVERIFIED MODEL SYNTHESIS\n\nResult ${i}`,
      });
    }

    const overview = createUiOverviewEntries();
    const attention = overview[0];
    expect(attention?.label).toBe("Needs you now");
    expect(attention!.body).toContain("Tasks waiting for approval to start:");
    expect(attention!.body).toContain("1. Send payout notice Line two");
    expect(attention!.body).not.toContain(`(${approvalJob.id})`);
    expect(attention!.body).toContain(`/approve ${approvalJob.id}`);
    expect(attention!.body).not.toContain('--as "<your name>"');
    expect(attention!.body).toContain("Tasks waiting for sign-off:");
    expect(attention!.body).toContain('1. Review "Send payout notice Line two"');
    expect(attention!.body).toContain("2. Completed claim review #1");
    expect(attention!.body).toContain("5. Completed claim review #4");
    expect(attention!.body).not.toContain("Completed claim review #5");
    expect(attention!.body).toContain("+3 more (run /waiting to see all)");
    expect(attention!.body).toContain("Run /signoff to read and sign off a finished task.");
    expect(attention!.body).not.toMatch(/\x1b\[/);

    // Unknown --as on /signoff fails closed with allowed signers rather than silently opening a picker
    const unknownSigner = startTaskSignOffMenu(undefined, "kevin");
    expect(unknownSigner[0]!.label).toBe("Result not signed off");
    expect(unknownSigner[0]!.body).toContain('"kevin" is not listed as someone who can sign off work here.');
    expect(unknownSigner[0]!.body).toContain("Dana Chen");
    expect(unknownSigner[0]!.body).toContain("Priya Nair");
    expect(unknownSigner[0]!.body).not.toContain("Sam Taylor");

    // Known signer via /signoff shows task result preview and confirms directly (never asks who is signing)
    const picked = startTaskSignOffMenu(undefined, "Dana Chen");
    expect(picked[0]!.label).toContain("Which finished task");
    const preview = await handleCommandMenuReply("1");
    expect(preview).toBeDefined();
    expect(preview![0]!.body).toContain("Result 7");
    expect(preview![0]!.body).toContain("AI model — nobody has checked it yet");
    expect(preview![0]!.body).toContain("Sign off");
    expect(preview![0]!.body).toContain("as Dana Chen?");
    const signed = await handleCommandMenuReply("yes");
    expect(signed).toBeDefined();
    expect(signed![0]!.label).toBe("Result signed off");

    // Bot mode refuses /signoff identically to /task signoff
    expect(refuseBotSignOff("/signoff task-1")).toContain("Bot mode never signs a result off");

    // /me when signed out shows clear signed-out state and sign-in instructions
    const meSignedOut = await handleUiCommand("/me", []);
    expect(meSignedOut[0]!.label).toBe("Your account");
    expect(meSignedOut[0]!.body).toContain("Not signed in");
    expect(meSignedOut[0]!.body).toContain("/sign-in");

    // Sandbox owner auto-sign-in makes bare /signoff use the logged-in user directly (checked, no signer picker)
    const session = signInSandboxOwner({
      enterpriseId: seeded.enterprise.id,
      ownerName: "Dana Chen",
      email: "dana.chen@southerncross.example",
    });
    expect(session.ok).toBe(true);
    expect(getActiveTerminalUserName()).toBe("Dana Chen");

    // /me when signed in shows name, role, permissions, and password/sign-out instructions
    const meSignedIn = await handleUiCommand("/me", []);
    expect(meSignedIn[0]!.label).toBe("Your account");
    expect(meSignedIn[0]!.body).toContain("Dana Chen");
    expect(meSignedIn[0]!.body).toContain("Owner at Southern Cross Claims");
    expect(meSignedIn[0]!.body).toContain("Change password    /owner-password");
    expect(meSignedIn[0]!.body).toContain("Sign out           /sign-out");
    expect(meSignedIn[0]!.body).not.toMatch(/\x1b\[/);

    const barePick = startTaskSignOffMenu();
    expect(barePick[0]!.label).toContain("Which finished task");
    const autoPreview = await handleCommandMenuReply("1");
    expect(autoPreview![0]!.body).toContain("as Dana Chen?");
    expect(autoPreview![0]!.body).not.toContain("Sign-in is off");
    const autoSigned = await handleCommandMenuReply("yes");
    expect(autoSigned![0]!.label).toBe("Result signed off");
    expect(autoSigned![0]!.body).toContain("Dana Chen");
    expect(autoSigned![0]!.body).not.toContain("(not checked)");
  });
});

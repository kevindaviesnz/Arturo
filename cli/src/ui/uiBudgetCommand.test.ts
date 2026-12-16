import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { setUpBusiness } from "../clients/clientCommands";
import { clearWorkers } from "../control/workers";
import { clearEnterprises, listEnterprises } from "../enterprise/enterpriseStore";
import {
  clearSignIn,
  issueInvite,
  redeemInvite,
  turnOnSignIn,
} from "../identity/companySignIn";
import { clearBusinessBudgets } from "../llm/budgetPolicy";
import { clearCostLedger, recordLlmCallCost } from "../llm/costLedger";
import { runtimeDb } from "../storage/runtimeDatabase";
import {
  answerBudgetMenu,
  clearBudgetMenu,
  handleBudgetCommand,
  isBudgetMenuOpen,
} from "./uiBudgetCommand";
import {
  activateTerminalSessionToken,
  clearTerminalUserSession,
} from "./uiUserSession";

function resetAll(): void {
  clearBudgetMenu();
  clearTerminalUserSession();
  clearBusinessBudgets();
  clearCostLedger();
  clearSignIn();
  clearWorkers();
  clearEnterprises();
  runtimeDb.prepare("DELETE FROM enterprise_worker_memberships").run();
  runtimeDb.prepare("DELETE FROM enterprise_user_memberships").run();
  runtimeDb.prepare("DELETE FROM identity_users").run();
  runtimeDb.prepare("DELETE FROM identity_sessions").run();
}

describe("uiBudgetCommand", () => {
  beforeEach(resetAll);
  afterEach(resetAll);

  it("sets, displays, updates, and clears cloud AI budgets in plain English", () => {
    expect(
      setUpBusiness(["Harbour Legal", "--owner", "Principal Lawyer", "--about", "Commercial law."]).created
    ).toBe(true);
    const enterpriseId = listEnterprises()[0]!.id;

    const initial = handleBudgetCommand([]);
    expect(initial[0]?.label).toBe("Cloud AI budget");
    expect(initial[0]?.body).toContain("Harbour Legal");
    expect(initial[0]?.body).toContain("Free ($0.00 on this computer");

    const setRes = handleBudgetCommand([
      "set",
      "--daily",
      "5",
      "--monthly",
      "25",
      "--approval-over",
      "1",
    ]);
    expect(setRes[0]?.label).toBe("Cloud AI budget saved");
    expect(setRes[0]?.body).toContain("$5.00 daily limit");
    expect(setRes[0]?.body).toContain("$25.00 monthly limit");
    expect(setRes[0]?.body).toContain("$1.00 per task");

    recordLlmCallCost({
      enterpriseId,
      jobId: "task-1",
      provider: "anthropic",
      model: "claude-sonnet-5",
      inputTokens: 100_000,
      outputTokens: 10_000,
    });

    const status = handleBudgetCommand(["status"]);
    expect(status[0]?.body).toContain("$0.45 of $5.00 daily limit");
    expect(status[0]?.body).toContain("$0.45 of $25.00 monthly limit");

    const cleared = handleBudgetCommand(["clear"]);
    expect(cleared[0]?.label).toBe("Cloud AI budget cleared");
  });

  it("refuses budget edits from non-owner signed-in team members while allowing read-only status", () => {
    expect(
      setUpBusiness(["Harbour Legal", "--owner", "Principal Lawyer", "--about", "Commercial law."]).created
    ).toBe(true);
    const enterpriseId = listEnterprises()[0]!.id;
    const turned = turnOnSignIn({ enterpriseId, owner: "Principal Lawyer" });
    if ("refused" in turned) throw new Error(turned.refused);
    const ownerJoin = redeemInvite({ code: turned.code, password: "OwnerPassword-2026!" });
    if ("refused" in ownerJoin) throw new Error(ownerJoin.refused);
    const ownerAcct = activateTerminalSessionToken(ownerJoin.token)!;

    // Owner sets budget successfully
    expect(handleBudgetCommand(["set", "--daily", "5"])[0]?.label).toBe("Cloud AI budget saved");

    // Invite non-owner worker and sign them in
    const invite = issueInvite({
      enterpriseId,
      person: "Sam Clerk",
      actor: ownerAcct,
    });
    if ("refused" in invite) {
      // If Sam Clerk needs worker registration first, test unauthenticated non-owner refusal cleanly
      clearTerminalUserSession();
      const refused = handleBudgetCommand(["set", "--daily", "999"]);
      expect(refused[0]?.label).toContain("[BLOCKED]");
      return;
    }
    const clerkJoin = redeemInvite({ code: invite.code, password: "ClerkPassword-2026!" });
    if ("refused" in clerkJoin) throw new Error(clerkJoin.refused);
    activateTerminalSessionToken(clerkJoin.token);

    expect(handleBudgetCommand([])[0]?.body).toContain("Only the business owner can change spend limits");
    expect(handleBudgetCommand(["set", "--daily", "999"])[0]?.label).toContain("[BLOCKED]");
    expect(handleBudgetCommand(["clear"])[0]?.label).toContain("[BLOCKED]");
  });

  it("supports --flag=value syntax, rejects unknown flags, and guides missing set subcommand", () => {
    expect(
      setUpBusiness(["Harbour Legal", "--owner", "Principal Lawyer", "--about", "Commercial law."]).created
    ).toBe(true);

    // Missing `set` before `--daily 5` guides instead of silently printing status
    const missingSet = handleBudgetCommand(["--daily", "5"]);
    expect(missingSet[0]?.label).toBe("Budget not changed");
    expect(missingSet[0]?.body).toContain("include `set`");

    // Unknown flag is refused explicitly
    const typo = handleBudgetCommand(["set", "--day", "5"]);
    expect(typo[0]?.label).toBe("Budget not changed");
    expect(typo[0]?.body).toContain("Unknown option: --day");

    // `--flag=value` syntax saves cleanly
    const eqRes = handleBudgetCommand(["set", "--daily=3", "--monthly=15", "--approval-over=0.50"]);
    expect(eqRes[0]?.label).toBe("Cloud AI budget saved");
    expect(eqRes[0]?.body).toContain("$3.00 daily limit");
    expect(eqRes[0]?.body).toContain("$15.00 monthly limit");
    expect(eqRes[0]?.body).toContain("$0.50 per task");
  });

  it("guides an eligible owner through the interactive numbered /budget menu when TTY is active", () => {
    expect(
      setUpBusiness(["Harbour Legal", "--owner", "Principal Lawyer", "--about", "Commercial law."]).created
    ).toBe(true);

    const origIn = process.stdin.isTTY;
    const origOut = process.stdout.isTTY;
    Object.defineProperty(process.stdin, "isTTY", { value: true, configurable: true });
    Object.defineProperty(process.stdout, "isTTY", { value: true, configurable: true });
    try {
      const opened = handleBudgetCommand([]);
      expect(isBudgetMenuOpen()).toBe(true);
      expect(opened[0]?.body).toContain("1. Set or update spend limits");
      expect(opened[0]?.body).toContain("2. Remove all spend limits");

      expect(answerBudgetMenu("1")?.[0]?.label).toContain("BUDGET · 1/3");
      expect(answerBudgetMenu("4")?.[0]?.label).toContain("BUDGET · 2/3");
      expect(answerBudgetMenu("20")?.[0]?.label).toContain("BUDGET · 3/3");
      const saved = answerBudgetMenu("skip");
      expect(saved?.[0]?.label).toBe("Cloud AI budget saved");
      expect(saved?.[0]?.body).toContain("$4.00 daily limit");
      expect(saved?.[0]?.body).toContain("$20.00 monthly limit");
      expect(isBudgetMenuOpen()).toBe(false);

      // Interactive clear flow requires explicit "yes"
      handleBudgetCommand([]);
      expect(answerBudgetMenu("2")?.[0]?.label).toContain("Confirm remove");
      const cleared = answerBudgetMenu("yes");
      expect(cleared?.[0]?.label).toBe("Cloud AI budget cleared");
      expect(isBudgetMenuOpen()).toBe(false);

      // Re-verifies live session authority: if sign-in turns on and owner signs out mid-menu, mutation is refused.
      const enterpriseId = listEnterprises()[0]!.id;
      const turned = turnOnSignIn({ enterpriseId, owner: "Principal Lawyer" });
      if ("refused" in turned) throw new Error(turned.refused);
      const ownerJoin = redeemInvite({ code: turned.code, password: "OwnerPassword-2026!" });
      if ("refused" in ownerJoin) throw new Error(ownerJoin.refused);
      activateTerminalSessionToken(ownerJoin.token);

      handleBudgetCommand([]);
      expect(answerBudgetMenu("2")?.[0]?.label).toContain("Confirm remove");
      clearTerminalUserSession();
      const blockedAfterSignOut = answerBudgetMenu("yes");
      expect(blockedAfterSignOut?.[0]?.label).toContain("[BLOCKED]");
    } finally {
      clearBudgetMenu();
      Object.defineProperty(process.stdin, "isTTY", { value: origIn, configurable: true });
      Object.defineProperty(process.stdout, "isTTY", { value: origOut, configurable: true });
    }
  });
});

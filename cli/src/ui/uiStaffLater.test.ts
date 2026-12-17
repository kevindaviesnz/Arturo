import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setUpBusiness } from "../clients/clientCommands";
import { clearBusinessFunctionDefinitions, listBusinessFunctionDefinitions } from "../business/businessFunctionDefinitionStore";
import { setFunctionMark, clearFunctionMarks } from "../business/functionMark";
import { clearEnterprises, listEnterprises } from "../enterprise/enterpriseStore";
import { clearSignIn, mayGiveGoAhead, maySignOff } from "../identity/companySignIn";
import { clearWorkers, listWorkers } from "../control/workers";
import { clearStaffingAssignments } from "../staffing/staffingStore";
import { runtimeDb } from "../storage/runtimeDatabase";
import { addEnterprisePerson as addPersonFromPage, setUpEnterpriseArea as setUpAreaFromPage } from "../testing/cliTestSetup";
import { clearLaterStaff, formatSignerPick, isLaterStaffActive, replyToLaterStaff, startLaterStaffMenu } from "./uiStaffLater";
import { handleUiCommand } from "./uiCommandHandlers";
import * as uiStaffingEntries from "./uiStaffingEntries";

const flat = (entries: readonly { body?: string }[]) =>
  entries.map((entry) => entry.body ?? "").join("\n").replace(/\s+/g, " ");

const reset = () => {
  clearLaterStaff();
  clearWorkers();
  clearStaffingAssignments();
  clearBusinessFunctionDefinitions();
  clearFunctionMarks();
  clearSignIn();
  clearEnterprises();
  runtimeDb.prepare("DELETE FROM enterprise_worker_memberships").run();
  runtimeDb.prepare("DELETE FROM enterprise_user_memberships").run();
  runtimeDb.prepare("DELETE FROM identity_users").run();
  runtimeDb.prepare("DELETE FROM identity_sessions").run();
};

describe("later staff menu", () => {
  let enterpriseId: string;
  let functionId: string;

  beforeEach(() => {
    reset();
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    Object.defineProperty(process.stdin, "isTTY", { value: true, configurable: true });
    setUpBusiness(["Harbour Legal", "--owner", "Amy Wise", "--about", "Sole law practice"]);
    enterpriseId = listEnterprises()[0]!.id;
    expect(addPersonFromPage({ enterpriseId, name: "Sam Paralegal", role: "worker", as: "Amy Wise" }).added).toBe(true);
    expect(setUpAreaFromPage({
      enterpriseId,
      name: "Research",
      purpose: "Research",
      helperName: "Draftbot",
      helperKind: "auto",
      archetype: "creator",
      approver: "Amy Wise",
      as: "Amy Wise",
    }).created).toBe(true);
    functionId = listBusinessFunctionDefinitions().find((one) => one.label === "Research")!.id;
  });
  afterEach(() => { vi.restoreAllMocks(); reset(); });

  it("shows a staff menu the owner can add, change, remove or show staff from", async () => {
    const opened = startLaterStaffMenu({ enterpriseId, as: "Amy Wise" });
    expect(isLaterStaffActive()).toBe(true);
    expect(flat(opened)).toContain("Show staff");
    expect(flat(opened)).toContain("Add a person");
    expect(flat(opened)).toContain("Add an AI worker");
    expect(flat(opened)).toContain("Have AI workers suggested");
    expect(flat(opened)).toContain("Name a new signer");

    const shown = await replyToLaterStaff("1");
    expect(flat(shown)).toContain("Amy Wise");
    expect(flat(shown)).toMatch(/Signs off: Yes\s+·\s+Gives go-aheads: Yes/);
  });

  it("changes a person's go-ahead right separately from their sign-off right (worker sign-off final, story 2)", async () => {
    startLaterStaffMenu({ enterpriseId });
    await replyToLaterStaff("4");
    const asked = await replyToLaterStaff("1");
    expect(flat(asked)).toContain("Amy Wise: Signs off: Yes · Gives go-aheads: Yes.");
    expect(flat(asked)).toContain("They can sign off work, but not give go-aheads");
    const changed = await replyToLaterStaff("3");
    expect(flat(changed)).toContain("Amy Wise can still sign off work, but can no longer give go-aheads.");
    expect(maySignOff(enterpriseId, "Amy Wise")).toBe(true);
    expect(mayGiveGoAhead(enterpriseId, "Amy Wise")).toBe(false);
  });

  it("refuses an AI worker for a locked or people-only Function and says why", async () => {
    expect(setFunctionMark({ functionId, mark: "people-only", actor: undefined, as: "Amy Wise" })).toEqual(
      expect.objectContaining({ message: expect.stringContaining("people only") })
    );
    startLaterStaffMenu({ enterpriseId, as: "Amy Wise" });
    await replyToLaterStaff("3");
    const refused = await replyToLaterStaff("1");
    expect(flat(refused)).toContain("people only");
    expect(flat(refused)).toContain("cannot have an AI worker");
  });

  it("lists eligible signers and never preselects the owner", () => {
    const body = formatSignerPick(["Alex Chen", "Priya Nair"], "task-1", "Sam Okonjo");
    expect(body).toContain("Nothing is preselected");
    expect(body).toContain("was waiting for Sam Okonjo");
    expect(body.indexOf("1  Alex Chen")).toBeGreaterThan(-1);
    expect(body).toContain("Priya Nair");
    expect(body).not.toMatch(/Priya Nair.*preselected|preselected.*Priya Nair/);
  });

  it("opens the staff menu on bare /staff in an interactive session", async () => {
    const entries = await handleUiCommand("/staff", []);
    expect(isLaterStaffActive()).toBe(true);
    expect(flat(entries)).toContain("Add an AI worker");
    expect(flat(entries)).toContain("Have AI workers suggested");
  });

  it("closes the staff menu when handing off to option 7 (Have AI workers suggested) and accepts exit", async () => {
    const staffSpy = vi.spyOn(uiStaffingEntries, "handleUiStaffCommand").mockResolvedValue([
      { actor: "Arturo", label: "Worker one of one", body: "Add Analyst? Reply yes to add, no to skip, or ESC to stop." },
    ]);

    startLaterStaffMenu({ enterpriseId, as: "Amy Wise" });
    expect(isLaterStaffActive()).toBe(true);

    const handedOff = await replyToLaterStaff("7");
    expect(staffSpy).toHaveBeenCalledWith([]);
    expect(isLaterStaffActive()).toBe(false);
    expect(flat(handedOff)).toContain("Reply yes to add");

    startLaterStaffMenu({ enterpriseId, as: "Amy Wise" });
    expect(isLaterStaffActive()).toBe(true);
    const exited = await replyToLaterStaff("exit");
    expect(isLaterStaffActive()).toBe(false);
    expect(flat(exited)).toContain("staff menu is closed");
  });
});

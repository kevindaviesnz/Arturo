import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearBusinessFunctionDefinitions } from "../business/businessFunctionDefinitionStore";
import { clearBusinessFunctions } from "../business/businessFunctionRuntimeStore";
import { setUpBusiness } from "../clients/clientCommands";
import { clearClients } from "../clients/clientStore";
import { clearWorkers } from "../control/workers";
import { clearEnterprises, listEnterprises } from "../enterprise/enterpriseStore";
import { clearSignIn, clearSignInGuesses, setOwnerPasswordAtTerminal } from "../identity/companySignIn";
import { clearIdentityRecords } from "../identity/organisationIdentity";
import { clearJobs } from "../runtime/jobQueue";
import { clearStaffingAssignments } from "../staffing/staffingStore";
import { addEnterprisePerson, setUpEnterpriseArea } from "../testing/cliTestSetup";
import { clearOwnerSignIn, isOwnerSignInSecret } from "../ui/uiOwnerSignIn";
import { clearResetFlow } from "../ui/uiResetFlow";
import { routeUiLine } from "../ui/uiLineRouter";
import { clearPracticeSettings } from "./practiceSetting";
import { createWork, setWorkNoAi } from "./workChanges";
import { isWorkNoAiOff } from "./workNoAiOffCommand";
import { clearWork, getWork } from "./workStore";

/**
 * Demo 1 Dec 2026, must-fix 3: turning "no AI" off is owner only, and the
 * terminal sent the owner to the removed company page, so it could not be
 * done at all. It now asks for the owner's sign-in at the terminal.
 */
const PASSWORD = "a long enough password";

const reset = () => {
  clearResetFlow(); clearOwnerSignIn(); clearJobs(); clearClients(); clearWorkers(); clearStaffingAssignments(); clearBusinessFunctions();
  clearBusinessFunctionDefinitions(); clearSignIn(); clearSignInGuesses(); clearIdentityRecords(); clearEnterprises(); clearWork(); clearPracticeSettings();
};

let enterpriseId: string;
let workId: string;

const say = async (line: string) => (await routeUiLine(line)).entries.map((one) => `${one.label}: ${one.body}`).join("\n");
const noAi = () => {
  const standing = getWork(workId);
  if (standing.state !== "verified") throw new Error("work does not verify");
  return standing.work.noAi;
};

describe('/work no-ai <work-id> off at the terminal', () => {
  beforeEach(() => {
    reset();
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    setUpBusiness(["Harbour Legal", "--owner", "Amy Wise", "--about", "Sole law practice"]);
    enterpriseId = listEnterprises()[0]!.id;
    expect(setUpEnterpriseArea({ enterpriseId, name: "Drafting", purpose: "Drafting", helperName: "Drafting AI worker", helperKind: "auto", archetype: "creator", approver: "Amy Wise", as: "Amy Wise" }).created).toBe(true);
    expect(addEnterprisePerson({ enterpriseId, name: "Sam Paralegal", role: "approver" }).added).toBe(true);
    const owner = setOwnerPasswordAtTerminal({ enterpriseId, owner: "Amy Wise", password: PASSWORD });
    if ("refused" in owner) throw new Error(owner.refused);
    const opened = createWork({ enterpriseId, name: "Smithers lease", kind: "work", actor: undefined, as: "Amy Wise" });
    if (!("work" in opened)) throw new Error(JSON.stringify(opened));
    workId = opened.work.id;
    const on = setWorkNoAi({ workId, noAi: true, actor: undefined, as: "Amy Wise" });
    if ("refused" in on) throw new Error(on.refused);
    expect(noAi()).toBe(true);
  });
  afterEach(() => { vi.restoreAllMocks(); reset(); });

  it("recognises only the off form", () => {
    expect(isWorkNoAiOff(["no-ai", "work-1", "off", "--reason", "Client agreed"])).toBe(true);
    expect(isWorkNoAiOff(["no-ai", "work-1", "on"])).toBe(false);
    expect(isWorkNoAiOff(["list"])).toBe(false);
  });

  it("turns it off once the owner signs in with their password, with the typed reason", async () => {
    const asked = await say(`/work no-ai ${workId} off --reason "The client agreed in writing."`);
    expect(asked).toContain('To turn "no AI" off, sign in as the owner');
    expect(asked).toContain("/owner-password");
    expect(asked).not.toMatch(/company page/i);
    expect(noAi()).toBe(true);

    await say("Amy Wise");
    expect(isOwnerSignInSecret()).toBe(true);
    const done = await say(PASSWORD);
    expect(done).not.toContain(PASSWORD);
    expect(noAi()).toBe(false);
  });

  it("refuses before any sign-in with no reason, or for work that is not under no AI", async () => {
    expect(await say(`/work no-ai ${workId} off`)).toContain("needs a typed reason");
    expect(isOwnerSignInSecret()).toBe(false);
    expect(await say(`/work no-ai work-nonesuch off --reason "Because."`)).toContain("Nothing was changed.");
    expect(noAi()).toBe(true);
  });

  it("changes nothing on a wrong password, or for someone who is not the owner", async () => {
    await say(`/work no-ai ${workId} off --reason "The client agreed in writing."`);
    await say("Amy Wise");
    expect(await say("not the right password")).toContain("Nothing was changed.");
    expect(noAi()).toBe(true);

    await say(`/work no-ai ${workId} off --reason "The client agreed in writing."`);
    await say("Sam Paralegal");
    expect(await say(PASSWORD)).toContain("Nothing was changed.");
    expect(noAi()).toBe(true);
  });
});

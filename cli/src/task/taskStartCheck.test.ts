import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearBusinessFunctionDefinitions, listBusinessFunctionDefinitions } from "../business/businessFunctionDefinitionStore";
import { clearBusinessFunctions } from "../business/businessFunctionRuntimeStore";
import { setUpBusiness } from "../clients/clientCommands";
import { clearClients } from "../clients/clientStore";
import { clearWorkers } from "../control/workers";
import { clearEnterprises, listEnterprises } from "../enterprise/enterpriseStore";
import { clearSignIn } from "../identity/companySignIn";
import { decideApproval } from "../repl/approvalCommands";
import { createTask } from "../repl/taskRoutingCommands";
import { clearApprovalChains, getApprovalChain } from "../runtime/approvalChainStore";
import { clearJobs, getJob, listJobs } from "../runtime/jobQueue";
import { clearStaffingAssignments } from "../staffing/staffingStore";
import { runtimeDb } from "../storage/runtimeDatabase";
import { addEnterprisePerson, setUpEnterpriseArea } from "../testing/cliTestSetup";
import { clearPracticeSettings } from "../work/practiceSetting";
import { createWork } from "../work/workChanges";
import { clearWork } from "../work/workStore";
import { carriedTaskArgs } from "./carriedTaskArgs";
import {
  checkTaskWorkType,
  FIRST_TASK_GO_AHEAD_RULE_ID,
  hasGivenGoAhead,
  needsFirstGoAhead,
  NOTHING_STARTED,
} from "./taskStartCheck";

/**
 * Demo 1 Dec 2026, must-fix 1 ("the go-ahead hole"): a typed /task create
 * ran with no go-ahead and no work type. One check, in createTask, now sits
 * in front of every way of starting work.
 */
const reset = () => {
  clearJobs(); clearApprovalChains(); clearClients(); clearWorkers(); clearStaffingAssignments(); clearBusinessFunctions();
  clearBusinessFunctionDefinitions(); clearSignIn(); clearEnterprises(); clearWork(); clearPracticeSettings();
  runtimeDb.prepare("DELETE FROM enterprise_worker_memberships").run();
};

const rowCounts = (): Record<string, number> => Object.fromEntries(
  (runtimeDb.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[])
    .map(({ name }) => [name, (runtimeDb.prepare(`SELECT count(*) AS n FROM "${name}"`).get() as { n: number }).n]),
);

let enterpriseId: string;
let functionId: string;

const task = (...args: string[]) => createTask(["Draft a short supplier letter.", "--function", functionId, "--enterprise", enterpriseId, "--asked-by", "Amy Wise", ...args]);

describe("the start check", () => {
  beforeEach(() => {
    reset();
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    setUpBusiness(["Harbour Legal", "--owner", "Amy Wise", "--about", "Sole law practice"]);
    enterpriseId = listEnterprises()[0]!.id;
    expect(setUpEnterpriseArea({ enterpriseId, name: "Drafting", purpose: "Drafting", helperName: "Drafting AI worker", helperKind: "auto", archetype: "creator", approver: "Amy Wise", as: "Amy Wise" }).created).toBe(true);
    functionId = listBusinessFunctionDefinitions().find((one) => one.label === "Drafting")!.id;
  });
  afterEach(() => { vi.restoreAllMocks(); reset(); });

  describe("a work type, picked by a person", () => {
    it("refuses a typed /task create with no work type, writing nothing, and says how to give one", () => {
      const before = rowCounts();
      const refused = task();
      expect(refused).toMatchObject({ created: false, code: "work_type_missing" });
      expect(refused.message.split("\n")[0]).toContain(NOTHING_STARTED);
      expect(refused.message).toContain('--type "<work type>"');
      expect(refused.message).toContain("general (General work)");
      expect(rowCounts()).toEqual(before);
    });

    it("refuses an unknown type and a locked one, writing nothing", () => {
      const before = rowCounts();
      expect(task("--type", "nonesuch")).toMatchObject({ created: false, code: "work_type_unknown" });
      expect(task("--type", "something-else")).toMatchObject({ created: false, code: "work_type_locked" });
      // The same word check the guided pick uses: a will is a person's work.
      expect(createTask(["Draft a will for the client.", "--function", functionId, "--enterprise", enterpriseId, "--type", "general"])).toMatchObject({ created: false, code: "work_type_locked" });
      // Mixed intake triage mentioning a locked word ("hearing") must name the
      // trigger word, avoid "General work work", and suggest splitting out the routine items.
      const mixedIntake = createTask([
        "Triage today's enquiries: 1) shop lease review, 2) urgent tribunal hearing next week.",
        "--function",
        functionId,
        "--enterprise",
        enterpriseId,
        "--type",
        "general",
      ]);
      expect(mixedIntake).toMatchObject({ created: false, code: "work_type_locked" });
      expect(mixedIntake.message).toContain('"hearing"');
      expect(mixedIntake.message).not.toContain("General work work");
      expect(mixedIntake.message).toContain("routine items");
      expect(rowCounts()).toEqual(before);
    });

    it("keeps the type on the Task, and carries it to a Task rebuilt from it", () => {
      const created = task("--type", "General work");
      expect(created.created).toBe(true);
      expect(created.message).toContain("work type: General work");
      const job = getJob(created.taskId!)!;
      expect(job.workType).toBe("general");
      expect(carriedTaskArgs(job)).toEqual(expect.arrayContaining(["--type", "general"]));
    });

    it("takes the type from typed work, and refuses a second one given with --type", () => {
      const matter = createWork({ enterpriseId, name: "Smithers lease", kind: "matter", matterType: "property", matterNumber: "HL-1", actor: undefined, as: "Amy Wise" });
      if (!("work" in matter)) throw new Error(JSON.stringify(matter));
      expect(checkTaskWorkType({ origin: "person", enterpriseId, work: matter.work, request: "x" })).toEqual({ ok: true, source: "work", typeId: "property" });
      expect(task("--work", matter.work.id, "--type", "general")).toMatchObject({ created: false, code: "work_type_twice" });
      expect(task("--work", matter.work.id).created).toBe(true);
    });

    it("lets work Arturo starts itself through without a person's pick, and refuses a person's", () => {
      expect(checkTaskWorkType({ origin: "person", enterpriseId, request: "x" })).toMatchObject({ ok: false, code: "work_type_missing" });
      for (const origin of ["pass-on", "function-runtime", "watched-folder"] as const) {
        expect(checkTaskWorkType({ origin, enterpriseId, request: "x" })).toEqual({ ok: true, source: "exempt" });
      }
      // A type carried from the Task it follows is not re-read by the word check.
      expect(checkTaskWorkType({ origin: "pass-on", enterpriseId, inheritedType: "general", request: "Check the will." })).toEqual({ ok: true, source: "type", typeId: "general" });
    });
  });

  describe("the first go-ahead at a business", () => {
    it("holds the first Task, signed for a go-ahead, and starts nothing until a named person gives it", () => {
      expect(needsFirstGoAhead(enterpriseId)).toBe(true);
      const first = task("--type", "general");
      expect(first.created).toBe(true);
      expect(first.message).toContain(`task created, awaiting a go-ahead: ${first.taskId}`);
      expect(first.message).toContain(`/approve ${first.taskId} --as "<your name>"`);
      expect(getJob(first.taskId!)?.status).toBe("awaiting_approval");
      expect(getApprovalChain(first.taskId!)?.governancePolicyId).toBe(FIRST_TASK_GO_AHEAD_RULE_ID);

      // Unnamed, it is refused and nothing is recorded.
      expect(decideApproval([first.taskId!]).recorded).toBe(false);
      expect(getJob(first.taskId!)?.status).toBe("awaiting_approval");
      expect(hasGivenGoAhead(enterpriseId)).toBe(false);

      // A second Task before the go-ahead waits too.
      const second = task("--type", "general");
      expect(getJob(second.taskId!)?.status).toBe("awaiting_approval");

      expect(decideApproval([first.taskId!, "--as", "Amy Wise"]).recorded).toBe(true);
      expect(getJob(first.taskId!)?.status).toBe("queued");
      expect(hasGivenGoAhead(enterpriseId)).toBe(true);

      const third = task("--type", "general");
      expect(third.message).toContain(`task queued: ${third.taskId}`);
      expect(getJob(third.taskId!)?.status).toBe("queued");
    });

    it("applies to work Arturo starts itself too", () => {
      const started = createTask(["Sort the new file.", "--function", functionId, "--enterprise", enterpriseId], { origin: "watched-folder" });
      expect(started.created).toBe(true);
      expect(getJob(started.taskId!)?.status).toBe("awaiting_approval");
    });

    it("is per business: a go-ahead at another business does not count", () => {
      setUpBusiness(["Elsewhere Ltd", "--owner", "Zed Other", "--about", "Something else"]);
      const otherId = listEnterprises().find((one) => one.name === "Elsewhere Ltd")!.id;
      addEnterprisePerson({ enterpriseId, name: "Kevin", role: "approver" });
      const first = task("--type", "general");
      expect(decideApproval([first.taskId!, "--as", "Amy Wise"]).recorded).toBe(true);
      expect(hasGivenGoAhead(enterpriseId)).toBe(true);
      expect(needsFirstGoAhead(otherId)).toBe(true);
      expect(listJobs()).toHaveLength(1);
    });
  });
});

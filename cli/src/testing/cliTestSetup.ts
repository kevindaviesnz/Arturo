import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AgentArchetype } from "../agents/agentArchetype";
import { createArtefact } from "../artefacts/artefactStore";
import { createEnterpriseFunction } from "../business/businessFunctionCreation";
import { addWorker, createHumanWorker, getWorker, registerAiWorker } from "../control/workers";
import { listPeople, setSignOffRight } from "../identity/companySignIn";
import { getEnterprise } from "../enterprise/enterpriseStore";
import { assignWorkerOwnership } from "../identity/organisationIdentity";
import { saveStaffingAssignment } from "../staffing/staffingStore";
import { createTask } from "../repl/taskRoutingCommands";
import { decideApproval } from "../repl/approvalCommands";

export type TestPersonInput = {
  readonly enterpriseId: string;
  readonly name: string;
  readonly role?: "worker" | "approver";
  readonly as?: string;
};

/** Registers a human worker at an Enterprise for CLI tests. */
export function addEnterprisePerson(input: TestPersonInput): { readonly added: true; readonly name: string } {
  const archetype: AgentArchetype = input.role === "approver" ? "guardian" : "assistant";
  addWorker(createHumanWorker(input.name, archetype));
  assignWorkerOwnership({ workerName: input.name, enterpriseId: input.enterpriseId });
  return { added: true, name: input.name };
}

/**
 * Adds a person who may sign off, if the business does not already have one,
 * and grants the right the normal way: setSignOffRight records a signed grant
 * (trusted host / no actor). Not a backdoor into the grant table.
 *
 * SIDE EFFECT: May register a human worker, assign ownership, write a grant.
 */
export function ensureTestSigner(input: {
  readonly enterpriseId: string;
  readonly name?: string;
}): { readonly name: string } {
  if (!input.name) {
    const existing = listPeople(input.enterpriseId).find(
      (person) => person.canSignOff && person.status !== "suspended"
    );
    if (existing) return { name: existing.name };
  }
  const name = input.name ?? "Test Signer";
  if (!listPeople(input.enterpriseId).some((person) => person.name === name)) {
    if (getWorker(name) === undefined) {
      addEnterprisePerson({ enterpriseId: input.enterpriseId, name, role: "approver" });
    } else {
      assignWorkerOwnership({ workerName: name, enterpriseId: input.enterpriseId });
    }
  }
  const outcome = setSignOffRight({
    enterpriseId: input.enterpriseId,
    person: name,
    canSignOff: true,
    actor: undefined,
  });
  if ("refused" in outcome) {
    throw new Error(`ensureTestSigner: ${outcome.refused}`);
  }
  return { name };
}


export type TestAreaInput = {
  readonly enterpriseId: string;
  readonly name: string;
  readonly purpose?: string;
  readonly helperName?: string;
  readonly helperKind?: string;
  readonly archetype?: string;
  readonly approver?: string;
  readonly as?: string;
};

/** Creates a Business Function, registers its AI worker, and wires staffing for CLI tests. */
export function setUpEnterpriseArea(input: TestAreaInput): { readonly created: true; readonly functionId: string } {
  const enterprise = getEnterprise(input.enterpriseId);
  if (!enterprise) {
    throw new Error(`Enterprise not found: ${input.enterpriseId}`);
  }
  const created = createEnterpriseFunction({
    enterprise,
    label: input.name,
    objective: input.purpose ?? input.name,
  });
  if (!created.created || !created.definition) {
    throw new Error(`Could not create Function ${input.name}`);
  }
  const functionId = created.definition.id;
  const helperName = input.helperName ?? `${input.name} AI worker`;
  const archetype = (input.archetype ?? "assistant") as AgentArchetype;
  registerAiWorker(helperName, archetype);
  assignWorkerOwnership({ workerName: helperName, enterpriseId: input.enterpriseId });
  saveStaffingAssignment({
    businessFunctionId: functionId,
    workerName: helperName,
    role: "ai",
    rationale: "CLI test staffing.",
  });
  if (input.approver) {
    saveStaffingAssignment({
      businessFunctionId: functionId,
      workerName: input.approver,
      role: "human-approver",
      rationale: "CLI test approver.",
    });
  }
  return { created: true, functionId };
}

/** Writes a temporary text file and registers it as a version-1 Artefact for CLI tests. */
export function createTempTextArtefact(input: {
  readonly enterpriseId: string;
  readonly fileName: string;
  readonly content: string;
  readonly createdBy: string;
}): { readonly ref: string; readonly artefactId: string; readonly filePath: string } {
  const dir = mkdtempSync(join(tmpdir(), "arturo-test-"));
  const filePath = join(dir, input.fileName);
  writeFileSync(filePath, input.content, "utf8");
  const artefact = createArtefact({
    enterpriseId: input.enterpriseId,
    name: input.fileName,
    kind: "other",
    file: filePath,
    createdBy: input.createdBy,
  });
  return { ref: `${artefact.id}@1`, artefactId: artefact.id, filePath };
}

/**
 * Registers an AI worker to be the author of a Task in a sign-off test. A
 * sign-off now needs to know who did the work, by stable Worker ID, and
 * refuses a Task whose Worker is missing or not registered (worker sign-off
 * final, Story 3), so a test's Task names a registered author.
 *
 * SIDE EFFECT: May register one AI Worker.
 */
export function ensureTestAuthor(name = "Drafting AI worker"): string {
  if (!getWorker(name)) registerAiWorker(name, "assistant", "test-model");
  return name;
}

/**
 * Gives a business its first go-ahead (task/taskStartCheck.ts) the way a
 * person does: one Task created with a work type, then approved with --as.
 * For tests of a path that is refused until a business has given one (a
 * schedule). Returns the Task's id; it adds one Task to listJobs().
 *
 * SIDE EFFECT: Writes a Task and a signed approval.
 */
export function giveFirstGoAhead(input: {
  readonly enterpriseId: string;
  readonly functionId: string;
  readonly as: string;
}): string {
  const created = createTask(["Draft a short office note.", "--function", input.functionId, "--enterprise", input.enterpriseId, "--type", "general"]);
  if (!created.created || !created.taskId) throw new Error(created.message);
  const decided = decideApproval([created.taskId, "--as", input.as]);
  if (!decided.recorded) throw new Error(decided.message);
  return created.taskId;
}

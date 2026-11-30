import { refuseAiStaffingOnFunction } from "../business/functionMark";
import { getWorker } from "../control/workers";
import { runtimeDb } from "../storage/runtimeDatabase";

export type StaffingAssignment = {
  readonly businessFunctionId: string;
  readonly workerName: string;
  readonly role: "ai" | "human-approver";
  readonly rationale: string;
};

export function saveStaffingAssignment(assignment: StaffingAssignment): void {
  const refused = refuseAiStaffingOnFunction(assignment.businessFunctionId, assignment.role);
  if (refused) throw new Error(refused);
  // The accountable approver must be a person (worker sign-off final,
  // point 14). A registered Worker that is not a person is refused; a name
  // not registered yet is kept as today (the approver still has to be added
  // as a person before they can sign off or give a go-ahead).
  if (assignment.role === "human-approver" && assignment.workerName.trim()) {
    const worker = getWorker(assignment.workerName.trim());
    if (worker && worker.kind !== "human") {
      throw new Error(`${assignment.workerName} is not a person. The accountable approver for a business function must be a person.`);
    }
  }
  runtimeDb.prepare(`
    INSERT OR REPLACE INTO business_function_staffing
      (business_function_id, worker_name, role, human_approval_required, rationale)
    VALUES (?, ?, ?, ?, ?)
  `).run(
    assignment.businessFunctionId,
    assignment.workerName,
    assignment.role,
    assignment.role === "human-approver" ? 1 : 0,
    assignment.rationale
  );
}

export function listStaffingAssignments(
  businessFunctionId?: string
): readonly StaffingAssignment[] {
  const rows = businessFunctionId
    ? runtimeDb.prepare(`
        SELECT business_function_id, worker_name, role, rationale
        FROM business_function_staffing WHERE business_function_id = ?
      `).all(businessFunctionId)
    : runtimeDb.prepare(`
        SELECT business_function_id, worker_name, role, rationale
        FROM business_function_staffing
      `).all();

  return (rows as any[]).map((row) => ({
    businessFunctionId: row.business_function_id,
    workerName: row.worker_name,
    role: row.role,
    rationale: row.rationale,
  }));
}

/** Removes current Business Function coverage assigned to one Worker. */
export function removeStaffingAssignmentsForWorker(
  workerName: string
): number {
  const result =
    runtimeDb
      .prepare(`
        DELETE FROM business_function_staffing
        WHERE worker_name = ?
      `)
      .run(
        workerName
      );

  return result.changes;
}

export function removeStaffingAssignmentsForFunction(
  businessFunctionId: string
): void {
  runtimeDb.prepare(`
    DELETE FROM business_function_staffing WHERE business_function_id = ?
  `).run(businessFunctionId);
}

export function clearStaffingAssignments(): void {
  runtimeDb.prepare("DELETE FROM business_function_staffing").run();
}

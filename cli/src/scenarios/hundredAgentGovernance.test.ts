import { afterEach, describe, expect, it } from "vitest";

import { clearBusinessFunctionDefinitions } from "../business/businessFunctionDefinitionStore";
import { clearBusinessFunctions } from "../business/businessFunctionRuntimeStore";
import { clearWorkers } from "../control/workers";
import { clearEnterprises } from "../enterprise/enterpriseStore";
import { clearHumanTasks } from "../runtime/humanTaskStore";
import { clearJobs } from "../runtime/jobQueue";
import { clearOversightGovernance } from "../runtime/oversightGovernance";
import { clearPassOns } from "../runtime/passOnRules";
import { clearStaffingAssignments } from "../staffing/staffingStore";
import {
  formatHundredAgentReport,
  runHundredAgentGovernanceScenario,
} from "./hundredAgentGovernance";

describe("Scenario 052 — Governing 100 agents at 99% accuracy", () => {
  afterEach(() => {
    clearOversightGovernance();
    clearPassOns();
    clearHumanTasks();
    clearJobs();
    clearStaffingAssignments();
    clearBusinessFunctions();
    clearBusinessFunctionDefinitions();
    clearWorkers();
    clearEnterprises();
  });

  it("proves 3-layer governance cuts human load ~94%, trips on agent drift, and catches a rubber-stamping guardian", () => {
    const report = runHundredAgentGovernanceScenario({
      cycles: 2,
      agentsPerCycle: 100,
      seed: 20261204,
    });

    // Unchecked 100 agents @ 99% produce real failures across cycles.
    expect(report.unchecked.totalErrors).toBeGreaterThanOrEqual(1);
    expect(report.unchecked.cyclesWithAtLeastOneError).toBeGreaterThanOrEqual(1);

    // Arturo 3-layer governance catches errors, slashes human load, and avoids false trips.
    expect(report.arturoThreeLayer.caughtByGuardian).toBeGreaterThanOrEqual(
      report.arturoThreeLayer.totalActualErrors - 1
    );
    expect(report.arturoThreeLayer.auditHumanTasksCreated).toBeGreaterThanOrEqual(2);
    expect(report.arturoThreeLayer.auditHumanTasksCreated).toBeLessThanOrEqual(25);
    expect(report.arturoThreeLayer.humanReviewsPerCycle).toBeLessThan(15);
    expect(report.arturoThreeLayer.circuitBreakerTrippedDuringHealthyRun).toBe(false);

    // Degraded agent wave trips the circuit breaker early and halts the bulk of the batch.
    expect(report.degradedAgentDrift.functionPaused).toBe(true);
    expect(report.degradedAgentDrift.escalationHumanTaskCreated).toBe(true);
    expect(report.degradedAgentDrift.tasksAttemptedBeforeTrip).toBeLessThan(20);
    expect(report.degradedAgentDrift.tasksHaltedAfterTrip).toBeGreaterThan(80);

    // Rubber-stamping guardian is still caught by the 5% cryptographic human audit sample.
    expect(report.rubberStampingGuardian.auditTasksCreated).toBeGreaterThan(0);
    expect(report.rubberStampingGuardian.badOutputsCaughtByHumanAuditSample).toBeGreaterThan(0);

    const rendered = formatHundredAgentReport(report);
    expect(rendered).toContain("ARTURO SCENARIO 052");
    expect(rendered).toContain("YES (auto-paused)");
  }, 45_000);
});

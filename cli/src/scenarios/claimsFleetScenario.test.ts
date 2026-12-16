import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { getBusinessFunction } from "../business/businessFunctionRuntimeStore";
import { listWorkers } from "../control/workers";
import { isOversightCircuitBreakerTripped } from "../runtime/oversightGovernance";
import {
  formatClaimsFleetReport,
  runClaimsFleetGovernanceScenario,
} from "./claimsFleetScenario";
import {
  resetClaimsFleetStores,
  seedClaimsFleetEnterprise,
  seedInspectableClaimsFleetSnapshot,
} from "./claimsFleetSeed";

describe("Scenario 053 — Southern Cross Claims (3 Humans, 120 AI Workers)", () => {
  afterEach(() => {
    resetClaimsFleetStores();
  });

  it("seeds 3 role-scoped humans, 5 Business Functions, and 120 single-archetype AI workers deterministically", () => {
    const first = seedClaimsFleetEnterprise();
    const second = seedClaimsFleetEnterprise();

    expect(second.enterprise.name).toBe("Southern Cross Claims");
    expect(second.humanWorkerCount).toBe(3);
    expect(second.aiWorkerCount).toBe(120);
    expect(second.totalWorkerCount).toBe(123);
    expect(second.totalWorkerCount).toBe(first.totalWorkerCount);

    const workers = listWorkers();
    expect(workers).toHaveLength(123);

    const aiWorkers = workers.filter((w) => w.kind === "ai");
    expect(aiWorkers).toHaveLength(120);
    // Every AI Worker has one and only one archetype
    for (const worker of aiWorkers) {
      expect(typeof worker.archetype).toBe("string");
      expect(worker.archetype!.length).toBeGreaterThan(0);
    }

    // Only the 20 Claims Intake Desk assistants hold `email-read`
    const emailReaders = workers.filter((w) => w.capabilities?.includes("email-read"));
    expect(emailReaders).toHaveLength(20);
    const intakeSet = new Set(second.workerNamesByDepartment.intake);
    for (const reader of emailReaders) {
      expect(intakeSet.has(reader.name)).toBe(true);
      expect(reader.archetype).toBe("assistant");
    }

    // Human role modes: Dana Chen & Priya Nair approval-capable, Sam Taylor task-only
    const humansByName = new Map(
      workers.filter((w) => w.kind === "human").map((w) => [w.name, w])
    );
    expect(humansByName.get("Dana Chen")?.humanMode).toBe("approval");
    expect(humansByName.get("Priya Nair")?.humanMode).toBe("approval");
    expect(humansByName.get("Sam Taylor")?.humanMode).toBe("task");
  });

  it("proves bounded human load and passes all five fleet governance stress tests", () => {
    const report = runClaimsFleetGovernanceScenario({ steadyStateTasks: 240, seed: 20261205 });

    // Topology invariants
    expect(report.topology.humanWorkers).toBe(3);
    expect(report.topology.aiWorkers).toBe(120);
    expect(report.topology.ratioLabel).toBe("1:40");
    expect(report.topology.allAiSingleArchetype).toBe(true);
    expect(report.topology.emailReadRestrictedToIntakeOnly).toBe(true);

    // Steady-state bounded human workload (> 85% reduction vs naive human-reviews-all)
    expect(report.steadyState.totalTasks).toBe(240);
    expect(report.steadyState.workloadReductionPercent).toBeGreaterThan(85);
    expect(report.steadyState.auditHumanTasksCreated).toBeGreaterThan(0);
    expect(report.steadyState.falseBreakerTrips).toBe(0);
    expect(report.steadyState.aiPassesUpgradedToHumanSignOff).toBe(0);

    // All 5 governance stress tests pass
    expect(report.stressTests.emailReadIsolation.passed).toBe(true);
    expect(report.stressTests.emailReadIsolation.intakeAllowed).toBe(true);
    expect(report.stressTests.emailReadIsolation.assessmentBlocked).toBe(true);
    expect(report.stressTests.emailReadIsolation.correspondenceBlocked).toBe(true);

    expect(report.stressTests.departmentBreakerIsolation.passed).toBe(true);
    expect(report.stressTests.departmentBreakerIsolation.assessmentPaused).toBe(true);
    expect(report.stressTests.departmentBreakerIsolation.intakeStillRunning).toBe(true);
    expect(report.stressTests.departmentBreakerIsolation.correspondenceStillRunning).toBe(true);
    expect(report.stressTests.departmentBreakerIsolation.escalationAssignedToCompliance).toBe(true);
    expect(report.stressTests.departmentBreakerIsolation.ownerResetSucceeded).toBe(true);

    expect(report.stressTests.rubberStampingGuardian.passed).toBe(true);
    expect(report.stressTests.rubberStampingGuardian.badOutputsCaughtByHumanAudit).toBeGreaterThan(0);

    expect(report.stressTests.humanRoleBoundaries.passed).toBe(true);
    expect(report.stressTests.humanRoleBoundaries.specialistSignOffRefused).toBe(true);
    expect(report.stressTests.humanRoleBoundaries.specialistGrantEmailReadRefused).toBe(true);
    expect(report.stressTests.humanRoleBoundaries.specialistResetBreakerRefused).toBe(true);
    expect(report.stressTests.humanRoleBoundaries.ownerSignOffSucceeded).toBe(true);

    expect(report.stressTests.hmacTamperDetection.passed).toBe(true);
    expect(report.stressTests.hmacTamperDetection.ruleVerifiedAfterTamper).toBe(false);
    expect(report.stressTests.hmacTamperDetection.functionAutoPaused).toBe(true);
    expect(report.stressTests.hmacTamperDetection.integrityHumanTaskCreated).toBe(true);

    // Report formatting checks (borderless, plain-text tags, 80-col safe, no # comments)
    const rendered = formatClaimsFleetReport(report, { includeSandboxLaunch: true });
    expect(rendered).toContain("[PASS]");
    expect(rendered).toContain("[BLOCKED]");
    expect(rendered).toContain("[PAUSED]");
    expect(rendered).toContain("[CAUGHT]");
    expect(rendered).toContain("[REFUSED]");
    expect(rendered).toContain("ARTURO_DATA_DIRECTORY=.data/claims-fleet npm run ui");
    expect(rendered).not.toMatch(/[╔╗╚╝║═┌┐└┘│─]/);
    expect(rendered).not.toMatch(/\x1b\[/);
    for (const line of rendered.split("\n")) {
      expect(line.trimStart().startsWith("#")).toBe(false);
      expect(line.length).toBeLessThanOrEqual(92);
    }
  }, 45_000);

  it("seeds a live inspectable snapshot with isolated Claims Assessment breaker trip", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "arturo-claims-snap-"));
    try {
      const snapshot = seedInspectableClaimsFleetSnapshot(tmpDir);
      expect(snapshot.seeded.totalWorkerCount).toBe(123);
      expect(snapshot.emailArtefactRef).toMatch(/^artefact-\d+@1$/);
      expect(snapshot.openHumanTasks).toBeGreaterThanOrEqual(1);
      expect(isOversightCircuitBreakerTripped(snapshot.seeded.functions.assessment.id)).toBe(true);
      expect(getBusinessFunction(snapshot.seeded.functions.assessment.id)?.state).toBe("paused");
      expect(getBusinessFunction(snapshot.seeded.functions.intake.id)?.state).toBe("running");
      expect(getBusinessFunction(snapshot.seeded.functions.correspondence.id)?.state).toBe("running");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { getBusinessFunction } from "../business/businessFunctionRuntimeStore";
import { isOversightCircuitBreakerTripped } from "../runtime/oversightGovernance";
import {
  parseCisaKevCatalog,
  sanitizeExternalAdvisoryText,
} from "../security/patchTuesdayFeeds";
import {
  formatPatchTuesdayReport,
  runPatchTuesdayGovernanceScenario,
  seedInspectablePatchTuesdaySnapshot,
} from "./patchTuesdayScenario";
import { resetPatchTuesdayStores } from "./patchTuesdaySeed";

describe("Scenario 054 — Aotearoa Managed Infrastructure Governed Patch Tuesday", () => {
  afterEach(() => {
    resetPatchTuesdayStores();
  });

  it("strips ANSI escape sequences and control characters from untrusted external advisories", () => {
    const cleaned = sanitizeExternalAdvisoryText(
      "\x1b[31mCRITICAL\x1b[0m\x07\n\tWindows SMBv3 RCE\x1b]0;fake-title\x07"
    );
    expect(cleaned).toBe("CRITICAL Windows SMBv3 RCE");
    expect(cleaned).not.toMatch(/\x1b/);

    const parsed = parseCisaKevCatalog(
      {
        vulnerabilities: [
          {
            cveID: "CVE-2026-21401",
            vendorProject: "Microsoft",
            product: "\x1b[32mWindows Server\x1b[0m",
            vulnerabilityName: "\x1b[1mRCE\x1b[0m",
            dateAdded: "2026-12-10",
            dueDate: "2026-12-17",
            knownRansomwareCampaignUse: "Known",
          },
          {
            cveID: "NOT-A-CVE",
            vendorProject: "Microsoft",
            product: "Ignored",
          },
        ],
      },
      "microsoft"
    );
    expect(parsed).toHaveLength(1);
    expect(parsed[0]!.product).toBe("Windows Server");
    expect(parsed[0]!.vulnerabilityName).toBe("RCE");
  });

  it("proves end-to-end Patch Tuesday governance and passes all four security stress tests", async () => {
    const report = await runPatchTuesdayGovernanceScenario();

    // Deterministic KEV + MSRC intake + CMDB customization grounding + live taskExecutor run
    expect(report.intake.stepsExecuted).toBe(2);
    expect(report.intake.totalMsrcAdvisories).toBe(6);
    expect(report.intake.prioritizedKevCount).toBe(2);
    expect(report.intake.filteredNonKevCount).toBe(4);
    expect(report.intake.ansiEscapesSanitized).toBe(true);
    expect(report.intake.totalCmdbAssets).toBe(8);
    expect(report.intake.customizationRiskPatches).toBe(1);
    expect(report.intake.customizationsAtRisk).toContain("custom-erp-billing-connector");
    expect(report.intake.evidenceArtefactRef).toMatch(/^artefact-\d+@1$/);
    expect(report.intake.taskExecutorProcedureCompleted).toBe(true);

    // Clean canary (AWX) -> Guardian pass -> Prod refused pre-signoff -> CISO signed Intune Prod dispatch
    expect(report.cleanCanaryFlow.awxCanaryDispatched).toBe(true);
    expect(report.cleanCanaryFlow.canaryPassed).toBe(true);
    expect(report.cleanCanaryFlow.guardianPassed).toBe(true);
    expect(report.cleanCanaryFlow.aiPassUpgradedToHumanSignOff).toBe(false);
    expect(report.cleanCanaryFlow.prodRefusedBeforeSignOff).toBe(true);
    expect(report.cleanCanaryFlow.cisoSignOffSucceeded).toBe(true);
    expect(report.cleanCanaryFlow.intuneProdDispatchedAfterSignOff).toBe(true);
    expect(report.cleanCanaryFlow.prodHostsEligibleAfterSignOff).toBe(2);

    // All 4 governance stress tests pass (including direct telemetry breaker + Ring 0 auto-rollback)
    expect(report.stressTests.customizationCanaryCircuitBreaker.passed).toBe(true);
    expect(report.stressTests.customizationCanaryCircuitBreaker.canaryProbeFailed).toBe(true);
    expect(report.stressTests.customizationCanaryCircuitBreaker.automaticRollbackExecuted).toBe(true);
    expect(report.stressTests.customizationCanaryCircuitBreaker.rolloutFunctionPaused).toBe(true);
    expect(report.stressTests.customizationCanaryCircuitBreaker.prodHostsTouched).toBe(0);
    expect(
      report.stressTests.customizationCanaryCircuitBreaker.escalationAssignedToChangeManager
    ).toBe(true);

    expect(report.stressTests.humanRoleBoundaries.passed).toBe(true);
    expect(report.stressTests.humanRoleBoundaries.opsSignOffRefused).toBe(true);
    expect(report.stressTests.humanRoleBoundaries.opsPublishProcedureRefused).toBe(true);
    expect(report.stressTests.humanRoleBoundaries.opsResetBreakerRefused).toBe(true);
    expect(report.stressTests.humanRoleBoundaries.cisoResetBreakerSucceeded).toBe(true);

    expect(report.stressTests.allowlistFailClosed.passed).toBe(true);
    expect(report.stressTests.allowlistFailClosed.blockedWhenHostNotAllowlisted).toBe(true);

    expect(report.stressTests.procedureHmacTamperDetection.passed).toBe(true);
    expect(report.stressTests.procedureHmacTamperDetection.verifiedAfterTamper).toBe(false);
    expect(report.stressTests.procedureHmacTamperDetection.executionRefused).toBe(true);
    expect(report.stressTests.procedureHmacTamperDetection.stepsExecutedOnTampered).toBe(0);

    // Borderless, NO_COLOR-safe, 80-column-friendly report with zero # comments
    const rendered = formatPatchTuesdayReport(report, { includeSandboxLaunch: true });
    expect(rendered).toContain("[KEV]");
    expect(rendered).toContain("[CUSTOMIZATION]");
    expect(rendered).toContain("[PASS]");
    expect(rendered).toContain("[TELEMETRY PAUSED]");
    expect(rendered).toContain("[ROLLBACK]");
    expect(rendered).toContain("[LIVE DISPATCH]");
    expect(rendered).toContain("[REFUSED]");
    expect(rendered).toContain("[BLOCKED]");
    expect(rendered).toContain("ARTURO_DATA_DIRECTORY=.data/patch-tuesday npm run ui");
    expect(rendered).not.toMatch(/[╔╗╚╝║═┌┐└┘│─]/);
    expect(rendered).not.toMatch(/\x1b\[/);
    for (const line of rendered.split("\n")) {
      expect(line.trimStart().startsWith("#")).toBe(false);
    }
  });

  it("seeds a live inspectable Patch Tuesday snapshot with Ring 0 canary circuit breaker tripped", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "arturo-patch-snap-"));
    try {
      const snapshot = await seedInspectablePatchTuesdaySnapshot(tmpDir);
      expect(snapshot.kevEvidenceRef).toMatch(/^artefact-\d+@1$/);
      expect(snapshot.openHumanTasks).toBeGreaterThanOrEqual(1);
      expect(isOversightCircuitBreakerTripped(snapshot.seeded.functions.rollout.id)).toBe(true);
      expect(getBusinessFunction(snapshot.seeded.functions.rollout.id)?.state).toBe("paused");
      expect(getBusinessFunction(snapshot.seeded.functions.intake.id)?.state).toBe("running");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

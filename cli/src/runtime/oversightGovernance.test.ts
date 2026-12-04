import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { clearBusinessFunctionDefinitions, createAndSaveBusinessFunctionDefinition } from "../business/businessFunctionDefinitionStore";
import { createBusinessFunctionRuntime } from "../business/businessFunctionRuntime";
import { clearBusinessFunctions, getBusinessFunction, saveBusinessFunction, startBusinessFunctionRuntime } from "../business/businessFunctionRuntimeStore";
import { clearEnterprises, createAndSaveEnterprise } from "../enterprise/enterpriseStore";
import { clearStaffingAssignments, saveStaffingAssignment } from "../staffing/staffingStore";
import { addWorker, clearWorkers, createHumanWorker } from "../control/workers";
import { ensureTestSigner } from "../testing/cliTestSetup";
import { clearHumanTasks, listHumanTasks } from "./humanTaskStore";
import { clearJobs, enqueueJob, replaceJob } from "./jobQueue";
import { clearPassOns, setPassOn } from "./passOnRules";
import { deliverPassOn, recordPassOnGateVerdict } from "./resultPassOn";
import {
  clearOversightGovernance,
  describeFunctionOversight,
  evaluateFunctionOversightAfterVerdict,
  getFunctionOversightState,
  isOversightCircuitBreakerTripped,
  parseAuditSamplePercent,
  parseCircuitBreakerSpec,
  resetOversightCircuitBreaker,
  setFunctionOversightRule,
} from "./oversightGovernance";
import { runtimeDb } from "../storage/runtimeDatabase";
import { handleUiCommand } from "../ui/uiCommandHandlers";
import { formatLiveGovernancePostureLines } from "../ui/uiGovernanceSummary";

function resetAll(): void {
  clearOversightGovernance();
  clearPassOns();
  clearHumanTasks();
  clearJobs();
  clearStaffingAssignments();
  clearBusinessFunctions();
  clearBusinessFunctionDefinitions();
  clearWorkers();
  clearEnterprises();
}

function seedFunctionPair() {
  const enterprise = createAndSaveEnterprise({ name: "Hundredfold Studio", mission: "Produce kids stories safely." });
  const signer = ensureTestSigner({ enterpriseId: enterprise.id });
  const writerFn = createAndSaveBusinessFunctionDefinition({
    id: `${enterprise.id}:story-writing`,
    enterpriseId: enterprise.id,
    label: "Story Writing",
    objective: "Draft short stories.",
  });
  const guardianFn = createAndSaveBusinessFunctionDefinition({
    id: `${enterprise.id}:safety-guardian`,
    enterpriseId: enterprise.id,
    label: "Safety Guardian",
    objective: "Vet stories for kid safety and policy compliance.",
  });
  saveBusinessFunction(
    createBusinessFunctionRuntime({
      id: writerFn.id,
      label: writerFn.label,
      objective: writerFn.objective,
      ownerWorker: "Story Drafter",
    })
  );
  startBusinessFunctionRuntime(writerFn.id);
  addWorker({
    name: "Story Drafter",
    kind: "ai",
    archetype: "creator",
    capabilities: ["llm", "writing"],
    run: function* (input: unknown) {
      return input;
    },
  });
  addWorker({
    name: "Safety Guardian AI",
    kind: "ai",
    archetype: "guardian",
    capabilities: ["llm", "safety", "review"],
    run: function* (input: unknown) {
      return input;
    },
  });
  saveStaffingAssignment({ businessFunctionId: writerFn.id, workerName: "Story Drafter", role: "ai", rationale: "Drafts." });
  saveStaffingAssignment({ businessFunctionId: guardianFn.id, workerName: "Safety Guardian AI", role: "ai", rationale: "Guards." });

  const passOn = setPassOn({
    enterpriseId: enterprise.id,
    functionId: writerFn.id,
    mode: "send",
    to: guardianFn.id,
    gate: true,
    as: signer.name,
  });
  expect("rule" in passOn).toBe(true);

  return { enterprise, signer, writerFn, guardianFn };
}

describe("fleet oversight governance (circuit breaker + cryptographic human audit sampling)", () => {
  beforeEach(resetAll);
  afterEach(resetAll);

  it("parses circuit breaker and audit sample specs deterministically", () => {
    expect(parseCircuitBreakerSpec("3/4/20")).toEqual({
      ok: true,
      maxConsecutiveRejections: 3,
      maxRejectionsInWindow: 4,
      windowSize: 20,
    });
    expect(parseCircuitBreakerSpec("off")).toEqual({
      ok: true,
      maxConsecutiveRejections: 0,
      maxRejectionsInWindow: 0,
      windowSize: 0,
    });
    expect(parseCircuitBreakerSpec("3/25/20").ok).toBe(false);
    expect(parseAuditSamplePercent("5%")).toEqual({ ok: true, rate: 0.05 });
    expect(parseAuditSamplePercent("150").ok).toBe(false);
  });

  it("refuses non-signers from setting or resetting oversight rules", () => {
    const { enterprise, writerFn } = seedFunctionPair();
    addWorker(createHumanWorker("Junior Intern", "assistant", undefined, "available", "task"));

    const refused = setFunctionOversightRule({
      functionId: writerFn.id,
      enterpriseId: enterprise.id,
      maxConsecutiveRejections: 3,
      maxRejectionsInWindow: 4,
      windowSize: 20,
      auditSampleRate: 0.05,
      setBy: "Junior Intern",
    });
    expect(refused.ok).toBe(false);
  });

  it("trips on consecutive rejections, pauses the Function, blocks new pass-ons, and allows human reset", () => {
    const { enterprise, signer, writerFn } = seedFunctionPair();
    const saved = setFunctionOversightRule({
      functionId: writerFn.id,
      enterpriseId: enterprise.id,
      maxConsecutiveRejections: 3,
      maxRejectionsInWindow: 5,
      windowSize: 20,
      auditSampleRate: 0,
      auditAssignee: signer.name,
      setBy: signer.name,
    });
    expect(saved.ok).toBe(true);

    const runOne = (idx: number, verdictText: string) => {
      const src = replaceJob({
        ...enqueueJob(`Story ${idx}`, "Story Drafter"),
        enterpriseId: enterprise.id,
        businessFunctionId: writerFn.id,
        status: "completed",
        output: `Evidence status: UNVERIFIED MODEL SYNTHESIS\n\nStory body ${idx}.`,
      });
      const sent = deliverPassOn(src);
      expect(sent && "sent" in sent).toBe(true);
      const checkId = (sent as { sent: string }).sent;
      const checkJob = replaceJob({
        ...enqueueJob("Check", "Safety Guardian AI"),
        id: checkId,
        status: "completed",
        output: verdictText,
      });
      return recordPassOnGateVerdict(checkJob, 1_700_000_000_000 + idx * 1000);
    };

    expect(runOne(1, "VERDICT: REJECT\nUnsuitable theme.")?.oversight?.circuitBreakerTripped).toBe(false);
    expect(runOne(2, "VERDICT: REJECT\nUnsuitable theme.")?.oversight?.circuitBreakerTripped).toBe(false);
    const third = runOne(3, "VERDICT: REJECT\nUnsuitable theme.");
    expect(third?.oversight?.circuitBreakerTripped).toBe(true);
    expect(third?.oversight?.escalationHumanTaskId).toBeDefined();

    // Function runtime must be paused and circuit breaker flagged tripped.
    expect(isOversightCircuitBreakerTripped(writerFn.id)).toBe(true);
    expect(getBusinessFunction(writerFn.id)?.state).toBe("paused");
    expect(listHumanTasks().some((task) => task.purpose === "circuit-breaker-escalation")).toBe(true);

    // Further pass-on deliveries are held until a human resets the circuit breaker.
    const blockedSrc = replaceJob({
      ...enqueueJob("Story 4", "Story Drafter"),
      enterpriseId: enterprise.id,
      businessFunctionId: writerFn.id,
      status: "completed",
      output: "Evidence status: UNVERIFIED MODEL SYNTHESIS\n\nStory body 4.",
    });
    const blocked = deliverPassOn(blockedSrc);
    expect(blocked && "stopped" in blocked && blocked.stopped.includes("circuit breaker")).toBe(true);

    // Human reset clears the breaker and resumes the Function.
    const reset = resetOversightCircuitBreaker({
      functionId: writerFn.id,
      enterpriseId: enterprise.id,
      resetBy: signer.name,
      now: 1_700_000_050_000,
    });
    expect(reset.ok).toBe(true);
    expect(isOversightCircuitBreakerTripped(writerFn.id)).toBe(false);
    expect(getBusinessFunction(writerFn.id)?.state).toBe("running");
  });

  it("trips on rolling-window rejection rate even when rejections are non-consecutive", () => {
    const { enterprise, signer, writerFn } = seedFunctionPair();
    setFunctionOversightRule({
      functionId: writerFn.id,
      enterpriseId: enterprise.id,
      maxConsecutiveRejections: 3,
      maxRejectionsInWindow: 3,
      windowSize: 10,
      auditSampleRate: 0,
      setBy: signer.name,
    });

    const pattern: Array<"pass" | "reject"> = ["reject", "pass", "reject", "pass", "reject"];
    let tripped = false;
    pattern.forEach((verdict, index) => {
      const outcome = evaluateFunctionOversightAfterVerdict({
        functionId: writerFn.id,
        sourceTaskId: `task-win-${index}`,
        checkTaskId: `task-chk-${index}`,
        verdict,
        reason: verdict === "reject" ? "Policy breach" : "Clean",
        checkerWorker: "Safety Guardian AI",
        now: 1_700_001_000_000 + index * 1000,
      });
      tripped = outcome.circuitBreakerTripped;
    });

    expect(tripped).toBe(true);
    expect(getFunctionOversightState(writerFn.id).tripReason).toContain("3 rejections in the last 5 verdicts");
  });

  it("samples AI-passed tasks for random human audit and fails closed if the rule is tampered with", async () => {
    const { enterprise, signer, writerFn } = seedFunctionPair();

    // Configure through the real /function update CLI surface.
    const updated = await handleUiCommand("/function", [
      "update",
      "Story Writing",
      "--circuit-breaker",
      "3/4/20",
      "--audit-sample",
      "5",
      "--as",
      signer.name,
    ]);
    expect(updated[0].label).toBe("Function updated");
    expect(describeFunctionOversight(writerFn.id)).toContain("5% random human audit");
    expect(formatLiveGovernancePostureLines().some((line) => line.includes("Fleet oversight:"))).toBe(true);

    // Deterministic roll below 0.05 triggers an audit Human Task; above 0.05 does not.
    const sampled = evaluateFunctionOversightAfterVerdict(
      {
        functionId: writerFn.id,
        sourceTaskId: "task-pass-1",
        checkTaskId: "task-pass-check-1",
        verdict: "pass",
        reason: "Looks good",
        checkerWorker: "Safety Guardian AI",
      },
      { sampleRoll: () => 0.02 }
    );
    expect(sampled.auditSampled).toBe(true);
    expect(sampled.auditHumanTaskId).toBeDefined();

    const unsampled = evaluateFunctionOversightAfterVerdict(
      {
        functionId: writerFn.id,
        sourceTaskId: "task-pass-2",
        checkTaskId: "task-pass-check-2",
        verdict: "pass",
        reason: "Looks good",
        checkerWorker: "Safety Guardian AI",
      },
      { sampleRoll: () => 0.42 }
    );
    expect(unsampled.auditSampled).toBe(false);

    // Tampering with the persisted oversight rule in SQLite fails closed immediately.
    const row = runtimeDb
      .prepare("SELECT record_json FROM function_oversight_rules WHERE function_id = ?")
      .get(writerFn.id) as { record_json: string };
    const tampered = { ...JSON.parse(row.record_json), auditSampleRate: 0 };
    runtimeDb
      .prepare("UPDATE function_oversight_rules SET record_json = ? WHERE function_id = ?")
      .run(JSON.stringify(tampered), writerFn.id);

    const tamperOutcome = evaluateFunctionOversightAfterVerdict({
      functionId: writerFn.id,
      sourceTaskId: "task-pass-3",
      checkTaskId: "task-pass-check-3",
      verdict: "pass",
      reason: "Looks good",
      checkerWorker: "Safety Guardian AI",
    });
    expect(tamperOutcome.tampered).toBe(true);
    expect(tamperOutcome.circuitBreakerTripped).toBe(true);
    expect(getBusinessFunction(writerFn.id)?.state).toBe("paused");
  });
});

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";

import {
  clearRuntimeEventLog,
  loadRuntimeEventLog,
} from "../storage/runtimeEventRepository";
import {
  appendRuntimeEventToStore,
  verifyRuntimeEventStoreIntegrity,
} from "../runtime/runtimeEventStore";
import { recordPolicyCreated } from "./policyAuditRuntime";

import {
  persistPolicyEvaluationEvent,
} from "./policyEventStore";

// Before as well as after: the event log is shared with every other test file,
// and one that leaves events behind would otherwise shift these sequence numbers.
beforeEach(() => {
  clearRuntimeEventLog();
});

afterEach(() => {
  clearRuntimeEventLog();
});

describe("policyEventStore", () => {
  it("persists policy evaluation event", () => {
    expect(
      persistPolicyEvaluationEvent(
        {
          capabilityId:
            "filesystem.delete",
          riskLevel: "high",
        },
        {
          effect: "deny",
          matchedRuleId:
            "deny-high-risk",
        },
        1000
      )
    ).toEqual({
      effect: "deny",
      matchedRuleId:
        "deny-high-risk",
    });

    expect(
      loadRuntimeEventLog().events
    ).toMatchObject([
      {
        sequence: 1,
        type: "policy.evaluated",
        level: "warn",
        payload: {
          capabilityId:
            "filesystem.delete",
          riskLevel: "high",
          effect: "deny",
          matchedRuleId:
            "deny-high-risk",
        },
      },
    ]);
  });

  it("appends deterministic event sequence", () => {
    persistPolicyEvaluationEvent(
      {
        capabilityId:
          "filesystem.read",
        riskLevel: "low",
      },
      {
        effect: "allow",
      },
      1000
    );

    persistPolicyEvaluationEvent(
      {
        capabilityId:
          "filesystem.delete",
        riskLevel: "high",
      },
      {
        effect: "deny",
      },
      2000
    );

    expect(
      loadRuntimeEventLog().events.map(
        (event) => event.sequence
      )
    ).toEqual([
      1,
      2,
    ]);
  });

  it("hash-chains and HMAC-signs policy.evaluated and policy.created events seamlessly with runtime events (Defect #2)", () => {
    appendRuntimeEventToStore({
      id: "evt-before",
      type: "job.queued",
      level: "info",
      message: "Task queued",
      timestamp: 1000,
    });

    persistPolicyEvaluationEvent(
      { capabilityId: "review", riskLevel: "medium" },
      { effect: "require-approval", matchedRuleId: "policy-1" },
      2000
    );

    recordPolicyCreated({
      id: "policy-2",
      description: "Require approval for analysis",
      match: { capabilityId: "analysis" },
      effect: "require-approval",
    });

    appendRuntimeEventToStore({
      id: "evt-after",
      type: "job.approved",
      level: "success",
      message: "Task approved",
      timestamp: 3000,
    });

    const integrity = verifyRuntimeEventStoreIntegrity();
    expect(integrity.ok).toBe(true);
    if (integrity.ok) {
      expect(integrity.chainedCount).toBe(4);
      expect(integrity.legacyCount).toBe(0);
    }
  });
});
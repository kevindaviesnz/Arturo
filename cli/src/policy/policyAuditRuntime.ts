import {
  appendPolicyAuditRecord,
  type PolicyAuditRecord,
} from "./policyAuditLog";

import {
  loadPolicyAuditLog,
  savePolicyAuditLog,
} from "../storage/policyAuditLogRepository";

import {
  appendRuntimeEventToStore,
  getRuntimeEventStore,
} from "../runtime/runtimeEventStore";

import type {
  PolicyRule,
} from "./policyRule";

import {
  createPolicyCreatedEvent,
  createPolicyUpdatedEvent,
  createPolicyDeletedEvent,
} from "./policyAuditEvents";

/**
 * Records policy creation.
 *
 * @param rule Policy rule.
 *
 * SIDE EFFECT:
 * Persists audit record.
 */
export function recordPolicyCreated(
  rule: PolicyRule
): PolicyAuditRecord {
  const log =
    loadPolicyAuditLog();

  const record: PolicyAuditRecord = {
    id:
      `policy-audit-${
        log.length + 1
      }`,
    sequence:
      log.length + 1,
    action:
      "policy.created",
    policyId:
      rule.id,
    timestamp:
      Date.now(),
    rule,
  };

  savePolicyAuditLog(
    appendPolicyAuditRecord(
      log,
      record
    )
  );

  const timestamp =
    Date.now();

  appendRuntimeEventToStore(
    createPolicyCreatedEvent(
      getRuntimeEventStore().events.length + 1,
      rule,
      timestamp
    )
  );

  return record;
}

/**
 * Records policy update.
 *
 * @param rule Updated policy rule.
 *
 * SIDE EFFECT:
 * Persists audit record.
 */
export function recordPolicyUpdated(
  rule: PolicyRule
): PolicyAuditRecord {
  const log =
    loadPolicyAuditLog();

  const record: PolicyAuditRecord = {
    id:
      `policy-audit-${
        log.length + 1
      }`,
    sequence:
      log.length + 1,
    action:
      "policy.updated",
    policyId:
      rule.id,
    timestamp:
      Date.now(),
    rule,
  };

  savePolicyAuditLog(
    appendPolicyAuditRecord(
      log,
      record
    )
  );

  const timestamp =
    Date.now();

  appendRuntimeEventToStore(
    createPolicyUpdatedEvent(
      getRuntimeEventStore().events.length + 1,
      rule,
      timestamp
    )
  );

  return record;
}

/**
 * Records policy deletion.
 *
 * @param policyId Policy identifier.
 *
 * SIDE EFFECT:
 * Persists audit record.
 */
export function recordPolicyDeleted(
  policyId: string
): PolicyAuditRecord {
  const log =
    loadPolicyAuditLog();

  const record: PolicyAuditRecord = {
    id:
      `policy-audit-${
        log.length + 1
      }`,
    sequence:
      log.length + 1,
    action:
      "policy.deleted",
    policyId,
    timestamp:
      Date.now(),
  };

  savePolicyAuditLog(
    appendPolicyAuditRecord(
      log,
      record
    )
  );

  const timestamp =
    Date.now();

  appendRuntimeEventToStore(
    createPolicyDeletedEvent(
      getRuntimeEventStore().events.length + 1,
      policyId,
      timestamp
    )
  );

  return record;
}
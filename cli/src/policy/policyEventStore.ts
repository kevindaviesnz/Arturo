import {
  appendRuntimeEventToStore,
  getRuntimeEventStore,
} from "../runtime/runtimeEventStore";

import type {
  PolicyContext,
} from "./policyContext";

import type {
  PolicyDecision,
} from "./policyDecision";

import {
  createPolicyEvaluatedEvent,
} from "./policyEvents";

/**
 * Persists policy evaluation event into the hash-chained, HMAC-signed
 * runtime event store.
 *
 * @param context Policy evaluation context.
 * @param decision Policy decision.
 * @param timestamp Event timestamp.
 * @returns Policy decision.
 *
 * SIDE EFFECT:
 * - Appends and persists a signed runtime event.
 */
export function persistPolicyEvaluationEvent(
  context: PolicyContext,
  decision: PolicyDecision,
  timestamp: number
): PolicyDecision {
  const nextSequence =
    getRuntimeEventStore().events.length + 1;

  appendRuntimeEventToStore(
    createPolicyEvaluatedEvent(
      nextSequence,
      context,
      decision,
      timestamp
    )
  );

  return decision;
}
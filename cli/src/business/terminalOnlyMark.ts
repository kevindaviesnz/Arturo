/**
 * The "sign off at the terminal only" mark (off-terminal sign-off final,
 * stories on locked or marked work; worker sign-off final, section 1 points
 * 1 and 2, story 5, section 5).
 *
 * Any owner can mark a Function or a work type. Marking is a tightening and
 * takes effect at once, at the terminal only. Removing it needs the owner
 * signed in, a typed reason and a signed Event. Marked work:
 * - is refused on the off-terminal sign-off page and gets no sign-off link;
 *   it waits for the terminal;
 * - is never accepted by an AI worker; a person must sign it off.
 *
 * A mark that does not verify counts as on (fail closed), and so does work
 * whose record can't be checked.
 *
 * SIDE EFFECT: Reads and writes signed marks; reads Functions, work and the
 * signing secret; broadcasts Events.
 */

import crypto from "node:crypto";

import { refuseUnlessOwner, type Actor } from "../identity/companySignIn";
import type { Job } from "../runtime/jobQueue";
import { broadcastEvent } from "../runtime/runtimeEventPublisher";
import { getLocalApprovalSigningSecret } from "../runtime/runtimeSecrets";
import {
  clearPersistedTerminalOnlyMarks,
  listTerminalOnlyMarkRows,
  loadTerminalOnlyMarkRow,
  saveTerminalOnlyMarkRow,
  type TerminalOnlyMarkKind,
} from "../storage/terminalOnlyMarkRepository";
import { getPracticeSetting } from "../work/practiceSetting";
import { isKnownMatterType, matterTypeLabel, MAX_CHANGE_REASON_LENGTH } from "../work/workRecord";
import { resolveWorkChain } from "../work/workStore";
import { getBusinessFunctionDefinition } from "./businessFunctionDefinitionStore";

export type { TerminalOnlyMarkKind };

export type TerminalOnlyMark = {
  readonly enterpriseId: string;
  readonly kind: TerminalOnlyMarkKind;
  readonly target: string;
  readonly on: boolean;
  readonly changedBy: string;
  readonly changedByUserId?: string;
  readonly at: number;
  readonly reason?: string;
  readonly signature: string;
};

export type TerminalOnlyStanding = { readonly on: boolean; readonly state: "none" | "verified" | "unverified"; readonly mark?: TerminalOnlyMark };

type Refusal = { readonly refused: string };
type Outcome = { readonly message: string };

const YES_ONLY = new Set(["y", "yes", "ok", "okay"]);

/** PURE apart from reading the secret. */
function sign(fields: object): string {
  return crypto.createHmac("sha256", getLocalApprovalSigningSecret()).update(JSON.stringify({ purpose: "terminal-only-mark", ...fields })).digest("hex");
}

function verifies(record: TerminalOnlyMark): boolean {
  const { signature, ...rest } = record;
  const expected = Buffer.from(sign(rest));
  const actual = Buffer.from(String(signature ?? ""));
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

/**
 * Whether one Function or work type is marked. A record that does not parse,
 * verify or match its key counts as on.
 *
 * SIDE EFFECT: Reads the mark and the signing secret.
 */
export function getTerminalOnlyStanding(enterpriseId: string, kind: TerminalOnlyMarkKind, target: string): TerminalOnlyStanding {
  const text = loadTerminalOnlyMarkRow(enterpriseId, kind, target);
  if (text === undefined) return { on: false, state: "none" };
  try {
    const mark = JSON.parse(text) as TerminalOnlyMark;
    if (mark.enterpriseId === enterpriseId && mark.kind === kind && mark.target === target && verifies(mark)) {
      return { on: mark.on === true, state: "verified", mark };
    }
  } catch {
    // Unreadable: fail closed below.
  }
  return { on: true, state: "unverified" };
}

/** Whether a Function's work is signed off at the terminal only. SIDE EFFECT: Reads the mark. */
export function isFunctionTerminalOnly(functionId: string | undefined): boolean {
  if (!functionId) return false;
  const definition = getBusinessFunctionDefinition(functionId);
  if (!definition) return false;
  return getTerminalOnlyStanding(definition.enterpriseId, "function", functionId).on;
}

/**
 * Why this Task's result must be signed off at the terminal, or undefined.
 * Its Function's mark, or the work type of any matter its work belongs to.
 * Work whose record can't be checked counts as marked.
 *
 * SIDE EFFECT: Reads marks, Functions and work records.
 */
export function terminalOnlyReason(job: Pick<Job, "businessFunctionId" | "workId" | "enterpriseId">): string | undefined {
  if (isFunctionTerminalOnly(job.businessFunctionId)) {
    const label = getBusinessFunctionDefinition(job.businessFunctionId!)?.label ?? "this business function";
    return `${label} work is signed off at the terminal only.`;
  }
  if (!job.workId) return undefined;
  const resolved = resolveWorkChain(job.workId);
  if ("failClosed" in resolved) return "Arturo can't check this work's record, so it is treated as signed off at the terminal only.";
  for (const one of resolved.chain) {
    if (!one.matterType) continue;
    if (getTerminalOnlyStanding(one.enterpriseId, "work-type", one.matterType).on) {
      const custom = getPracticeSetting(one.enterpriseId).customMatterTypes;
      return `${matterTypeLabel(one.matterType, custom)} work is signed off at the terminal only.`;
    }
  }
  return undefined;
}

/** Whether this Task's result must be signed off at the terminal. SIDE EFFECT: See terminalOnlyReason. */
export function isTerminalOnly(job: Pick<Job, "businessFunctionId" | "workId" | "enterpriseId">): boolean {
  return terminalOnlyReason(job) !== undefined;
}

function resolveTarget(enterpriseId: string, kind: TerminalOnlyMarkKind, target: string): { readonly target: string; readonly label: string } | Refusal {
  const wanted = target.trim();
  if (kind === "function") {
    const definition = getBusinessFunctionDefinition(wanted);
    if (!definition || definition.enterpriseId !== enterpriseId) return { refused: "That business function was not found. Nothing was changed." };
    return { target: definition.id, label: definition.label };
  }
  const custom = getPracticeSetting(enterpriseId).customMatterTypes;
  const type = wanted.toLowerCase();
  const byLabel = [...custom.map((one) => one.id)].find((id) => matterTypeLabel(id, custom).toLowerCase() === type);
  const id = isKnownMatterType(type, custom) ? type : byLabel;
  if (!id) return { refused: `There is no work type called ${wanted}. Nothing was changed.` };
  return { target: id, label: matterTypeLabel(id, custom) };
}

function save(fields: Omit<TerminalOnlyMark, "signature">, eventText: string): void {
  saveTerminalOnlyMarkRow(fields.enterpriseId, fields.kind, fields.target, JSON.stringify({ ...fields, signature: sign(fields) }));
  broadcastEvent("governance.terminal-only-mark", "info", eventText);
}

/**
 * Marks a Function or work type "sign off at the terminal only", at once.
 * The owner only; at the terminal the trusted host counts as the owner.
 *
 * SIDE EFFECT: Writes one signed mark and an Event.
 */
export function markTerminalOnly(input: { readonly enterpriseId: string; readonly kind: TerminalOnlyMarkKind; readonly target: string; readonly actor: Actor; readonly as?: string; readonly now?: number }): Outcome | Refusal {
  if (refuseUnlessOwner(input.actor, input.enterpriseId, "mark work to be signed off at the terminal only")) {
    return { refused: "Only the owner can mark work to be signed off at the terminal only. Nothing was changed." };
  }
  const resolved = resolveTarget(input.enterpriseId, input.kind, input.target);
  if ("refused" in resolved) return resolved;
  const standing = getTerminalOnlyStanding(input.enterpriseId, input.kind, resolved.target);
  if (standing.state === "verified" && standing.on) return { refused: `${resolved.label} work is already signed off at the terminal only. Nothing was changed.` };
  const by = input.actor?.displayName ?? input.as?.trim() ?? "the terminal";
  const now = input.now ?? Date.now();
  save({
    enterpriseId: input.enterpriseId, kind: input.kind, target: resolved.target, on: true,
    changedBy: by, ...(input.actor?.userId ? { changedByUserId: input.actor.userId } : {}), at: now,
  }, `${by}: from now on ${resolved.label} work is signed off at the terminal only.`);
  return { message: `From now on ${resolved.label} work is signed off at the terminal only. A person signs it off here, at the Arturo computer. No sign-off link is sent for it, and no AI worker can accept it.` };
}

/**
 * Removes the mark. The owner, signed in, with a typed reason; signed and
 * recorded as an Event. Takes effect at once.
 *
 * SIDE EFFECT: Writes one signed mark and an Event.
 */
export function removeTerminalOnlyMark(input: { readonly enterpriseId: string; readonly kind: TerminalOnlyMarkKind; readonly target: string; readonly actor: Actor; readonly reason: string; readonly now?: number }): Outcome | Refusal {
  if (refuseUnlessOwner(input.actor, input.enterpriseId, "remove the terminal-only mark", "refused")) {
    return { refused: "Only the owner, signed in, can remove the terminal-only mark. Nothing was changed." };
  }
  const reason = input.reason.trim();
  if (!reason || YES_ONLY.has(reason.toLowerCase())) return { refused: "Say why, in your own words, not only yes. Nothing was changed." };
  if (reason.length > MAX_CHANGE_REASON_LENGTH) return { refused: `Keep the reason under ${MAX_CHANGE_REASON_LENGTH} characters. Nothing was changed.` };
  const resolved = resolveTarget(input.enterpriseId, input.kind, input.target);
  if ("refused" in resolved) return resolved;
  const standing = getTerminalOnlyStanding(input.enterpriseId, input.kind, resolved.target);
  if (standing.state === "none" || (standing.state === "verified" && !standing.on)) return { refused: `${resolved.label} work is not marked. Nothing was changed.` };
  const now = input.now ?? Date.now();
  save({
    enterpriseId: input.enterpriseId, kind: input.kind, target: resolved.target, on: false,
    changedBy: input.actor!.displayName, changedByUserId: input.actor!.userId, at: now, reason,
  }, `${input.actor!.displayName} removed the terminal-only mark from ${resolved.label} work. Reason: ${reason}`);
  return { message: `${resolved.label} work is no longer marked "sign off at the terminal only". The other rules still apply.` };
}

/** Every mark at a business, in words. SIDE EFFECT: Reads marks. */
export function describeTerminalOnlyMarks(enterpriseId: string): string[] {
  const custom = getPracticeSetting(enterpriseId).customMatterTypes;
  return listTerminalOnlyMarkRows(enterpriseId).flatMap(({ kind, target }) => {
    const standing = getTerminalOnlyStanding(enterpriseId, kind, target);
    if (!standing.on) return [];
    const label = kind === "function" ? getBusinessFunctionDefinition(target)?.label ?? target : matterTypeLabel(target, custom);
    return [standing.state === "unverified"
      ? `${label} work: the mark could not be checked, so it counts as signed off at the terminal only.`
      : `${label} work: signed off at the terminal only.`];
  });
}

/** SIDE EFFECT: Deletes every mark (tests and /reset). */
export function clearTerminalOnlyMarks(): void {
  clearPersistedTerminalOnlyMarks();
}

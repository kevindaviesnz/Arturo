/**
 * The "keep signed records" setting, and a legal hold on the same setting
 * (reset brief final, story 5; Anthony). General: the same rules for every
 * business.
 *
 * - Switching it on, or recording a legal hold, is a tightening: owner only,
 *   takes effect at once, a signed record and an Event.
 * - Switching it off, or lifting a hold, is a loosening, by the agreed
 *   pattern: owner only, a typed reason, a signed record and an Event, an
 *   email notice that must be accepted first, a 12-hour wait, and Cancel by
 *   anyone who can sign off, which stops the change.
 * - While it is on for any business, /reset refuses "no copy". While a hold
 *   is recorded for any business, /reset always refuses.
 * - An unverified record counts as on, with a hold (fail closed).
 *
 * Arturo does not calculate retention periods; when one starts is the
 * owner's judgement (Anthony).
 *
 * SIDE EFFECT: Reads and writes the runtime database; may send a notice.
 */

import crypto from "node:crypto";

import { formatNzTime } from "../core/nzTime";
import { getEnterprise, listEnterprises } from "../enterprise/enterpriseStore";
import { maySignOff, refuseUnlessOwner, type Account } from "../identity/companySignIn";
import { sendClaimOnceMail } from "../offterminal/claimOnceEmail";
import { KEEP_SIGNED_RECORDS_LOOSENING_HOURS, WEB_SEARCH_REASON_MAX_CHARS } from "../runtime/chainLimits";
import { broadcastEvent } from "../runtime/runtimeEventPublisher";
import { getLocalApprovalSigningSecret } from "../runtime/runtimeSecrets";
import {
  clearPersistedKeepSignedRecords,
  loadKeepSignedRecordsRow,
  saveKeepSignedRecordsRow,
} from "../storage/keepSignedRecordsRepository";

export type KeepChange = "keep-off" | "lift-hold";

export type PendingKeepChange = {
  readonly change: KeepChange;
  readonly reason: string;
  readonly notifyTo: string;
  readonly requestedBy: string;
  readonly requestedByUserId?: string;
  readonly requestedAt: number;
  readonly effectiveAt: number;
};

export type KeepSignedRecordsSetting = {
  readonly enterpriseId: string;
  readonly keep: boolean;
  readonly legalHold: boolean;
  readonly holdNote?: string;
  readonly version: number;
  readonly changedBy: string;
  readonly changedByUserId?: string;
  readonly at: number;
  readonly reason?: string;
  readonly pending?: PendingKeepChange;
  readonly signature: string;
};

export type KeepStanding = {
  readonly keep: boolean;
  readonly legalHold: boolean;
  readonly state: "none" | "verified" | "unverified";
  readonly setting?: KeepSignedRecordsSetting;
};

type Refusal = { readonly refused: string };
type Outcome = { readonly message: string };

const YES_ONLY = new Set(["y", "yes", "ok", "okay"]);

/** PURE. */
function payloadOf(setting: Omit<KeepSignedRecordsSetting, "signature">): string {
  return JSON.stringify({
    purpose: "keep-signed-records",
    enterpriseId: setting.enterpriseId,
    keep: setting.keep,
    legalHold: setting.legalHold,
    holdNote: setting.holdNote ?? null,
    version: setting.version,
    changedBy: setting.changedBy,
    changedByUserId: setting.changedByUserId ?? null,
    at: setting.at,
    reason: setting.reason ?? null,
    pending: setting.pending ?? null,
  });
}

/** SIDE EFFECT: Reads the signing secret. */
function sign(setting: Omit<KeepSignedRecordsSetting, "signature">): string {
  return crypto.createHmac("sha256", getLocalApprovalSigningSecret()).update(payloadOf(setting)).digest("hex");
}

/** The loosening wait in milliseconds. PURE. */
export function keepLooseningWaitMs(): number {
  return KEEP_SIGNED_RECORDS_LOOSENING_HOURS * 60 * 60 * 1000;
}

/**
 * The effective setting at `now`. A pending loosening counts once its wait
 * has passed. Unverified counts as on, with a hold.
 *
 * SIDE EFFECT: Reads the setting and the signing secret.
 */
export function getKeepStanding(enterpriseId: string, now = Date.now()): KeepStanding {
  const text = loadKeepSignedRecordsRow(enterpriseId);
  if (text === undefined) return { keep: false, legalHold: false, state: "none" };
  try {
    const setting = JSON.parse(text) as KeepSignedRecordsSetting;
    const { signature, ...rest } = setting;
    const expected = Buffer.from(sign(rest));
    const actual = Buffer.from(String(signature ?? ""));
    if (setting.enterpriseId === enterpriseId && expected.length === actual.length && crypto.timingSafeEqual(expected, actual)) {
      const due = setting.pending && setting.pending.effectiveAt <= now ? setting.pending.change : undefined;
      return {
        keep: setting.keep && due !== "keep-off",
        legalHold: setting.legalHold && due !== "lift-hold",
        state: "verified",
        setting,
      };
    }
  } catch {
    // Unreadable: fail closed below.
  }
  return { keep: true, legalHold: true, state: "unverified" };
}

/** The first business whose signed records must be kept, if any. SIDE EFFECT: Reads settings. */
export function businessKeepingSignedRecords(now = Date.now()): string | undefined {
  return listEnterprises().find((business) => getKeepStanding(business.id, now).keep)?.name;
}

/** The first business with a legal hold, if any. SIDE EFFECT: Reads settings. */
export function businessUnderLegalHold(now = Date.now()): string | undefined {
  return listEnterprises().find((business) => getKeepStanding(business.id, now).legalHold)?.name;
}

/** SIDE EFFECT: Signs and writes one setting, and records the Event. */
function saveSigned(setting: Omit<KeepSignedRecordsSetting, "signature">, eventText: string): KeepSignedRecordsSetting {
  const signed = { ...setting, signature: sign(setting) };
  saveKeepSignedRecordsRow(setting.enterpriseId, JSON.stringify(signed));
  broadcastEvent("records.keep-signed-records", "info", eventText);
  return signed;
}

function ownerRefusal(actor: Account | undefined, enterpriseId: string, doing: string): string | undefined {
  // A signed-in owner only: never the trusted-host branch.
  return refuseUnlessOwner(actor, enterpriseId, doing, "refused") ? `Only the owner can ${doing}.` : undefined;
}

function reasonRefusal(reason: string | undefined): string | undefined {
  const trimmed = (reason ?? "").trim();
  if (!trimmed || YES_ONLY.has(trimmed.toLowerCase())) return "Say why, in your own words, not only yes.";
  if (trimmed.length > WEB_SEARCH_REASON_MAX_CHARS) return `Keep the reason under ${WEB_SEARCH_REASON_MAX_CHARS} characters.`;
  return undefined;
}

function nameOf(enterpriseId: string): string {
  return getEnterprise(enterpriseId)?.name ?? "this business";
}

/** The settled fields after any pending change that has come due. PURE. */
function settled(standing: KeepStanding): { keep: boolean; legalHold: boolean; holdNote?: string; version: number } {
  return {
    keep: standing.keep,
    legalHold: standing.legalHold,
    ...(standing.legalHold && standing.setting?.holdNote ? { holdNote: standing.setting.holdNote } : {}),
    version: standing.setting?.version ?? 0,
  };
}

/**
 * Switches "keep signed records" on, or records a legal hold, at once.
 * A tightening, so there is no wait. Owner only.
 *
 * SIDE EFFECT: Writes the signed setting and an Event.
 */
export function tightenKeepSignedRecords(input: {
  readonly enterpriseId: string;
  readonly what: "keep-on" | "legal-hold";
  readonly actor: Account | undefined;
  readonly note?: string;
  readonly now?: number;
}): Outcome | Refusal {
  const doing = input.what === "keep-on" ? "switch on keeping signed records" : "record a legal hold";
  const refused = ownerRefusal(input.actor, input.enterpriseId, doing);
  if (refused) return { refused };
  if (input.what === "legal-hold") {
    const problem = reasonRefusal(input.note);
    if (problem) return { refused: problem };
  }
  const now = input.now ?? Date.now();
  const standing = getKeepStanding(input.enterpriseId, now);
  if (standing.state === "unverified") return { refused: "The setting could not be checked, so it counts as on with a hold. Nothing was changed." };
  const base = settled(standing);
  const name = nameOf(input.enterpriseId);
  const next = {
    enterpriseId: input.enterpriseId,
    keep: input.what === "keep-on" ? true : base.keep,
    legalHold: input.what === "legal-hold" ? true : base.legalHold,
    ...(input.what === "legal-hold" ? { holdNote: input.note!.trim() } : base.holdNote ? { holdNote: base.holdNote } : {}),
    version: base.version + 1,
    changedBy: input.actor!.displayName,
    changedByUserId: input.actor!.userId,
    at: now,
    ...(input.what === "legal-hold" ? { reason: input.note!.trim() } : {}),
  };
  const message = input.what === "keep-on"
    ? `Signed records at ${name} are now kept. /reset will not run without a checked copy.`
    : `A legal hold is recorded at ${name}. /reset will not run while it is in place.`;
  saveSigned(next, `${input.actor!.displayName}: ${message}`);
  return { message };
}

/**
 * Starts a loosening: switching "keep signed records" off, or lifting a
 * legal hold. The notice must be accepted first; otherwise nothing changes.
 * The change takes effect after the 12-hour wait unless cancelled.
 *
 * SIDE EFFECT: Sends a notice; writes the signed setting and an Event.
 */
export async function requestKeepLoosening(input: {
  readonly enterpriseId: string;
  readonly change: KeepChange;
  readonly actor: Account | undefined;
  readonly reason: string;
  readonly notifyTo: string;
  readonly now?: number;
}): Promise<Outcome | Refusal> {
  const doing = input.change === "keep-off" ? "switch off keeping signed records" : "lift a legal hold";
  const refused = ownerRefusal(input.actor, input.enterpriseId, doing);
  if (refused) return { refused };
  const problem = reasonRefusal(input.reason);
  if (problem) return { refused: problem };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(input.notifyTo.trim())) return { refused: "Say who should get the notice, as an email address." };
  const now = input.now ?? Date.now();
  const standing = getKeepStanding(input.enterpriseId, now);
  if (standing.state !== "verified" || !standing.setting) return { refused: standing.state === "none" ? "Nothing to switch off: signed records are not set to be kept here." : "The setting could not be checked, so nothing was changed." };
  if (input.change === "keep-off" && !standing.keep) return { refused: "Signed records are not set to be kept here." };
  if (input.change === "lift-hold" && !standing.legalHold) return { refused: "There is no legal hold here." };
  if (standing.setting.pending && standing.setting.pending.effectiveAt > now) {
    return { refused: `A change is already waiting, until ${formatNzTime(standing.setting.pending.effectiveAt)}. Cancel it first.` };
  }
  const effectiveAt = now + keepLooseningWaitMs();
  const name = nameOf(input.enterpriseId);
  const what = input.change === "keep-off" ? "Keeping signed records will be switched off" : "The legal hold will be lifted";
  const text = `${what} at ${name} at ${formatNzTime(effectiveAt)}. Anyone who can sign off may cancel it at the Arturo computer.`;
  const sent = await sendClaimOnceMail({ to: input.notifyTo.trim(), subject: `${what} at ${name}`, text });
  if (sent !== "accepted") return { refused: "The notice could not be sent, so nothing was changed." };
  const base = settled(standing);
  saveSigned({
    enterpriseId: input.enterpriseId,
    keep: base.keep,
    legalHold: base.legalHold,
    ...(base.holdNote ? { holdNote: base.holdNote } : {}),
    version: base.version + 1,
    changedBy: standing.setting.changedBy,
    ...(standing.setting.changedByUserId ? { changedByUserId: standing.setting.changedByUserId } : {}),
    at: standing.setting.at,
    ...(standing.setting.reason ? { reason: standing.setting.reason } : {}),
    pending: {
      change: input.change,
      reason: input.reason.trim(),
      notifyTo: input.notifyTo.trim(),
      requestedBy: input.actor!.displayName,
      requestedByUserId: input.actor!.userId,
      requestedAt: now,
      effectiveAt,
    },
  }, `${input.actor!.displayName}: ${text} Reason: ${input.reason.trim()}`);
  return { message: text };
}

/**
 * Cancels a waiting loosening. Anyone who can sign off may, at the terminal,
 * as with the off-terminal switch-on (a tightening needs no sign-in).
 *
 * SIDE EFFECT: Writes the signed setting and an Event.
 */
export function cancelKeepLoosening(input: { readonly enterpriseId: string; readonly as: string; readonly now?: number }): Outcome | Refusal {
  const now = input.now ?? Date.now();
  if (!maySignOff(input.enterpriseId, input.as)) return { refused: "Only someone who can sign off may cancel this." };
  const standing = getKeepStanding(input.enterpriseId, now);
  const pending = standing.setting?.pending;
  if (standing.state !== "verified" || !standing.setting || !pending || pending.effectiveAt <= now) return { refused: "No change is waiting." };
  const { pending: _dropped, signature: _signature, ...rest } = standing.setting;
  saveSigned({ ...rest, version: rest.version + 1 }, `${input.as} cancelled the waiting change at ${nameOf(input.enterpriseId)}.`);
  return { message: "The change was cancelled. Nothing was loosened." };
}

/** A plain description of the setting, for status. SIDE EFFECT: Reads the setting. */
export function describeKeepSignedRecords(enterpriseId: string, now = Date.now()): string {
  const standing = getKeepStanding(enterpriseId, now);
  const name = nameOf(enterpriseId);
  if (standing.state === "unverified") return `${name}: the setting could not be checked, so it counts as on, with a legal hold.`;
  const lines = [
    `${name}: signed records ${standing.keep ? "are kept (a checked copy is needed before /reset)" : "are not set to be kept"}.`,
    standing.legalHold ? `A legal hold is recorded${standing.setting?.holdNote ? `: ${standing.setting.holdNote}` : ""}. /reset will not run.` : "No legal hold.",
  ];
  const pending = standing.setting?.pending;
  if (pending && pending.effectiveAt > now) {
    lines.push(`Waiting: ${pending.change === "keep-off" ? "switching off" : "lifting the hold"} at ${formatNzTime(pending.effectiveAt)}, asked by ${pending.requestedBy}.`);
  }
  return lines.join("\n");
}

/** SIDE EFFECT: Deletes every setting (tests and /reset). */
export function clearKeepSignedRecords(): void {
  clearPersistedKeepSignedRecords();
}

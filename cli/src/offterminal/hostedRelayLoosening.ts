/**
 * Switching on a hosted relay for off-terminal sign-off is a loosening
 * (THREAT_MODEL item 28; Grace's phone-route item; Kevin 1 Dec 2026 11:15).
 * It uses the same pattern as a change of owner:
 *
 *   - request: the current owner signs in at the terminal, with a typed
 *     reason and an email address for the notice. The notice must be
 *     accepted before anything is written, and it warns what a relay can
 *     still see (timing, sizes, that a link was used, and the subdomain
 *     certificate risk);
 *   - the 12-hour wait (HOSTED_RELAY_LOOSENING_HOURS), during which anyone
 *     who can sign off may cancel it;
 *   - after the wait it is in effect, with no separate complete step.
 *
 * The env flags (ARTURO_SIGN_OFF_ROUTE=hosted-relay and
 * ARTURO_SIGN_OFF_RELAY_TLS=passthrough) still have to be set, and
 * end-to-end encryption is still required. With the env set but no
 * completed loosening, Arturo refuses to start off-terminal sign-off
 * through a relay. Turning the relay off is immediate. Defaults never
 * loosen (item 35): no flag or environment variable shortens the wait or
 * turns this on by itself.
 *
 * Every step is first written, and read back, as a file outside the data
 * folder, so the record survives /reset. The working copy in the database
 * is signed; one that does not verify blocks the relay (fail closed).
 *
 * SIDE EFFECT: Reads and writes the runtime database and files outside the
 * data folder; may send a notice.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { formatNzTime, formatNzTimeThenDay } from "../core/nzTime";
import { getEnterprise, listEnterprises } from "../enterprise/enterpriseStore";
import { emailProblem, maySignOff, ownerOnSignInRecord, refuseUnlessOwner, type Account } from "../identity/companySignIn";
import { resetStamp, resolveResetPaths, refuseOutsideDirectory } from "../reset/resetPaths";
import { HOSTED_RELAY_LOOSENING_HOURS, WEB_SEARCH_REASON_MAX_CHARS } from "../runtime/chainLimits";
import { broadcastEvent } from "../runtime/runtimeEventPublisher";
import { getLocalApprovalSigningSecret } from "../runtime/runtimeSecrets";
import { writePrivateFileAtomic } from "../storage/atomicFile";
import { clearPersistedHostedRelayLoosening, loadHostedRelayLooseningRow, saveHostedRelayLooseningRow } from "../storage/hostedRelayLooseningRepository";
import { HOSTED_RELAY_WARNING } from "./signOffRoute";
import { sendClaimOnceMail } from "./claimOnceEmail";

export type HostedRelayState = "waiting" | "cancelled" | "on" | "off";

export type HostedRelayLoosening = {
  readonly enterpriseId: string;
  readonly requestedBy: string;
  readonly requestedByUserId: string;
  readonly reason: string;
  readonly notifyTo: string;
  readonly requestedAt: number;
  readonly effectiveAt: number;
  readonly state: HostedRelayState;
  readonly closedBy?: string;
  readonly closedAt?: number;
  readonly version: number;
  readonly signature: string;
};

export type HostedRelayStanding =
  | { readonly state: "none" }
  | { readonly state: "unverified" }
  | { readonly state: "verified"; readonly change: HostedRelayLoosening };

type Refusal = { readonly refused: string };
type Outcome = { readonly message: string };

const YES_ONLY = new Set(["y", "yes", "ok", "okay"]);
const NOTHING = "Nothing was changed.";

export const HOSTED_RELAY_LOOSENING_REFUSAL =
  "A hosted relay is not on: the owner has to switch it on with a typed reason, a notice and a 12-hour wait (/off-terminal relay-on). With only the environment set, no off-terminal sign-off goes through a relay. Nothing was started.";

/** The wait in milliseconds. PURE. */
export function hostedRelayWaitMs(): number {
  return HOSTED_RELAY_LOOSENING_HOURS * 60 * 60 * 1000;
}

/** PURE apart from reading the signing secret. */
function sign(fields: Omit<HostedRelayLoosening, "signature">): string {
  const payload = JSON.stringify({
    purpose: "hosted-relay-loosening",
    enterpriseId: fields.enterpriseId,
    requestedBy: fields.requestedBy,
    requestedByUserId: fields.requestedByUserId,
    reason: fields.reason,
    notifyTo: fields.notifyTo,
    requestedAt: fields.requestedAt,
    effectiveAt: fields.effectiveAt,
    state: fields.state,
    closedBy: fields.closedBy ?? null,
    closedAt: fields.closedAt ?? null,
    version: fields.version,
  });
  return crypto.createHmac("sha256", getLocalApprovalSigningSecret()).update(payload).digest("hex");
}

/** The business's latest hosted-relay loosening, verified. SIDE EFFECT: Reads the database and the signing secret. */
export function getHostedRelayLoosening(enterpriseId: string): HostedRelayStanding {
  const text = loadHostedRelayLooseningRow(enterpriseId);
  if (text === undefined) return { state: "none" };
  try {
    const change = JSON.parse(text) as HostedRelayLoosening;
    const { signature, ...rest } = change;
    const expected = Buffer.from(sign(rest));
    const actual = Buffer.from(String(signature ?? ""));
    if (change.enterpriseId === enterpriseId && expected.length === actual.length && crypto.timingSafeEqual(expected, actual)) {
      return { state: "verified", change };
    }
  } catch {
    // Unreadable: fails closed below.
  }
  return { state: "unverified" };
}

/**
 * Whether a completed loosening is in effect at this business: a waiting
 * request whose wait has elapsed, or an explicit on record. Unverified
 * records do not count (fail closed).
 *
 * SIDE EFFECT: Reads the database and the signing secret.
 */
export function isHostedRelayLooseningComplete(enterpriseId: string, now = Date.now()): boolean {
  const standing = getHostedRelayLoosening(enterpriseId);
  if (standing.state !== "verified") return false;
  if (standing.change.state === "on") return true;
  if (standing.change.state !== "waiting") return false;
  return standing.change.effectiveAt <= now;
}

/**
 * Whether any business here has a completed hosted-relay loosening.
 *
 * SIDE EFFECT: Reads businesses and their loosening records.
 */
export function isHostedRelayLooseningCompleteAnywhere(now = Date.now()): boolean {
  return listEnterprises().some((enterprise) => isHostedRelayLooseningComplete(enterprise.id, now));
}

/** Where the records that outlive /reset go. SIDE EFFECT: Reads the environment. */
export function hostedRelayRecordDirectory(): string {
  return path.join(resolveResetPaths().outsideDirectory, "hosted relay");
}

/** Why the record folder can't be used, or undefined. SIDE EFFECT: Reads the environment and the file system. */
function refuseRecordFolder(): string | undefined {
  const paths = resolveResetPaths();
  const outside = refuseOutsideDirectory(hostedRelayRecordDirectory(), paths.dataDirectory, paths.databaseFile);
  return outside ? `${outside} The record of a hosted-relay loosening must outlive /reset. ${NOTHING}` : undefined;
}

/**
 * Writes one step's record outside the data folder and reads it back. The
 * caller changes nothing if this refuses.
 *
 * SIDE EFFECT: Writes one file.
 */
function writeHostedRelayRecord(step: "requested" | "cancelled" | "on" | "off", change: Omit<HostedRelayLoosening, "signature">, at: number): Refusal | undefined {
  const folderProblem = refuseRecordFolder();
  if (folderProblem) return { refused: folderProblem };
  const record = {
    kind: "arturo-hosted-relay-loosening-record",
    version: 1,
    step,
    business: getEnterprise(change.enterpriseId)?.name ?? change.enterpriseId,
    enterpriseId: change.enterpriseId,
    requestedBy: change.requestedBy,
    reason: change.reason,
    notifyTo: change.notifyTo,
    requestedAtNz: formatNzTime(change.requestedAt),
    effectiveAtNz: formatNzTime(change.effectiveAt),
    ...(change.closedBy ? { by: change.closedBy } : {}),
    atNz: formatNzTime(at),
    at,
  };
  const filePath = path.join(hostedRelayRecordDirectory(), `${resetStamp(at)} ${step} ${change.enterpriseId} ${crypto.randomBytes(3).toString("hex")}.json`);
  const text = `${JSON.stringify(record, null, 2)}\n`;
  try {
    writePrivateFileAtomic(filePath, text);
    if (fs.readFileSync(filePath, "utf8") !== text) return { refused: `The record of the hosted-relay loosening did not read back as written. ${NOTHING}` };
  } catch (error) {
    return { refused: `The record of the hosted-relay loosening could not be written (${error instanceof Error ? error.message : String(error)}). ${NOTHING}` };
  }
  return undefined;
}

/** SIDE EFFECT: Writes the signed working copy and an Event. */
function saveChange(fields: Omit<HostedRelayLoosening, "signature">, eventText: string): HostedRelayLoosening {
  const signed = { ...fields, signature: sign(fields) };
  saveHostedRelayLooseningRow(fields.enterpriseId, JSON.stringify(signed));
  broadcastEvent("offterminal.hosted-relay", "warn", eventText);
  return signed;
}

/** PURE. */
function reasonProblem(reason: string): string | undefined {
  const trimmed = reason.trim();
  if (!trimmed || YES_ONLY.has(trimmed.toLowerCase())) return "Say why, in your own words, not only yes.";
  if (trimmed.length > WEB_SEARCH_REASON_MAX_CHARS) return `Keep the reason under ${WEB_SEARCH_REASON_MAX_CHARS} characters.`;
  return undefined;
}

/**
 * Starts a hosted-relay loosening. Only the owner on the sign-in record,
 * signed in, may do this. The notice is sent and accepted before anything
 * is written.
 *
 * SIDE EFFECT: May send a notice and write a file and the working copy.
 */
export async function requestHostedRelayLoosening(input: {
  readonly enterpriseId: string;
  readonly actor: Account | undefined;
  readonly reason: string;
  readonly notifyTo: string;
  readonly now?: number;
}): Promise<Outcome | Refusal> {
  const enterprise = getEnterprise(input.enterpriseId);
  if (!enterprise) return { refused: `That business was not found. ${NOTHING}` };
  const current = ownerOnSignInRecord(enterprise.id);
  if (!current) return { refused: `${enterprise.name} has no owner who can sign in yet. The owner sets a password with /owner-password first. ${NOTHING}` };
  if (refuseUnlessOwner(input.actor, enterprise.id, "switch a hosted relay on", "refused") || input.actor!.userId !== current.userId) {
    return { refused: `Only the owner of ${enterprise.name}, signed in, can switch a hosted relay on. ${NOTHING}` };
  }
  const problem = reasonProblem(input.reason) ?? emailProblem(input.notifyTo);
  if (problem) return { refused: `${problem} ${NOTHING}` };
  const now = input.now ?? Date.now();
  if (isHostedRelayLooseningComplete(enterprise.id, now)) {
    return { refused: `A hosted relay is already on at ${enterprise.name}. ${NOTHING}` };
  }
  const standing = getHostedRelayLoosening(enterprise.id);
  if (standing.state === "unverified") return { refused: `The last hosted-relay loosening could not be checked, so a new one cannot start. ${NOTHING}` };
  if (standing.state === "verified" && standing.change.state === "waiting" && standing.change.effectiveAt > now) {
    return { refused: `A hosted-relay loosening is already waiting (from ${formatNzTimeThenDay(standing.change.effectiveAt)}). Cancel it first. ${NOTHING}` };
  }
  const folderProblem = refuseRecordFolder();
  if (folderProblem) return { refused: folderProblem };
  const effectiveAt = now + hostedRelayWaitMs();
  const when = `A hosted relay can be used from ${formatNzTimeThenDay(effectiveAt)} unless someone cancels.`;
  const sent = await sendClaimOnceMail({
    to: input.notifyTo.trim(),
    subject: `${enterprise.name}: ${current.name} asked to switch on a hosted relay`,
    text: [
      `${current.name} asked to switch on a hosted relay for off-terminal sign-off at ${enterprise.name}. Reason: ${input.reason.trim()}`,
      "",
      when,
      "Until then off-terminal sign-off, if it is on, still goes through your own tunnel.",
      "Anyone who can sign off may cancel it at the Arturo computer with /off-terminal relay-cancel.",
      "",
      "A hosted relay must pass TLS through unopened, so it cannot read drafts, results, sign-off bundles or decisions. It can still see timing, sizes, and that a link was used.",
      HOSTED_RELAY_WARNING,
    ].join("\n"),
  });
  if (sent !== "accepted") return { refused: `The notice could not be sent, so ${NOTHING.toLowerCase()}` };
  const fields: Omit<HostedRelayLoosening, "signature"> = {
    enterpriseId: enterprise.id,
    requestedBy: current.worker,
    requestedByUserId: current.userId,
    reason: input.reason.trim(),
    notifyTo: input.notifyTo.trim(),
    requestedAt: now,
    effectiveAt,
    state: "waiting",
    version: (standing.state === "verified" ? standing.change.version : 0) + 1,
  };
  const written = writeHostedRelayRecord("requested", fields, now);
  if (written) return written;
  saveChange(fields, `${current.name} asked to switch on a hosted relay at ${enterprise.name}. ${when} Reason: ${fields.reason}`);
  return { message: `${when} Until then no off-terminal sign-off goes through a relay. A notice went to ${fields.notifyTo}.` };
}

/** Cancels a waiting loosening. Anyone who can sign off. SIDE EFFECT: Writes a file, the working copy and an Event. */
export function cancelHostedRelayLoosening(input: { readonly enterpriseId: string; readonly as: string; readonly now?: number }): Outcome | Refusal {
  const enterprise = getEnterprise(input.enterpriseId);
  if (!enterprise) return { refused: `That business was not found. ${NOTHING}` };
  if (!maySignOff(enterprise.id, input.as)) return { refused: `Only someone who can sign off may cancel this. ${NOTHING}` };
  const now = input.now ?? Date.now();
  if (isHostedRelayLooseningComplete(enterprise.id, now)) {
    return { refused: `A hosted relay is already on. The owner can turn it off with /off-terminal relay-off. ${NOTHING}` };
  }
  const standing = getHostedRelayLoosening(enterprise.id);
  if (standing.state === "unverified") return { refused: `The last hosted-relay loosening could not be checked, so it cannot be cancelled. ${NOTHING}` };
  if (standing.state !== "verified" || standing.change.state !== "waiting") {
    return { refused: `A hosted-relay loosening is not waiting to take effect. ${NOTHING}` };
  }
  const fields: Omit<HostedRelayLoosening, "signature"> = { ...standing.change, state: "cancelled", closedBy: input.as, closedAt: now, version: standing.change.version + 1 };
  const written = writeHostedRelayRecord("cancelled", fields, now);
  if (written) return written;
  saveChange(fields, `${input.as} cancelled the hosted-relay loosening at ${enterprise.name}.`);
  return { message: "The hosted-relay loosening was cancelled. No off-terminal sign-off goes through a relay." };
}

/**
 * Turns a hosted relay off at once (a tightening). Owner only, signed in.
 *
 * SIDE EFFECT: Writes a file and the working copy.
 */
export function turnHostedRelayOff(input: { readonly enterpriseId: string; readonly actor: Account | undefined; readonly now?: number }): Outcome | Refusal {
  const enterprise = getEnterprise(input.enterpriseId);
  if (!enterprise) return { refused: `That business was not found. ${NOTHING}` };
  const current = ownerOnSignInRecord(enterprise.id);
  if (!current) return { refused: `${enterprise.name} has no owner who can sign in yet. ${NOTHING}` };
  if (refuseUnlessOwner(input.actor, enterprise.id, "turn a hosted relay off", "refused") || input.actor!.userId !== current.userId) {
    return { refused: `Only the owner of ${enterprise.name}, signed in, can turn a hosted relay off. ${NOTHING}` };
  }
  const now = input.now ?? Date.now();
  const standing = getHostedRelayLoosening(enterprise.id);
  if (standing.state === "unverified") return { refused: `The last hosted-relay loosening could not be checked, so it cannot be turned off. ${NOTHING}` };
  const previous = standing.state === "verified" ? standing.change : undefined;
  if (!isHostedRelayLooseningComplete(enterprise.id, now) && previous?.state !== "waiting") {
    return { refused: `A hosted relay is not on at ${enterprise.name}. ${NOTHING}` };
  }
  const fields: Omit<HostedRelayLoosening, "signature"> = {
    enterpriseId: enterprise.id,
    requestedBy: previous?.requestedBy ?? current.worker,
    requestedByUserId: previous?.requestedByUserId ?? current.userId,
    reason: previous?.reason ?? "turned off",
    notifyTo: previous?.notifyTo ?? "",
    requestedAt: previous?.requestedAt ?? now,
    effectiveAt: previous?.effectiveAt ?? now,
    state: "off",
    closedBy: current.worker,
    closedAt: now,
    version: (previous?.version ?? 0) + 1,
  };
  const written = writeHostedRelayRecord("off", fields, now);
  if (written) return written;
  saveChange(fields, `${current.name} turned the hosted relay off at ${enterprise.name}.`);
  return { message: "The hosted relay is off. No off-terminal sign-off goes through a relay. Switching it on again needs a new loosening." };
}

/** One or two lines for /off-terminal status. SIDE EFFECT: Reads the record. */
export function formatHostedRelayStatus(enterpriseId: string, now = Date.now()): string {
  const name = getEnterprise(enterpriseId)?.name ?? "this business";
  const standing = getHostedRelayLoosening(enterpriseId);
  if (standing.state === "unverified") {
    return `Hosted relay at ${name}: the last loosening could not be checked, so a relay is refused.`;
  }
  if (isHostedRelayLooseningComplete(enterpriseId, now)) {
    const since = standing.state === "verified" ? ` It took effect at ${formatNzTime(standing.change.effectiveAt)}.` : "";
    return `Hosted relay at ${name}: on, after a completed loosening.${since} End-to-end encryption is still required.`;
  }
  if (standing.state === "verified" && standing.change.state === "waiting") {
    return `Hosted relay at ${name}: waiting to take effect from ${formatNzTimeThenDay(standing.change.effectiveAt)} unless someone cancels.`;
  }
  return `Hosted relay at ${name}: off. Switching it on is a loosening (/off-terminal relay-on).`;
}

/** SIDE EFFECT: Deletes every working copy (tests and /reset). The records outside the data folder stay. */
export function clearHostedRelayLoosening(): void {
  clearPersistedHostedRelayLoosening();
}

/**
 * /keep-signed-records: the "keep signed records" setting and the legal hold
 * that /reset obeys (reset brief final, build step 8).
 *
 * Tightening (on, hold) takes effect at once. Loosening (off, lift-hold) needs
 * the owner, a typed reason, an accepted email notice and the 12-hour wait;
 * anyone who can sign off may cancel during the wait. Every change except
 * status and cancel asks the owner to sign in at the terminal first.
 *
 * SIDE EFFECT: May sign in, send a notice, and write the signed setting.
 */

import { flagValue, resolveEnterprise } from "../clients/clientCommands";
import { type WorkStreamEntry } from "../ui/uiState";
import { startOwnerSignIn } from "../ui/uiOwnerSignIn";
import {
  cancelKeepLoosening,
  describeKeepSignedRecords,
  requestKeepLoosening,
  tightenKeepSignedRecords,
} from "./keepSignedRecords";

export const KEEP_SIGNED_RECORDS_USAGE = [
  "Usage:",
  '  /keep-signed-records status [--enterprise "<business>"]',
  '  /keep-signed-records on [--enterprise "<business>"]',
  '  /keep-signed-records hold --note "<what the hold is for>" [--enterprise "<business>"]',
  '  /keep-signed-records off --reason "<why, in your own words>" --notify-to "<email>" [--enterprise "<business>"]',
  '  /keep-signed-records lift-hold --reason "<why, in your own words>" --notify-to "<email>" [--enterprise "<business>"]',
  '  /keep-signed-records cancel --as "<name>" [--enterprise "<business>"]',
  "on, hold, off and lift-hold ask the owner to sign in first.",
].join("\n");

const LABEL = "Keep signed records";
const entry = (body: string, refused = false): WorkStreamEntry => ({ actor: "Arturo", label: refused ? "Refused" : LABEL, body });
const tidy = (value: string | undefined): string => (value ?? "").trim().replace(/^["']|["']$/g, "");

/** SIDE EFFECT: See the module comment. */
export function runKeepSignedRecordsCommand(args: readonly string[], now = Date.now()): readonly WorkStreamEntry[] {
  const [action = "status", ...rest] = args;
  const enterprise = resolveEnterprise(flagValue(rest, "--enterprise"));
  if ("refused" in enterprise) return [entry(enterprise.refused, true)];
  const enterpriseId = enterprise.id;

  if (action === "status") return [entry(describeKeepSignedRecords(enterpriseId, now))];
  if (action === "cancel") {
    const as = tidy(flagValue(rest, "--as"));
    if (!as) return [entry('Say who is cancelling: --as "<name>".', true)];
    const outcome = cancelKeepLoosening({ enterpriseId, as, now });
    return "refused" in outcome ? [entry(outcome.refused, true)] : [entry(outcome.message)];
  }
  if (action === "on" || action === "hold") {
    const note = tidy(flagValue(rest, "--note"));
    if (action === "hold" && !note) return [entry('Say what the hold is for: --note "<text>". Nothing was changed.', true)];
    return startOwnerSignIn(action === "on" ? "keep signed records" : "record a legal hold", (actor) => {
      const outcome = tightenKeepSignedRecords({ enterpriseId, what: action === "on" ? "keep-on" : "legal-hold", actor, ...(note ? { note } : {}) });
      return "refused" in outcome ? [entry(`${outcome.refused} Nothing was changed.`, true)] : [entry(outcome.message)];
    }, now);
  }
  if (action === "off" || action === "lift-hold") {
    const reason = tidy(flagValue(rest, "--reason"));
    const notifyTo = tidy(flagValue(rest, "--notify-to"));
    if (!reason || !notifyTo) return [entry(`Say why and who gets the notice: --reason "<text>" --notify-to "<email>". Nothing was changed.`, true)];
    return startOwnerSignIn(action === "off" ? "stop keeping signed records" : "lift a legal hold", async (actor) => {
      const outcome = await requestKeepLoosening({ enterpriseId, change: action === "off" ? "keep-off" : "lift-hold", actor, reason, notifyTo });
      return "refused" in outcome ? [entry(`${outcome.refused}${/nothing was changed/i.test(outcome.refused) ? "" : " Nothing was changed."}`, true)] : [entry(outcome.message)];
    }, now);
  }
  return [entry(KEEP_SIGNED_RECORDS_USAGE, true)];
}

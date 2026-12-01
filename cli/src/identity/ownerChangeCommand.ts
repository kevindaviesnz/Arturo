/**
 * /owner-change: handing a business to a new owner (identity fence,
 * THREAT_MODEL item 4). A loosening: the current owner signs in at the
 * terminal and gives a reason and an email address for the notice; after the
 * 12-hour wait the new owner completes it. Anyone who can sign off may cancel
 * during the wait. Status is read-only.
 *
 * SIDE EFFECT: May sign in, send a notice, write records and change the owner.
 */

import { flagValue, resolveEnterprise } from "../clients/clientCommands";
import { type WorkStreamEntry } from "../ui/uiState";
import { startHandoverPassword, startOwnerSignIn } from "../ui/uiOwnerSignIn";
import { cancelOwnerChange, completeOwnerChange, describeOwnerChange, requestOwnerChange } from "./ownerChange";

export const OWNER_CHANGE_USAGE = [
  "Usage:",
  '  /owner-change status [--enterprise "<business>"]',
  '  /owner-change request --to "<new owner>" --reason "<why, in your own words>" --notify-to "<email>" [--enterprise "<business>"]',
  '  /owner-change cancel --as "<name>" [--enterprise "<business>"]',
  '  /owner-change complete --as "<new owner>" [--enterprise "<business>"]',
  "request asks the current owner to sign in first. complete works only after the 12-hour wait, and the new owner then sets their own password.",
].join("\n");

const LABEL = "Change of owner";
const entry = (body: string, refused = false): WorkStreamEntry => ({ actor: "Arturo", label: refused ? "Refused" : LABEL, body });
const tidy = (value: string | undefined): string => (value ?? "").trim().replace(/^["']|["']$/g, "");

/** SIDE EFFECT: See the module comment. */
export function runOwnerChangeCommand(args: readonly string[], now = Date.now()): readonly WorkStreamEntry[] {
  const [action = "status", ...rest] = args;
  const enterprise = resolveEnterprise(flagValue(rest, "--enterprise"));
  if ("refused" in enterprise) return [entry(enterprise.refused, true)];
  const enterpriseId = enterprise.id;

  if (action === "status") return [entry(describeOwnerChange(enterpriseId, now))];
  if (action === "cancel" || action === "complete") {
    const as = tidy(flagValue(rest, "--as"));
    if (!as) return [entry(`Say who is ${action === "cancel" ? "cancelling" : "taking over"}: --as "<name>". Nothing was changed.`, true)];
    if (action === "cancel") {
      const outcome = cancelOwnerChange({ enterpriseId, as, now });
      return "refused" in outcome ? [entry(outcome.refused, true)] : [entry(outcome.message)];
    }
    return startHandoverPassword((password) => {
      const outcome = completeOwnerChange({ enterpriseId, as, password, now });
      return "refused" in outcome ? [entry(outcome.refused, true)] : [entry(outcome.message)];
    }, now);
  }
  if (action === "request") {
    const to = tidy(flagValue(rest, "--to"));
    const reason = tidy(flagValue(rest, "--reason"));
    const notifyTo = tidy(flagValue(rest, "--notify-to"));
    if (!to || !reason || !notifyTo) return [entry('Say who, why and who gets the notice: --to "<new owner>" --reason "<text>" --notify-to "<email>". Nothing was changed.', true)];
    return startOwnerSignIn(`hand ${enterprise.name} to ${to}`, async (actor) => {
      const outcome = await requestOwnerChange({ enterpriseId, actor, to, reason, notifyTo });
      return "refused" in outcome ? [entry(outcome.refused, true)] : [entry(outcome.message)];
    }, now);
  }
  return [entry(OWNER_CHANGE_USAGE, true)];
}

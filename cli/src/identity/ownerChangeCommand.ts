/**
 * /owner-change: handing a business to a new owner (identity fence,
 * THREAT_MODEL item 4), and recovering the same owner's password with a
 * recovery code (item 36). A change of owner is a loosening: the current
 * owner signs in at the terminal and gives a reason and an email address
 * for the notice; after the 12-hour wait the new owner completes it.
 * Recovery uses the same loosening, with the notice going only to the
 * owner's email on record. Anyone who can sign off may cancel during the
 * wait. Status is read-only.
 *
 * SIDE EFFECT: May sign in, send a notice, write records and change the owner or password.
 */

import { flagValue, resolveEnterprise } from "../clients/clientCommands";
import { type WorkStreamEntry } from "../ui/uiState";
import { startHandoverPassword, startOwnerSignIn, startRecoveryCode, startRecoveryComplete } from "../ui/uiOwnerSignIn";
import { cancelOwnerChange, completeOwnerChange, describeOwnerChange, requestOwnerChange } from "./ownerChange";
import { cancelOwnerRecovery, changeOwnerEmail, completeOwnerRecovery, describeOwnerRecovery, requestOwnerRecovery, rotateOwnerRecoveryCode } from "./ownerRecoveryCode";

export const OWNER_CHANGE_USAGE = [
  "Usage:",
  '  /owner-change status [--enterprise "<business>"]',
  '  /owner-change request --to "<new owner>" --reason "<why, in your own words>" --notify-to "<email>" [--enterprise "<business>"]',
  '  /owner-change cancel --as "<name>" [--enterprise "<business>"]',
  '  /owner-change complete --as "<new owner>" [--enterprise "<business>"]',
  '  /owner-change recover --reason "<why, in your own words>" [--enterprise "<business>"]',
  '  /owner-change recover-cancel --as "<name>" [--enterprise "<business>"]',
  '  /owner-change recover-complete [--enterprise "<business>"]',
  '  /owner-change rotate-recovery [--enterprise "<business>"]',
  '  /owner-change email --address "<email>" [--enterprise "<business>"]',
].join("\n");

const LABEL = "Change of owner";
const entry = (body: string, refused = false): WorkStreamEntry => ({ actor: "Arturo", label: refused ? "Refused" : LABEL, body });
const tidy = (value: string | undefined): string => (value ?? "").trim().replace(/^["']|["']$/g, "");

/**
 * Runs one /owner-change command.
 *
 * SIDE EFFECT: May sign in, send a notice, write records and change the owner or password.
 */
export function runOwnerChangeCommand(args: readonly string[], now?: number): readonly WorkStreamEntry[] {
  const [rawAction = "status", ...rest] = args;
  const action = tidy(rawAction).toLowerCase();
  const enterprise = resolveEnterprise(flagValue(rest, "--enterprise"));
  if ("refused" in enterprise) return [entry(enterprise.refused, true)];
  const enterpriseId = enterprise.id;
  const withNow = now !== undefined ? { now } : {};

  if (action === "status") {
    const statusAt = now ?? Date.now();
    return [entry(`${describeOwnerChange(enterpriseId, statusAt)} ${describeOwnerRecovery(enterpriseId, statusAt)}`.trim())];
  }
  if (action === "cancel" || action === "complete") {
    const as = tidy(flagValue(rest, "--as"));
    if (!as) return [entry(`Say who is ${action === "cancel" ? "cancelling" : "taking over"}: --as "<name>". Nothing was changed.`, true)];
    if (action === "cancel") {
      const outcome = cancelOwnerChange({ enterpriseId, as, ...withNow });
      return "refused" in outcome ? [entry(outcome.refused, true)] : [entry(outcome.message)];
    }
    return startHandoverPassword((password) => {
      const outcome = completeOwnerChange({ enterpriseId, as, password, ...withNow });
      return "refused" in outcome ? [entry(outcome.refused, true)] : [entry(outcome.message)];
    }, now);
  }
  if (action === "request") {
    const to = tidy(flagValue(rest, "--to"));
    const reason = tidy(flagValue(rest, "--reason"));
    const notifyTo = tidy(flagValue(rest, "--notify-to"));
    if (!to || !reason || !notifyTo) return [entry('Say who, why and who gets the notice: --to "<new owner>" --reason "<text>" --notify-to "<email>". Nothing was changed.', true)];
    return startOwnerSignIn(`hand ${enterprise.name} to ${to}`, async (actor) => {
      const outcome = await requestOwnerChange({ enterpriseId, actor, to, reason, notifyTo, ...withNow });
      return "refused" in outcome ? [entry(outcome.refused, true)] : [entry(outcome.message)];
    }, now);
  }
  if (action === "recover") {
    const reason = tidy(flagValue(rest, "--reason"));
    if (!reason) return [entry('Say why, in your own words: --reason "<text>". Nothing was changed.', true)];
    return startRecoveryCode((code) => requestOwnerRecovery({ enterpriseId, reason, code, ...withNow }).then((outcome) => "refused" in outcome ? [entry(outcome.refused, true)] : [entry(outcome.message)]), now);
  }
  if (action === "recover-cancel") {
    const as = tidy(flagValue(rest, "--as"));
    if (!as) return [entry('Say who is cancelling: --as "<name>". Nothing was changed.', true)];
    const outcome = cancelOwnerRecovery({ enterpriseId, as, ...withNow });
    return "refused" in outcome ? [entry(outcome.refused, true)] : [entry(outcome.message)];
  }
  if (action === "recover-complete") {
    return startRecoveryComplete((code, password) => completeOwnerRecovery({ enterpriseId, code, password, ...withNow }).then((outcome) => "refused" in outcome ? [entry(outcome.refused, true)] : [entry(outcome.message)]), now);
  }
  if (action === "rotate-recovery") {
    return startOwnerSignIn(`rotate the recovery code for ${enterprise.name}`, (actor) => {
      const outcome = rotateOwnerRecoveryCode({ enterpriseId, actor, ...withNow });
      return "refused" in outcome ? [entry(outcome.refused, true)] : [entry(outcome.message)];
    }, now);
  }
  if (action === "email") {
    const address = tidy(flagValue(rest, "--address"));
    if (!address) return [entry('Say the new address: --address "<email>". Nothing was changed.', true)];
    return startOwnerSignIn(`set the owner's email for ${enterprise.name}`, async (actor) => {
      const outcome = await changeOwnerEmail({ enterpriseId, actor, address, ...withNow });
      return "refused" in outcome ? [entry(outcome.refused, true)] : [entry(outcome.message)];
    }, now);
  }
  return [entry(OWNER_CHANGE_USAGE, true)];
}

/**
 * /off-terminal relay-on, relay-cancel and relay-off: a hosted-relay
 * loosening (THREAT_MODEL item 28). relay-on and relay-off ask the current
 * owner to sign in at the terminal. Anyone who can sign off may cancel
 * during the wait.
 *
 * SIDE EFFECT: May sign in, send a notice, write records and change the route standing.
 */

import { flagValue, resolveEnterprise } from "../clients/clientCommands";
import { type WorkStreamEntry } from "../ui/uiState";
import { startOwnerSignIn } from "../ui/uiOwnerSignIn";
import {
  cancelHostedRelayLoosening,
  requestHostedRelayLoosening,
  turnHostedRelayOff,
} from "./hostedRelayLoosening";

export const HOSTED_RELAY_USAGE = [
  "Usage:",
  '  /off-terminal relay-on --reason "<why, in your own words>" --notify-to "<email>" [--enterprise "<business>"]',
  '  /off-terminal relay-cancel --as "<name>" [--enterprise "<business>"]',
  '  /off-terminal relay-off [--enterprise "<business>"]',
  "relay-on and relay-off ask the current owner to sign in first. A hosted relay also needs ARTURO_SIGN_OFF_ROUTE=hosted-relay and ARTURO_SIGN_OFF_RELAY_TLS=passthrough (end to end). Defaults never loosen: the environment alone does not switch a relay on.",
].join("\n");

const LABEL = "Hosted relay";
const entry = (body: string, refused = false): WorkStreamEntry => ({ actor: "Arturo", label: refused ? "Refused" : LABEL, body });
const tidy = (value: string | undefined): string => (value ?? "").trim().replace(/^["']|["']$/g, "");

/** SIDE EFFECT: See the module comment. */
export function runHostedRelayCommand(args: readonly string[], now = Date.now()): readonly WorkStreamEntry[] {
  const [action = "", ...rest] = args;
  const enterprise = resolveEnterprise(flagValue(rest, "--enterprise") ?? flagValue(args, "--enterprise"));
  if ("refused" in enterprise) return [entry(enterprise.refused, true)];
  const enterpriseId = enterprise.id;

  if (action === "relay-cancel") {
    const as = tidy(flagValue(rest, "--as") ?? flagValue(args, "--as"));
    if (!as) return [entry('Say who is cancelling: --as "<name>". Anyone who can sign off may cancel. Nothing was changed.', true)];
    const outcome = cancelHostedRelayLoosening({ enterpriseId, as, now });
    return "refused" in outcome ? [entry(outcome.refused, true)] : [entry(outcome.message)];
  }
  if (action === "relay-off") {
    return startOwnerSignIn(`turn the hosted relay off at ${enterprise.name}`, (actor) => {
      const outcome = turnHostedRelayOff({ enterpriseId, actor, now });
      return "refused" in outcome ? [entry(outcome.refused, true)] : [entry(outcome.message)];
    }, now);
  }
  if (action === "relay-on") {
    const reason = tidy(flagValue(rest, "--reason") ?? flagValue(args, "--reason"));
    const notifyTo = tidy(flagValue(rest, "--notify-to") ?? flagValue(args, "--notify-to"));
    if (!reason || !notifyTo) return [entry('Say why and who gets the notice: --reason "<text>" --notify-to "<email>". Nothing was changed.\n' + HOSTED_RELAY_USAGE, true)];
    return startOwnerSignIn(`switch on a hosted relay at ${enterprise.name}`, async (actor) => {
      const outcome = await requestHostedRelayLoosening({ enterpriseId, actor, reason, notifyTo, now });
      return "refused" in outcome ? [entry(outcome.refused, true)] : [entry(outcome.message)];
    }, now);
  }
  return [entry(HOSTED_RELAY_USAGE, true)];
}

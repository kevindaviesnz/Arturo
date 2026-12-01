/**
 * /work no-ai <work-id> off --reason "<why>" at the terminal: owner only,
 * through the terminal's owner sign-in (demo 1 Dec 2026, must-fix 3). It was
 * refused at the terminal and sent the owner to the company page, which was
 * removed on 24 Nov 2026, so "no AI" could not be turned off at all.
 *
 * The reason and the work are checked before the sign-in is asked for; the
 * change itself is setWorkNoAi, unchanged, with the signed-in account as
 * the actor, so its owner check and signed change log apply as before.
 *
 * SIDE EFFECT: Opens the owner sign-in; may change one work record.
 */

import { startOwnerSignIn } from "../ui/uiOwnerSignIn";
import type { WorkStreamEntry } from "../ui/uiState";
import { refuseChangeReason, workRefusalText } from "./workRecord";
import { setWorkNoAi } from "./workChanges";
import { getWork } from "./workStore";

const entry = (label: string, body: string): WorkStreamEntry => ({ actor: "Arturo", label, body });

/** The words that are not a flag or a flag's value. PURE. */
function positionalOf(args: readonly string[]): string[] {
  return args.filter((arg, index) => !arg.startsWith("--") && !(index > 0 && ["--reason", "--as", "--enterprise"].includes(args[index - 1]!)));
}

/** Whether these /work args are "no-ai <id> off". PURE. */
export function isWorkNoAiOff(args: readonly string[]): boolean {
  const positional = positionalOf(args);
  return positional[0] === "no-ai" && positional[2] === "off";
}

/** SIDE EFFECT: See the module comment. */
export function runWorkNoAiOff(args: readonly string[], now = Date.now()): readonly WorkStreamEntry[] {
  const positional = positionalOf(args);
  const workId = positional[1] ?? "";
  const reasonIndex = args.indexOf("--reason");
  const reason = reasonIndex === -1 ? undefined : args[reasonIndex + 1];
  const standing = getWork(workId);
  if (standing.state !== "verified") return [entry("Refused", `There is no work called ${workId || "that"} that Arturo can read. Nothing was changed.`)];
  const work = standing.work;
  if (work.noAi !== true) return [entry("Refused", `"No AI" is already off for ${work.name}. Nothing was changed.`)];
  const reasonProblem = refuseChangeReason(reason);
  if (reasonProblem) return [entry("Refused", `${workRefusalText(reasonProblem, "terminal")} Turning "no AI" off needs a typed reason: --reason "<why>". Nothing was changed.`)];
  return startOwnerSignIn('turn "no AI" off', (actor) => {
    if (!actor) return [entry("Refused", 'Only the owner can turn "no AI" off. Nothing was changed.')];
    const outcome = setWorkNoAi({ workId: work.id, noAi: false, actor, reason, now });
    return "refused" in outcome ? [entry("Refused", outcome.refused)] : [entry("Work", outcome.message)];
  }, now);
}

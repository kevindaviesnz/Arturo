/**
 * /sign-off-rule: who may sign off each business function's work, and the
 * owner's grants letting an AI worker accept its results (worker sign-off
 * final, points 4 and 8; stories 6 and 7).
 *
 * person (a tightening) takes effect at once. allow-ai and grant (loosenings)
 * need the owner signed in, a typed reason, an accepted email notice and the
 * 12-hour wait; anyone who can sign off may cancel during the wait. Removing
 * a grant is at once.
 *
 * SIDE EFFECT: May sign in, send a notice, and write signed records.
 */

import { flagValue, resolveEnterprise } from "../clients/clientCommands";
import { startOwnerSignIn } from "../ui/uiOwnerSignIn";
import type { WorkStreamEntry } from "../ui/uiState";
import { listBusinessFunctionDefinitionsByEnterprise } from "./businessFunctionDefinitionStore";
import {
  cancelSignOffRuleLoosening,
  describeSignOffRule,
  listAiSignOffGrants,
  removeAiSignOffGrant,
  requestAiSignOffGrant,
  requestSignOffRuleLoosening,
  tightenSignOffRule,
} from "./signOffRules";
import { formatNzTime } from "../core/nzTime";
import { describeTerminalOnlyMarks, markTerminalOnly, removeTerminalOnlyMark, type TerminalOnlyMarkKind } from "./terminalOnlyMark";

export const SIGN_OFF_RULE_USAGE = [
  "Usage:",
  '  /sign-off-rule status [--function "<business function>"] [--enterprise "<business>"]',
  '  /sign-off-rule person --function "<business function>" --as "<name>"',
  '  /sign-off-rule allow-ai --function "<business function>" --reason "<why, in your own words>" --notify-to "<email>"',
  '  /sign-off-rule cancel --function "<business function>" --as "<name>"',
  '  /sign-off-rule grant --function "<business function>" --worker "<AI worker>" --reason "<why>" --notify-to "<email>"',
  '  /sign-off-rule remove-grant --function "<business function>" --worker "<AI worker>" --as "<name>"',
  '  /sign-off-rule terminal-only (--function "<business function>" | --work-type "<work type>")',
  '  /sign-off-rule remove-terminal-only (--function "<business function>" | --work-type "<work type>") --reason "<why>"',
  "allow-ai, grant and remove-terminal-only ask the owner to sign in first.",
].join("\n");

const LABEL = "Who signs off";
const entry = (body: string, refused = false): WorkStreamEntry => ({ actor: "Arturo", label: refused ? "Refused" : LABEL, body });
const tidy = (value: string | undefined): string => (value ?? "").trim().replace(/^["']|["']$/g, "");
const unchanged = (text: string): string => /nothing was changed/i.test(text) ? text : `${text} Nothing was changed.`;

/** SIDE EFFECT: See the module comment. */
export function runSignOffRuleCommand(args: readonly string[], now = Date.now()): readonly WorkStreamEntry[] {
  const [action = "status", ...rest] = args;
  const enterprise = resolveEnterprise(flagValue(rest, "--enterprise"));
  if ("refused" in enterprise) return [entry(enterprise.refused, true)];
  const functions = listBusinessFunctionDefinitionsByEnterprise(enterprise.id);
  const named = tidy(flagValue(rest, "--function"));
  const definition = named ? functions.find((one) => one.id === named || one.label.toLowerCase() === named.toLowerCase()) : undefined;

  if (action === "terminal-only" || action === "remove-terminal-only") {
    const workType = tidy(flagValue(rest, "--work-type"));
    if (!named === !workType) return [entry(`Say which: --function "<name>" or --work-type "<type>". Nothing was changed.\n${SIGN_OFF_RULE_USAGE}`, true)];
    const kind: TerminalOnlyMarkKind = named ? "function" : "work-type";
    if (named && !definition) return [entry(`There is no business function called ${named}. Nothing was changed.`, true)];
    const target = definition ? definition.id : workType;
    if (action === "terminal-only") {
      const outcome = markTerminalOnly({ enterpriseId: enterprise.id, kind, target, actor: undefined, as: tidy(flagValue(rest, "--as")) || undefined, now });
      return "refused" in outcome ? [entry(outcome.refused, true)] : [entry(outcome.message)];
    }
    const reason = tidy(flagValue(rest, "--reason"));
    if (!reason) return [entry('Say why, in your own words: --reason "<text>". Nothing was changed.', true)];
    return startOwnerSignIn("remove the terminal-only mark", async (actor) => {
      const outcome = removeTerminalOnlyMark({ enterpriseId: enterprise.id, kind, target, actor, reason, now });
      return "refused" in outcome ? [entry(unchanged(outcome.refused), true)] : [entry(outcome.message)];
    }, now);
  }

  if (action === "status") {
    const shown = definition ? [definition] : functions;
    if (!shown.length) return [entry(named ? `There is no business function called ${named}.` : "There are no business functions yet.", Boolean(named))];
    const marks = definition ? [] : describeTerminalOnlyMarks(enterprise.id);
    return [entry([...shown.map((one) => {
      const grants = listAiSignOffGrants(one.id).map(({ grant, verified }) => !grant ? "  A grant could not be read; it does not count." : !verified ? `  ${grant.workerName} (AI worker): grant does not verify; it does not count.` : grant.effectiveAt > now ? `  ${grant.workerName} (AI worker): may accept from ${formatNzTime(grant.effectiveAt)} unless cancelled.` : `  ${grant.workerName} (AI worker): may accept results, granted by ${grant.grantedBy}.`);
      return [`${one.label}: ${describeSignOffRule(one.id, now)}`, ...grants].join("\n");
    }), ...(marks.length ? [["Signed off at the terminal only:", ...marks.map((line) => `  ${line}`)].join("\n")] : [])].join("\n\n"))];
  }
  if (!definition) return [entry(named ? `There is no business function called ${named}. Nothing was changed.` : `Say which business function: --function "<name>".\n${SIGN_OFF_RULE_USAGE}`, true)];
  const functionId = definition.id;

  if (action === "person" || action === "cancel" || action === "remove-grant") {
    const as = tidy(flagValue(rest, "--as"));
    if (!as) return [entry('Say who you are: --as "<name>". Nothing was changed.', true)];
    const outcome = action === "person"
      ? tightenSignOffRule({ functionId, as, now })
      : action === "cancel"
      ? cancelSignOffRuleLoosening({ functionId, as, now })
      : removeAiSignOffGrant({ functionId, workerName: tidy(flagValue(rest, "--worker")), as });
    return "refused" in outcome ? [entry(outcome.refused, true)] : [entry(outcome.message)];
  }
  if (action === "allow-ai" || action === "grant") {
    const reason = tidy(flagValue(rest, "--reason"));
    const notifyTo = tidy(flagValue(rest, "--notify-to"));
    const worker = tidy(flagValue(rest, "--worker"));
    if (!reason || !notifyTo) return [entry('Say why and who gets the notice: --reason "<text>" --notify-to "<email>". Nothing was changed.', true)];
    if (action === "grant" && !worker) return [entry('Say which AI worker: --worker "<name>". Nothing was changed.', true)];
    return startOwnerSignIn(action === "allow-ai" ? "let AI workers accept work" : "let an AI worker accept work", async (actor) => {
      const outcome = action === "allow-ai"
        ? await requestSignOffRuleLoosening({ functionId, actor, reason, notifyTo })
        : await requestAiSignOffGrant({ functionId, workerName: worker, actor, reason, notifyTo });
      return "refused" in outcome ? [entry(unchanged(outcome.refused), true)] : [entry(outcome.message)];
    }, now);
  }
  return [entry(SIGN_OFF_RULE_USAGE, true)];
}

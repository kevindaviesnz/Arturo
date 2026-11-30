/**
 * The sign-off lines at the top of a terminal session, and in /waiting and
 * /overview: the terminal's Home (worker sign-off final, stories 7 and 9).
 *
 * - The quiet session line: "4 results were accepted by AI workers since
 *   you last looked." Not red, not flashing.
 * - The waiting line: "3 need a person · 2 an AI worker can accept."
 * - Each waiting loosening, with how to Cancel it ("Cancel appears on the
 *   Home line"). Shown to everyone at the terminal; the cancel itself checks
 *   that whoever cancels can sign off.
 *
 * SIDE EFFECT: Reads Functions, rules, grants, Tasks and records; the
 * session line also notes when AI acceptances were last shown.
 */

import { formatNzTimeThenDay } from "../core/nzTime";
import { loadAiAcceptanceSeenAt, saveAiAcceptanceSeenAt } from "../storage/aiAcceptanceSeenRepository";
import { countWaiting, describeAiAcceptancesSince, formatWaitingLine } from "../task/aiAcceptanceList";
import { listBusinessFunctionDefinitions } from "./businessFunctionDefinitionStore";
import { getSignOffRuleStanding, listAiSignOffGrants } from "./signOffRules";

const TERMINAL_SCOPE = "terminal";

/** Each waiting loosening, with the command that cancels it. SIDE EFFECT: Reads rules and grants. */
export function formatWaitingSignOffChanges(now = Date.now()): string[] {
  const lines: string[] = [];
  for (const definition of listBusinessFunctionDefinitions()) {
    const standing = getSignOffRuleStanding(definition.id, now);
    const pending = standing.state === "verified" ? standing.rule?.pending : undefined;
    if (pending && pending.effectiveAt > now) {
      lines.push(
        `${definition.label}: This changes at ${formatNzTimeThenDay(pending.effectiveAt)} unless you cancel. Until then a person must still sign off.`,
        `  Cancel: /sign-off-rule cancel --function "${definition.label}" --as "<your name>"`,
      );
    }
    for (const { grant, verified } of listAiSignOffGrants(definition.id)) {
      if (!grant || !verified || grant.effectiveAt <= now) continue;
      lines.push(
        `${definition.label}: ${grant.workerName} (AI worker) may accept results from ${formatNzTimeThenDay(grant.effectiveAt)} unless you cancel.`,
        `  Cancel: /sign-off-rule remove-grant --function "${definition.label}" --worker "${grant.workerName}" --as "<your name>"`,
      );
    }
  }
  return lines;
}

/** "Waiting for a sign-off: 3 need a person · 2 an AI worker can accept.", or nothing. SIDE EFFECT: Reads Tasks. */
export function formatSignOffWaitingLine(now = Date.now()): string | undefined {
  const counts = countWaiting(now);
  if (!counts.person && !counts.ai) return undefined;
  return `Waiting for a sign-off: ${formatWaitingLine(counts)}.`;
}

/**
 * The session line, counting from when AI acceptances were last shown here,
 * and then noting that they have been shown.
 *
 * SIDE EFFECT: Reads records; writes when they were last shown.
 */
export function takeAiAcceptanceSessionLine(now = Date.now()): string | undefined {
  const line = describeAiAcceptancesSince(loadAiAcceptanceSeenAt(TERMINAL_SCOPE) ?? 0);
  saveAiAcceptanceSeenAt(TERMINAL_SCOPE, now);
  return line;
}

/** The Home lines, without the session line (/waiting, /overview). SIDE EFFECT: See the module comment. */
export function formatSignOffHomeLines(now = Date.now()): string[] {
  const waiting = formatSignOffWaitingLine(now);
  return [...(waiting ? [waiting] : []), ...formatWaitingSignOffChanges(now)];
}

/** The lines at the start of a session. SIDE EFFECT: See the module comment. */
export function formatSignOffSessionStart(now = Date.now()): string[] {
  const session = takeAiAcceptanceSessionLine(now);
  return [...(session ? [session] : []), ...formatSignOffHomeLines(now)];
}

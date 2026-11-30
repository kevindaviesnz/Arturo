import { getJob } from "../runtime/jobQueue";
import { refuseResultSignOff } from "../runtime/resultSignOff";
import type { WorkStreamEntry } from "../ui/uiState";
import { assembleSignOffBundle } from "./signOffBundle";

export const TASK_BUNDLE_USAGE = "Usage: /task bundle <task-id>";

/**
 * /task bundle <task-id>: shows the shared sign-off bundle, the same one an
 * AI signer would be given, and the SHA-256 a sign-off binds (worker sign-off
 * final, point 18). Shows only what /task inspect already shows a person
 * at this terminal, gathered in one place: no new limit on what a person can
 * see (point 25).
 *
 * SIDE EFFECT: Reads the Task and everything its bundle holds.
 */
export function showSignOffBundle(taskId: string | undefined): WorkStreamEntry {
  if (!taskId || taskId.startsWith("--")) return { actor: "Arturo", label: "Usage", body: TASK_BUNDLE_USAGE };
  const job = getJob(taskId);
  const refused = refuseResultSignOff(job, taskId);
  if (refused || !job) return { actor: "Arturo", label: "Refused", body: refused ?? `There is no Task called ${taskId}.` };
  const bundle = assembleSignOffBundle(job);
  return {
    actor: "Arturo",
    label: "Sign-off bundle",
    body: [
      bundle.text,
      "",
      `SHA-256: ${bundle.sha256}`,
      bundle.unread.length
        ? "Some sources can't be read here, so an AI worker can't accept this result. A person can still sign it off."
        : "Everything this result was made from can be read here.",
    ].join("\n"),
  };
}

/**
 * /owner-password [--enterprise "<business>"] | --code
 *
 * The terminal's way for the owner to choose or change the password they
 * sign in with for owner-only steps (demo 1 Dec 2026, must-fix 3). The
 * question itself lives in uiOwnerSignIn.ts, so its password lines are
 * hidden and kept out of history by the same isOwnerSignInSecret.
 *
 * SIDE EFFECT: Opens a question; writes nothing until it is answered.
 */

import { flagValue, resolveEnterprise } from "../clients/clientCommands";
import { startOwnerPassword } from "./uiOwnerSignIn";
import type { WorkStreamEntry } from "./uiState";

export const OWNER_PASSWORD_USAGE = 'Usage: /owner-password [--enterprise "<business>"] · /owner-password --code';

/** SIDE EFFECT: See the module comment. */
export function runOwnerPasswordCommand(args: readonly string[], now = Date.now()): readonly WorkStreamEntry[] {
  if (args.includes("--code")) {
    if (args.some((arg) => arg !== "--code")) return [{ actor: "Arturo", label: "Usage", body: OWNER_PASSWORD_USAGE }];
    return startOwnerPassword({ code: true }, now);
  }
  const extra = args.filter((arg, index) => arg !== "--enterprise" && args[index - 1] !== "--enterprise");
  if (extra.length) return [{ actor: "Arturo", label: "Usage", body: OWNER_PASSWORD_USAGE }];
  const enterprise = resolveEnterprise(flagValue(args, "--enterprise"));
  if ("refused" in enterprise) return [{ actor: "Arturo", label: "Refused", body: `${enterprise.refused} Nothing was changed.` }];
  return startOwnerPassword({ enterpriseId: enterprise.id, business: enterprise.name }, now);
}

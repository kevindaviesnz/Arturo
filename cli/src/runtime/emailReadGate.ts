/**
 * Deterministic fail-closed gate for reading email Artefacts.
 *
 * Inbound email files (registered with `kind: "email"` or containing the
 * external-email intake provenance header) carry untrusted input and private
 * sender metadata. Only a Worker explicitly granted the `email-read`
 * capability — for example a designated `assistant` Mail Desk Worker — may
 * be routed or execute a Task supplied with an email Artefact.
 *
 * Enforced in code at BOTH Task routing (`taskRoutingCommands.ts`) and Task
 * execution (`taskExecutor.ts`) so revoking `email-read` immediately blocks
 * already-queued Tasks too.
 */

import fs from "node:fs";
import path from "node:path";

import { parseArtefactReference } from "../artefacts/artefact";
import { getArtefact, getArtefactVersion } from "../artefacts/artefactStore";
import {
  getWorker,
  grantWorkerCapability,
  revokeWorkerCapability,
  type Worker,
} from "../control/workers";
import { listEnterprises } from "../enterprise/enterpriseStore";
import { maySignOff } from "../identity/companySignIn";
import { broadcastEvent } from "./runtimeEventPublisher";
import { parseEmailIntakeHeader } from "./signedOffExport";

function isLocalFileEmailIntake(localPath: string | undefined): boolean {
  if (!localPath) return false;
  if (path.extname(localPath).toLowerCase() === ".eml") return true;
  try {
    const stat = fs.lstatSync(localPath);
    if (stat.isSymbolicLink() || !stat.isFile()) return false;
    const fd = fs.openSync(localPath, "r");
    try {
      const buf = Buffer.alloc(4096);
      const bytes = fs.readSync(fd, buf, 0, buf.length, 0);
      const head = buf.subarray(0, bytes).toString("utf8");
      return Boolean(parseEmailIntakeHeader(head, "intake"));
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return false;
  }
}

/**
 * Returns the subset of `inputArtefactRefs` that represent email Artefacts
 * (either `kind === "email"`, `.eml` files, or files with the email-intake
 * provenance header).
 */
export function findEmailInputArtefactRefs(
  inputArtefactRefs: readonly string[] | undefined
): string[] {
  if (!inputArtefactRefs || inputArtefactRefs.length === 0) return [];
  const matches: string[] = [];
  for (const refText of inputArtefactRefs) {
    try {
      const parsed = parseArtefactReference(refText);
      const artefact = getArtefact(parsed.artefactId);
      if (artefact?.kind === "email") {
        matches.push(refText);
        continue;
      }
      const version = getArtefactVersion(parsed);
      if (isLocalFileEmailIntake(version?.localPath)) {
        matches.push(refText);
      }
    } catch {
      // Malformed references are rejected elsewhere; do not silently swallow valid email refs.
    }
  }
  return matches;
}

/**
 * Fail-closed check: returns a plain-English refusal message if a Task carries
 * any email Artefact and the assigned Worker does NOT explicitly hold
 * `email-read`, or undefined when allowed.
 */
export function refuseEmailReadWithoutPermission(
  worker: {
    readonly name: string;
    readonly displayName?: string;
    readonly capabilities?: readonly string[];
  } | undefined,
  inputArtefactRefs: readonly string[] | undefined
): string | undefined {
  const emailRefs = findEmailInputArtefactRefs(inputArtefactRefs);
  if (emailRefs.length === 0) return undefined;
  if (worker?.capabilities?.includes("email-read")) return undefined;
  const workerLabel = worker?.displayName?.trim() || worker?.name || "The assigned Worker";
  return [
    `Email Artefacts (${emailRefs.join(", ")}) may only be read by a Worker with the email-read permission.`,
    `${workerLabel} does not hold email-read.`,
    `Grant it explicitly to your designated intake Worker (for example an assistant):`,
    `  /workers grant "${workerLabel}" email-read --as "<your name>"`,
    `or create a dedicated Mail Desk assistant with:`,
    `  /add-ai-worker "Mail Desk" --archetype assistant --email-read`,
  ].join("\n");
}

function resolveAuthorisingEnterpriseId(explicitEnterpriseId?: string): string | undefined {
  if (explicitEnterpriseId) return explicitEnterpriseId;
  const all = listEnterprises();
  return all.length === 1 ? all[0].id : undefined;
}

/**
 * Human-only grant of `email-read` to one registered Worker.
 * Preserves the Worker's single archetype.
 */
export function grantEmailReadPermission(input: {
  readonly workerName: string;
  readonly grantedBy: string;
  readonly enterpriseId?: string;
}): { readonly ok: true; readonly worker: Worker<any, any> } | { readonly ok: false; readonly reason: string } {
  const actor = input.grantedBy.trim();
  if (!actor) {
    return { ok: false, reason: 'Say who is granting email-read with --as "<your name>". Nothing was changed.' };
  }
  const enterpriseId = resolveAuthorisingEnterpriseId(input.enterpriseId);
  if (enterpriseId && !maySignOff(enterpriseId, actor)) {
    return {
      ok: false,
      reason: `Only someone who can sign off work at this business may grant email-read. ${actor} cannot. Nothing was changed.`,
    };
  }
  const signerWorker = getWorker(actor);
  if (!signerWorker || signerWorker.kind !== "human") {
    return {
      ok: false,
      reason: `Only a registered Human Worker may grant email-read. "${actor}" is not a registered person. Nothing was changed.`,
    };
  }
  const updated = grantWorkerCapability(input.workerName, "email-read");
  if (!updated) {
    return { ok: false, reason: `Worker not found: ${input.workerName}. Nothing was changed.` };
  }
  broadcastEvent(
    "worker.capability.granted",
    "info",
    `${actor} granted email-read to ${updated.displayName ?? updated.name}`
  );
  return { ok: true, worker: updated };
}

/**
 * Human-only revocation of `email-read` from one registered Worker.
 * Immediately blocks that Worker from executing any Task carrying email Artefacts.
 */
export function revokeEmailReadPermission(input: {
  readonly workerName: string;
  readonly revokedBy: string;
  readonly enterpriseId?: string;
}): { readonly ok: true; readonly worker: Worker<any, any> } | { readonly ok: false; readonly reason: string } {
  const actor = input.revokedBy.trim();
  if (!actor) {
    return { ok: false, reason: 'Say who is revoking email-read with --as "<your name>". Nothing was changed.' };
  }
  const enterpriseId = resolveAuthorisingEnterpriseId(input.enterpriseId);
  if (enterpriseId && !maySignOff(enterpriseId, actor)) {
    return {
      ok: false,
      reason: `Only someone who can sign off work at this business may revoke email-read. ${actor} cannot. Nothing was changed.`,
    };
  }
  const signerWorker = getWorker(actor);
  if (!signerWorker || signerWorker.kind !== "human") {
    return {
      ok: false,
      reason: `Only a registered Human Worker may revoke email-read. "${actor}" is not a registered person. Nothing was changed.`,
    };
  }
  const updated = revokeWorkerCapability(input.workerName, "email-read");
  if (!updated) {
    return { ok: false, reason: `Worker not found: ${input.workerName}. Nothing was changed.` };
  }
  broadcastEvent(
    "worker.capability.revoked",
    "info",
    `${actor} revoked email-read from ${updated.displayName ?? updated.name}`
  );
  return { ok: true, worker: updated };
}

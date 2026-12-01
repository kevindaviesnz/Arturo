/**
 * The offered copy of the signed records (reset brief final, story 4).
 *
 * A timestamped folder outside the data directory and the database's
 * folder (after following symlinks), written as ordinary files that can be
 * read without the terminal: a README, a plain-text account of every signed
 * record (the text that was signed, who signed it, when, the terms and the
 * sources it was built on, and the emailed-acceptance notes), and the raw
 * records as JSON, including passkey public keys and credential ids, the
 * authority log, the Event history and the verification context needed to
 * re-check the HMAC signatures. A manifest lists the SHA-256 of every file.
 *
 * Every file is written and then read back against the manifest before the
 * wipe starts; any failure means nothing is wiped.
 *
 * The signing key is left out. Exporting it is a separate, warned choice
 * (exportSigningKey), because anyone who holds it can forge the records as
 * well as check them.
 *
 * SIDE EFFECT: Reads the stores; writes files outside the data directory.
 */

import fs from "node:fs";
import path from "node:path";

import { formatNzTime } from "../core/nzTime";
import { getEnterprise } from "../enterprise/enterpriseStore";
import { listApprovalChains } from "../runtime/approvalChainStore";
import { getJob } from "../runtime/jobQueue";
import { listRuntimeEventStore } from "../runtime/runtimeEventStore";
import { writePrivateFileAtomic } from "../storage/atomicFile";
import { loadEmailAcceptanceRows } from "../storage/emailAcceptanceRepository";
import { loadKeepSignedRecordsRows } from "../storage/keepSignedRecordsRepository";
import { loadOffTerminalLinkRows } from "../storage/offTerminalLinkRepository";
import { loadPasskeyRows } from "../storage/passkeyRepository";
import { formatIdentityName, identityWasChecked } from "../identity/identityCheck";
import { countSignOffsByKind, formatSignOffActLine, loadAllSignOffRecords, formatSignOffCounts, NO_PERSON_SIGNED, signOffSignerKind } from "../runtime/resultSignOff";
import { loadAuthorityChanges } from "../storage/signInRepository";
import type { ResetInventory } from "./resetInventory";
import { refuseOutsideDirectory, resetStamp, type ResetPaths } from "./resetPaths";
import { sha256 } from "./resetRecord";
import { readSigningKeyForExport, type SigningKeyStanding } from "./resetSigningKey";

/** Said before the copy is saved, and written into its README (Mia, Amy, Anthony). */
export const COPY_CAUTION =
  "This copy contains client information. Keep it as securely as your client files, on separate storage. It is not a backup Arturo can restore, and it is not a formal client file or a legal archive.";

export const COPY_FAILED = "Couldn't save the copy. Nothing was deleted.";

export type SavedCopy = {
  readonly folder: string;
  readonly manifestSha256: string;
  readonly signOffs: number;
  /** Acceptances by AI workers, counted apart from a person's sign-offs. */
  readonly aiAcceptances?: number;
  readonly goAheads: number;
  readonly events: number;
  readonly signingKeyExported: boolean;
};

const KEY_FILE = "signing-key-SECRET.txt";

function parseRows<T>(rows: readonly string[]): T[] {
  return rows.flatMap((row) => {
    try {
      return [JSON.parse(row) as T];
    } catch {
      return [];
    }
  });
}

/** The plain-text account of every signed record. SIDE EFFECT: Reads the stores. */
function signedRecordsText(): string {
  const lines: string[] = [
    "Signed records copied by Arturo before a wipe",
    "",
    COPY_CAUTION,
    "",
  ];
  const all = loadAllSignOffRecords();
  const counts = countSignOffsByKind(all);
  // A person's sign-off and an AI worker's acceptance are kept apart, here
  // and in the counts (worker sign-off final, point 7).
  lines.push(formatSignOffCounts(counts), "");
  const byPerson = all.filter((one) => signOffSignerKind(one) === "person");
  const byAi = all.filter((one) => signOffSignerKind(one) !== "person");
  for (const [heading, signOffs] of [[`SIGN-OFFS BY A PERSON (${byPerson.length})`, byPerson], [`ACCEPTED BY AI WORKERS (${byAi.length})`, byAi]] as const) {
  lines.push(heading, "");
  for (const one of signOffs) {
    const job = getJob(one.jobId);
    const business = job?.enterpriseId ? getEnterprise(job.enterpriseId)?.name : undefined;
    const person = signOffSignerKind(one) === "person";
    lines.push(
      `Task ${one.jobId}${business ? `, ${business}` : ""}`,
      `${formatSignOffActLine(one)}${one.userId ? ` (account ${one.userId})` : ""} at ${formatNzTime(one.timestamp)}.`,
      ...(person ? [] : [NO_PERSON_SIGNED]),
      ...(one.model || one.provider ? [`Model: ${one.model ?? "not recorded"}; provider: ${one.provider ?? "not recorded"}.`] : []),
      ...(one.bundleSha256 ? [`Sign-off bundle SHA-256: ${one.bundleSha256}`] : []),
      ...(one.work ? [`Terms: work ${one.work.workId}, type ${one.work.matterType ?? "none"}${one.work.typeChangedAt ? `, type last changed ${formatNzTime(one.work.typeChangedAt)}` : ""}.`] : []),
      `What was asked: ${job?.task ?? "(the task text is no longer held)"}`,
      `Text signed (SHA-256 ${one.resultSha256}):`,
      job?.output ?? "(the result text is no longer held; its SHA-256 is above)",
    );
    for (const source of one.alongside ?? []) {
      const sourceJob = getJob(source.taskId);
      lines.push(`Read alongside, ${source.role === "check" ? "a check" : "a source it was built on"}: task ${source.taskId} (SHA-256 ${source.sha256})`, sourceJob?.output ?? "(text no longer held)");
    }
    lines.push(`Signature: ${one.signature}`, "");
  }
  }
  const chains = listApprovalChains();
  const decisions = chains.flatMap((chain) => chain.decisions.map((decision) => ({ chain, decision })));
  lines.push(`GO-AHEADS AND OTHER DECISIONS (${decisions.length})`, "");
  for (const { chain, decision } of decisions) {
    lines.push(`Task ${chain.jobId}: ${decision.decision} by ${formatIdentityName(decision.worker, identityWasChecked(decision))}${decision.userId ? ` (account ${decision.userId})` : ""} at ${formatNzTime(decision.timestamp)}${decision.reason ? `. Reason: ${decision.reason}` : ""}.`);
  }
  const acceptances = parseRows<{ jobId: string; freelancerName: string; emailDate: string; emailSubject?: string; emailSender?: string; recordedBy: string; recordedAt: number }>(loadEmailAcceptanceRows());
  lines.push("", `EMAILED-ACCEPTANCE NOTES (${acceptances.length})`, "");
  for (const note of acceptances) {
    lines.push(`Task ${note.jobId}: ${note.freelancerName} reported accepting by email dated ${note.emailDate}${note.emailSubject ? `, "${note.emailSubject}"` : ""}${note.emailSender ? ` from ${note.emailSender}` : ""}. Noted by ${note.recordedBy} at ${formatNzTime(note.recordedAt)}.`);
  }
  return `${lines.join("\n")}\n`;
}

/** The README. PURE. */
function readme(at: number, inventory: ResetInventory, key: SigningKeyStanding): string {
  return [
    "Arturo copy of signed records",
    `Saved ${formatNzTime(at)}, before a wipe of: ${inventory.businesses.join(", ") || "no business"}.`,
    "",
    COPY_CAUTION,
    "If this folder is in a synced or cloud folder, it has left this computer.",
    "If you keep tax records overseas, that needs IRD agreement.",
    "",
    "signed-records.txt   every sign-off, go-ahead and emailed-acceptance note, in plain words",
    "*.json               the same records as Arturo stored them, with their signatures",
    "verification.json    how the signatures were made, so they can be re-checked",
    "manifest.json        the SHA-256 of every other file in this folder",
    "",
    key.source.source === "auto"
      ? "The signing key is not in this copy, and the wipe replaces it, so the HMAC signatures here cannot be re-checked afterwards unless the key was exported. Passkey sign-offs can still be checked against the passkey public keys."
      : "The signing key is not in this copy. It is kept outside Arturo's data folder, so the HMAC signatures stay checkable, and forgeable, by anyone who holds it.",
    "",
  ].join("\n");
}

/** The verification context. PURE. */
function verification(inventory: ResetInventory, key: SigningKeyStanding): unknown {
  return {
    algorithm: "HMAC-SHA256",
    signingKey: { source: key.source.source, fingerprint: key.fingerprint ?? null, fingerprintIs: "first 16 hex characters of SHA-256 of the key" },
    signOffPayload: "HMAC over the JSON of the sign-off record without its signature field (runtime/resultSignOff.ts createResultSignOffPayload)",
    authorityLog: "each entry signs its fields and prevSha256, the SHA-256 of the entry before it",
    passkeys: "passkey sign-offs can be checked against publicKeyBase64Url in passkeys.json without the signing key",
    chainFingerprint: inventory.chainFingerprint,
    chainFingerprintIs: "SHA-256 over the Event history, the sign-off signatures, the go-ahead decisions and the head of the authority log, as they stood at the copy",
  };
}

/**
 * Saves the copy and reads it back. Returns the copy, or a refusal: if this
 * fails, the caller wipes nothing.
 *
 * SIDE EFFECT: Writes a folder of files.
 */
export function saveResetCopy(input: {
  readonly at: number;
  readonly paths: ResetPaths;
  readonly inventory: ResetInventory;
  readonly key: SigningKeyStanding;
}): SavedCopy | { readonly refused: string } {
  const folder = path.join(input.paths.outsideDirectory, resetStamp(input.at));
  const outside = refuseOutsideDirectory(folder, input.paths.dataDirectory, input.paths.databaseFile);
  if (outside) return { refused: outside };
  try {
    if (fs.existsSync(folder)) return { refused: `A copy folder already exists at ${folder}.` };
    const files: Record<string, string> = {
      "README.txt": readme(input.at, input.inventory, input.key),
      "signed-records.txt": signedRecordsText(),
      "sign-offs.json": json(loadAllSignOffRecords().map((one) => ({ ...one, signedAs: formatSignOffActLine(one), ...(signOffSignerKind(one) === "person" ? {} : { note: NO_PERSON_SIGNED }), task: getJob(one.jobId)?.task ?? null, resultText: getJob(one.jobId)?.output ?? null }))),
      "go-aheads.json": json(listApprovalChains()),
      "email-acceptances.json": json(parseRows(loadEmailAcceptanceRows())),
      "events.json": json(listRuntimeEventStore()),
      "authority-log.json": json(loadAuthorityChanges()),
      "passkeys.json": json(parseRows(loadPasskeyRows())),
      "phone-sign-off-links.json": json(parseRows(loadOffTerminalLinkRows())),
      "keep-signed-records.json": json(parseRows(loadKeepSignedRecordsRows())),
      "verification.json": json(verification(input.inventory, input.key)),
    };
    return writeAndCheck(folder, files, {
      signOffs: input.inventory.signOffs,
      aiAcceptances: input.inventory.aiAcceptances,
      goAheads: input.inventory.goAheads,
      events: input.inventory.events,
      signingKeyExported: false,
    });
  } catch (error) {
    return { refused: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Adds the old signing key to a saved copy, and re-checks the manifest. The
 * caller warns first: anyone who holds the file can check or forge the records.
 *
 * SIDE EFFECT: Writes the key file and the manifest.
 */
export function exportSigningKey(copy: SavedCopy): SavedCopy | { readonly refused: string } {
  try {
    const files = JSON.parse(fs.readFileSync(path.join(copy.folder, "manifest.json"), "utf8")).files as Record<string, string>;
    const contents: Record<string, string> = {};
    for (const name of Object.keys(files)) contents[name] = fs.readFileSync(path.join(copy.folder, name), "utf8");
    contents[KEY_FILE] = `${readSigningKeyForExport()}\n`;
    return writeAndCheck(copy.folder, contents, { ...copy, signingKeyExported: true });
  } catch (error) {
    return { refused: error instanceof Error ? error.message : String(error) };
  }
}

function json(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

/** Writes each file, then the manifest, then reads all of it back. SIDE EFFECT: Writes files. */
function writeAndCheck(
  folder: string,
  files: Record<string, string>,
  summary: Omit<SavedCopy, "folder" | "manifestSha256">
): SavedCopy | { readonly refused: string } {
  const digests: Record<string, string> = {};
  for (const [name, text] of Object.entries(files)) {
    writePrivateFileAtomic(path.join(folder, name), text);
    digests[name] = sha256(text);
  }
  const manifest = json({ kind: "arturo-copy-manifest", version: 1, files: digests });
  writePrivateFileAtomic(path.join(folder, "manifest.json"), manifest);
  const manifestBack = fs.readFileSync(path.join(folder, "manifest.json"), "utf8");
  if (sha256(manifestBack) !== sha256(manifest)) return { refused: "The copy's manifest did not read back as written." };
  for (const [name, digest] of Object.entries(digests)) {
    if (sha256(fs.readFileSync(path.join(folder, name), "utf8")) !== digest) return { refused: `${name} did not read back as written.` };
  }
  return { folder, manifestSha256: sha256(manifest), ...summary };
}

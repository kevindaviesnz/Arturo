#!/usr/bin/env node
/**
 * Standalone, zero-dependency Email-to-Folder Bridge for Arturo (`/artefact watch`).
 *
 * Runs completely OUTSIDE Arturo's process and database: Arturo never sees
 * mailbox credentials, and every email is delivered atomically as a plain
 * Markdown file (`.tmp-*` -> `.md`) into an Arturo watched folder.
 *
 * Default target: Gmail over TLS IMAP (`imap.gmail.com:993`), read-only
 * `EXAMINE` on a dedicated label (default `Submissions`).
 *
 * Usage:
 *   EMAIL_BRIDGE_USER="you@gmail.com" \
 *   EMAIL_BRIDGE_PASSWORD="your-16-char-app-password" \
 *   EMAIL_BRIDGE_MAILBOX="Submissions" \
 *   EMAIL_BRIDGE_OUT_DIR="$HOME/Arturo submissions" \
 *   node examples/email-intake-bridge/bridge.mjs [--watch 60] [--dry-run] [--seed-existing]
 *
 * Offline test mode (no mailbox required):
 *   node examples/email-intake-bridge/bridge.mjs \
 *     --from-eml examples/email-intake-bridge/sample-submission.eml \
 *     --out "$HOME/Arturo submissions"
 */

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  formatEmailAsSubmissionMarkdown,
  matchesEmailFilter,
  parseRawEmail,
  safeFileSlug,
} from "./emailParser.mjs";
import { ReadOnlyImapClient } from "./imapClient.mjs";

const DEFAULT_GMAIL_HOST = "imap.gmail.com";
const DEFAULT_PORT = 993;
const DEFAULT_MAILBOX = "Submissions";
const DEFAULT_MAX_PER_RUN = 5;
const MAX_OUTPUT_BYTES = 1_800_000; // Stays safely under Arturo's 2 MB watched-folder limit.

function datePrefix(now = Date.now()) {
  const d = new Date(now);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function loadBridgeState(statePath) {
  try {
    const raw = fs.readFileSync(statePath, "utf8");
    const parsed = JSON.parse(raw);
    return {
      seenKeys: Array.isArray(parsed.seenKeys) ? parsed.seenKeys : [],
      seenMessageIds: Array.isArray(parsed.seenMessageIds) ? parsed.seenMessageIds : [],
    };
  } catch {
    return { seenKeys: [], seenMessageIds: [] };
  }
}

export function saveBridgeState(statePath, state) {
  const dir = path.dirname(statePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = path.join(dir, `.tmp-bridge-state-${crypto.randomBytes(6).toString("hex")}.json`);
  // Keep state bounded to the most recent 10,000 entries.
  const payload = JSON.stringify(
    {
      seenKeys: state.seenKeys.slice(-10_000),
      seenMessageIds: state.seenMessageIds.slice(-10_000),
    },
    null,
    2
  );
  fs.writeFileSync(tmpPath, payload, { mode: 0o600 });
  fs.renameSync(tmpPath, statePath);
}

/**
 * Writes a submission Markdown file atomically via a hidden `.tmp-*` file so
 * Arturo's watched-folder scanner (which skips hidden files) never reads a
 * partially written file.
 */
export function writeAtomicSubmission({ outDir, fileName, content }) {
  const resolvedOut = path.resolve(outDir);
  fs.mkdirSync(resolvedOut, { recursive: true });
  const bytes = Buffer.byteLength(content, "utf8");
  if (bytes > MAX_OUTPUT_BYTES) {
    throw new Error(`Submission exceeds ${MAX_OUTPUT_BYTES} byte bridge limit (${bytes} bytes).`);
  }
  const target = path.resolve(resolvedOut, fileName);
  if (!target.startsWith(`${resolvedOut}${path.sep}`)) {
    throw new Error("Refused to write outside output folder.");
  }
  const tmpName = `.tmp-${crypto.randomBytes(6).toString("hex")}.md`;
  const tmpPath = path.resolve(resolvedOut, tmpName);
  fs.writeFileSync(tmpPath, content, { mode: 0o600 });
  fs.renameSync(tmpPath, target);
  return target;
}

/**
 * Processes one raw RFC 2822 email through deduplication, deterministic
 * filtering, formatting, and atomic delivery into the watched folder.
 */
export function ingestRawEmail({
  rawEmail,
  uid = "local",
  uidValidity = "0",
  mailbox = "local",
  outDir,
  state,
  filters = {},
  dryRun = false,
  now = Date.now(),
}) {
  const uidKey = `${mailbox}:${uidValidity}:${uid}`;
  if (uid !== "local" && state.seenKeys.includes(uidKey)) {
    return { status: "skipped", reason: "already-seen-uid" };
  }

  const parsed = parseRawEmail(rawEmail);
  if (parsed.messageId && state.seenMessageIds.includes(parsed.messageId)) {
    if (uid !== "local" && !state.seenKeys.includes(uidKey)) state.seenKeys.push(uidKey);
    return { status: "skipped", reason: "already-seen-message-id" };
  }

  const check = matchesEmailFilter(parsed, filters);
  if (!check.ok) {
    if (uid !== "local" && !state.seenKeys.includes(uidKey)) state.seenKeys.push(uidKey);
    return { status: "filtered", reason: check.reason, subject: parsed.subject };
  }

  const markdown = formatEmailAsSubmissionMarkdown(parsed, { mailbox, uid });
  const slug = safeFileSlug(parsed.subject);
  const fileName = `${datePrefix(now)}-uid-${uid}-${slug}.md`;

  if (dryRun) {
    return { status: "dry-run", fileName, subject: parsed.subject, from: parsed.from };
  }

  const writtenPath = writeAtomicSubmission({ outDir, fileName, content: markdown });
  if (uid !== "local") state.seenKeys.push(uidKey);
  if (parsed.messageId) state.seenMessageIds.push(parsed.messageId);
  return { status: "written", filePath: writtenPath, subject: parsed.subject, from: parsed.from };
}

function parseCliArgs(argv) {
  const opts = {
    fromEml: undefined,
    outDir: undefined,
    statePath: undefined,
    watchSeconds: undefined,
    dryRun: false,
    seedExisting: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--from-eml" && argv[i + 1]) {
      opts.fromEml = argv[++i];
    } else if (arg === "--out" && argv[i + 1]) {
      opts.outDir = argv[++i];
    } else if (arg === "--state" && argv[i + 1]) {
      opts.statePath = argv[++i];
    } else if (arg === "--watch" && argv[i + 1]) {
      opts.watchSeconds = Math.max(15, Number.parseInt(argv[++i], 10) || 60);
    } else if (arg === "--dry-run") {
      opts.dryRun = true;
    } else if (arg === "--seed-existing") {
      opts.seedExisting = true;
    }
  }
  return opts;
}

async function pollImapOnce(config) {
  const state = loadBridgeState(config.statePath);
  const client = new ReadOnlyImapClient({ host: config.host, port: config.port });
  await client.connect();
  try {
    await client.login(config.user, config.password);
    const { uidValidity } = await client.examine(config.mailbox);
    const allUids = await client.searchAllUids();
    const unseenUids = allUids.filter(
      (uid) => !state.seenKeys.includes(`${config.mailbox}:${uidValidity}:${uid}`)
    );

    if (config.seedExisting) {
      for (const uid of unseenUids) {
        state.seenKeys.push(`${config.mailbox}:${uidValidity}:${uid}`);
      }
      if (!config.dryRun) saveBridgeState(config.statePath, state);
      console.log(
        `Seeded ${unseenUids.length} existing email(s) in "${config.mailbox}" as already seen. Only new emails will be ingested.`
      );
      return;
    }

    const batch = unseenUids.slice(0, config.maxPerRun);
    if (batch.length === 0) {
      console.log(`[${new Date().toISOString()}] No new emails in "${config.mailbox}".`);
      return;
    }

    let written = 0;
    for (const uid of batch) {
      const rawEmail = await client.fetchRawMessage(uid);
      if (!rawEmail) continue;
      const result = ingestRawEmail({
        rawEmail,
        uid,
        uidValidity,
        mailbox: config.mailbox,
        outDir: config.outDir,
        state,
        filters: config.filters,
        dryRun: config.dryRun,
      });
      if (result.status === "written") {
        written += 1;
        console.log(`Delivered: ${result.filePath} (from: ${result.from})`);
      } else if (result.status === "dry-run") {
        console.log(`[dry-run] Would deliver ${result.fileName} (from: ${result.from}, subject: ${result.subject})`);
      } else if (result.status === "filtered") {
        console.log(`Filtered UID ${uid} (${result.subject}): ${result.reason}`);
      }
    }

    if (!config.dryRun) {
      saveBridgeState(config.statePath, state);
    }
    if (unseenUids.length > batch.length) {
      console.log(`Batch limit reached (${batch.length}/${unseenUids.length}); remaining emails will be picked up next poll.`);
    }
    console.log(`[${new Date().toISOString()}] Poll complete: ${written} submission(s) delivered to ${config.outDir}`);
  } finally {
    await client.logout();
  }
}

async function main() {
  const cli = parseCliArgs(process.argv.slice(2));
  const outDir = path.resolve(
    cli.outDir || process.env.EMAIL_BRIDGE_OUT_DIR || path.join(os.homedir(), "Arturo submissions")
  );
  const statePath = path.resolve(
    cli.statePath || process.env.EMAIL_BRIDGE_STATE_PATH || path.join(os.homedir(), ".arturo-email-bridge-state.json")
  );
  const filters = {
    fromAllowlist: (process.env.EMAIL_BRIDGE_FROM_ALLOWLIST || "").split(",").filter(Boolean),
    subjectPrefix: process.env.EMAIL_BRIDGE_SUBJECT_PREFIX || "",
  };

  if (cli.fromEml) {
    const rawEmail = fs.readFileSync(path.resolve(cli.fromEml));
    const state = loadBridgeState(statePath);
    const result = ingestRawEmail({
      rawEmail,
      uid: "eml",
      mailbox: "local-eml",
      outDir,
      state,
      filters,
      dryRun: cli.dryRun,
    });
    if (!cli.dryRun) saveBridgeState(statePath, state);
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  const user = (process.env.EMAIL_BRIDGE_USER || "").trim();
  const password = (process.env.EMAIL_BRIDGE_PASSWORD || "").trim();
  if (!user || !password) {
    console.error(
      [
        "Missing EMAIL_BRIDGE_USER or EMAIL_BRIDGE_PASSWORD.",
        "For Gmail, create a Google App Password and export:",
        '  export EMAIL_BRIDGE_USER="you@gmail.com"',
        '  export EMAIL_BRIDGE_PASSWORD="your-16-char-app-password"',
        '  export EMAIL_BRIDGE_MAILBOX="Submissions"',
        '  export EMAIL_BRIDGE_OUT_DIR="$HOME/Arturo submissions"',
        "",
        "Or test offline with a local .eml file:",
        '  node examples/email-intake-bridge/bridge.mjs --from-eml examples/email-intake-bridge/sample-submission.eml --out "$HOME/Arturo submissions"',
      ].join("\n")
    );
    process.exit(1);
  }

  const config = {
    host: (process.env.EMAIL_BRIDGE_HOST || DEFAULT_GMAIL_HOST).trim(),
    port: Number.parseInt(process.env.EMAIL_BRIDGE_PORT || String(DEFAULT_PORT), 10) || DEFAULT_PORT,
    user,
    password,
    mailbox: (process.env.EMAIL_BRIDGE_MAILBOX || DEFAULT_MAILBOX).trim(),
    outDir,
    statePath,
    maxPerRun: Math.max(1, Math.min(20, Number.parseInt(process.env.EMAIL_BRIDGE_MAX_PER_RUN || String(DEFAULT_MAX_PER_RUN), 10) || DEFAULT_MAX_PER_RUN)),
    filters,
    dryRun: cli.dryRun,
    seedExisting: cli.seedExisting,
  };

  await pollImapOnce(config);

  if (cli.watchSeconds && !cli.seedExisting) {
    console.log(`Watching "${config.mailbox}" on ${config.host} every ${cli.watchSeconds}s (read-only)...`);
    setInterval(() => {
      pollImapOnce(config).catch((err) => {
        console.error(`[${new Date().toISOString()}] Poll error:`, err instanceof Error ? err.message : String(err));
      });
    }, cli.watchSeconds * 1000);
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}

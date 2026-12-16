#!/usr/bin/env node
/**
 * Standalone, zero-dependency Outbound Bridge for Arturo (`~/Arturo signed-off/`).
 * Status: Experimental.
 *
 * Watches ONLY Arturo's human-signed-off folder (`~/Arturo signed-off/`),
 * verifies each export's body SHA-256 and HMAC-SHA256 signature against
 * `APPROVAL_SIGNING_SECRET` (or `ARTURO_EXPORT_SIGNING_SECRET`), and creates a
 * threaded Gmail Draft (safe default!) — or sends via TLS SMTP only when
 * explicitly run with `--send` AND `EMAIL_OUTBOUND_ALLOW_SEND=true`.
 *
 * Arturo itself never holds mailbox credentials and never sends outbound mail
 * directly from an AI worker.
 *
 * Usage (safe default — saves replies into Gmail Drafts):
 *   EMAIL_BRIDGE_USER="you@gmail.com" \
 *   EMAIL_BRIDGE_PASSWORD="your-16-char-app-password" \
 *   node examples/email-outbound-bridge/bridge.mjs [--watch 30] [--dry-run]
 *
 * Explicit send mode (requires both --send AND env opt-in):
 *   EMAIL_OUTBOUND_ALLOW_SEND=true \
 *   node examples/email-outbound-bridge/bridge.mjs --send
 */

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { appendGmailDraft, sendSmtpMail } from "./gmailTransport.mjs";
import {
  buildReplyRfc2822,
  matchesRecipientAllowlist,
  parseSignedOffMarkdown,
  verifySignedOffExportMac,
} from "./outboundParser.mjs";

export function loadOutboundState(statePath) {
  try {
    const parsed = JSON.parse(fs.readFileSync(statePath, "utf8"));
    return { deliveredKeys: Array.isArray(parsed.deliveredKeys) ? parsed.deliveredKeys : [] };
  } catch {
    return { deliveredKeys: [] };
  }
}

export function saveOutboundState(statePath, state) {
  const dir = path.dirname(statePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, `.tmp-outbound-state-${crypto.randomBytes(6).toString("hex")}.json`);
  fs.writeFileSync(
    tmp,
    JSON.stringify({ deliveredKeys: state.deliveredKeys.slice(-10_000) }, null, 2),
    { mode: 0o600 }
  );
  fs.renameSync(tmp, statePath);
}

/** Recursively collects non-hidden `.md` files without following symlinks. */
export function listSignedOffMarkdownFiles(rootDir) {
  const resolved = path.resolve(rootDir);
  if (!fs.existsSync(resolved)) return [];
  const found = [];

  const walk = (dir) => {
    for (const name of fs.readdirSync(dir)) {
      if (name.startsWith(".")) continue;
      const full = path.join(dir, name);
      let stat;
      try {
        stat = fs.lstatSync(full);
      } catch {
        continue;
      }
      if (stat.isSymbolicLink()) continue;
      if (stat.isDirectory()) {
        walk(full);
      } else if (stat.isFile() && name.toLowerCase().endsWith(".md")) {
        found.push(full);
      }
    }
  };

  walk(resolved);
  return found.sort();
}

/** Processes one signed-off Markdown file through validation, deduplication, and delivery. */
export async function processSignedOffFile({
  filePath,
  fromAddress,
  state,
  signingSecret,
  allowlist = [],
  mode = "draft",
  dryRun = false,
  deliver,
}) {
  const content = fs.readFileSync(filePath, "utf8");
  const parsed = parseSignedOffMarkdown(content);
  if (!parsed.ok) {
    if (parsed.reason === "no originating email sender (not an email submission)") {
      return { status: "skipped", reason: parsed.reason, filePath };
    }
    return { status: "rejected", reason: parsed.reason, filePath };
  }

  const macCheck = verifySignedOffExportMac(parsed, signingSecret);
  if (!macCheck.ok) {
    return { status: "rejected", reason: macCheck.reason, filePath };
  }

  const key = `${path.resolve(filePath)}|${parsed.bodySha256}|${parsed.exportHmac}`;
  if (state.deliveredKeys.includes(key)) {
    return { status: "skipped", reason: "already-delivered", filePath };
  }

  const recipientCheck = matchesRecipientAllowlist(parsed.toAddress, allowlist);
  if (!recipientCheck.ok) {
    return { status: "filtered", reason: recipientCheck.reason, filePath, to: parsed.toAddress };
  }

  const rawMessage = buildReplyRfc2822({ fromAddress, parsed });
  if (dryRun) {
    return {
      status: "dry-run",
      mode,
      to: parsed.toAddress,
      subject: `Re: ${parsed.originalSubject}`,
      signedOffBy: parsed.signedOffBy,
      filePath,
    };
  }

  await deliver({ mode, to: parsed.toAddress, rawMessage, parsed });
  state.deliveredKeys.push(key);
  return {
    status: mode === "send" ? "sent" : "drafted",
    to: parsed.toAddress,
    subject: `Re: ${parsed.originalSubject}`,
    signedOffBy: parsed.signedOffBy,
    filePath,
  };
}

function parseArgs(argv) {
  const opts = {
    dir: undefined,
    file: undefined,
    statePath: undefined,
    watchSeconds: undefined,
    send: false,
    dryRun: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--dir" && argv[i + 1]) opts.dir = argv[++i];
    else if (arg === "--file" && argv[i + 1]) opts.file = argv[++i];
    else if (arg === "--state" && argv[i + 1]) opts.statePath = argv[++i];
    else if (arg === "--watch" && argv[i + 1]) opts.watchSeconds = Math.max(15, Number.parseInt(argv[++i], 10) || 30);
    else if (arg === "--send") opts.send = true;
    else if (arg === "--dry-run") opts.dryRun = true;
  }
  return opts;
}

async function runOnce(config) {
  const state = loadOutboundState(config.statePath);
  const files = config.singleFile ? [path.resolve(config.singleFile)] : listSignedOffMarkdownFiles(config.dir);
  let deliveredCount = 0;
  let rejectedCount = 0;

  for (const filePath of files) {
    const result = await processSignedOffFile({
      filePath,
      fromAddress: config.user,
      state,
      signingSecret: config.signingSecret,
      allowlist: config.allowlist,
      mode: config.mode,
      dryRun: config.dryRun,
      deliver: async ({ mode, to, rawMessage }) => {
        if (mode === "send") {
          await sendSmtpMail({
            host: config.smtpHost,
            port: config.smtpPort,
            user: config.user,
            password: config.password,
            from: config.user,
            to,
            rawMessage,
          });
        } else {
          await appendGmailDraft({
            host: config.imapHost,
            port: config.imapPort,
            user: config.user,
            password: config.password,
            draftsMailbox: config.draftsMailbox,
            rawMessage,
          });
        }
      },
    });

    if (result.status === "drafted" || result.status === "sent") {
      deliveredCount += 1;
      console.log(
        `${result.status === "sent" ? "Sent email" : "Saved Gmail Draft"} -> ${result.to} (${result.subject}) [signed off by ${result.signedOffBy}]`
      );
    } else if (result.status === "dry-run") {
      console.log(
        `[dry-run] Would ${result.mode === "send" ? "send email" : "save Gmail Draft"} -> ${result.to} (${result.subject}) [signed off by ${result.signedOffBy}]`
      );
    } else if (result.status === "filtered") {
      console.log(`Filtered ${path.basename(filePath)}: ${result.reason}`);
    } else if (result.status === "rejected") {
      rejectedCount += 1;
      console.error(`Rejected ${path.basename(filePath)}: ${result.reason}`);
    }
  }

  if (!config.dryRun && deliveredCount > 0) {
    saveOutboundState(config.statePath, state);
  }
  if (deliveredCount === 0 && rejectedCount === 0 && !config.dryRun) {
    console.log(`[${new Date().toISOString()}] No new signed-off email replies in ${config.dir}.`);
  }
  return { deliveredCount, rejectedCount };
}

async function main() {
  const cli = parseArgs(process.argv.slice(2));
  const mode = cli.send ? "send" : "draft";
  if (mode === "send" && !cli.dryRun && (process.env.EMAIL_OUTBOUND_ALLOW_SEND || "").toLowerCase() !== "true") {
    console.error(
      "Refused: --send requires EMAIL_OUTBOUND_ALLOW_SEND=true. Omit --send to save replies safely to Gmail Drafts instead."
    );
    process.exit(1);
  }

  const user = (process.env.EMAIL_BRIDGE_USER || "").trim();
  const password = (process.env.EMAIL_BRIDGE_PASSWORD || "").trim();
  if (!cli.dryRun && (!user || !password)) {
    console.error(
      "Missing EMAIL_BRIDGE_USER or EMAIL_BRIDGE_PASSWORD. Export your Gmail address and App Password, or run with --dry-run."
    );
    process.exit(1);
  }

  const signingSecret = (
    process.env.ARTURO_EXPORT_SIGNING_SECRET ||
    process.env.APPROVAL_SIGNING_SECRET ||
    ""
  ).trim();
  if (!signingSecret) {
    console.error(
      "Refused: APPROVAL_SIGNING_SECRET (or ARTURO_EXPORT_SIGNING_SECRET) is required to verify signed-off export HMAC signatures."
    );
    process.exit(1);
  }

  const config = {
    dir: path.resolve(cli.dir || process.env.ARTURO_SIGNED_OFF_DIRECTORY || path.join(os.homedir(), "Arturo signed-off")),
    singleFile: cli.file,
    statePath: path.resolve(
      cli.statePath || process.env.EMAIL_OUTBOUND_STATE_PATH || path.join(os.homedir(), ".arturo-email-outbound-state.json")
    ),
    user: user || "dry-run@example.com",
    password,
    signingSecret,
    imapHost: (process.env.EMAIL_BRIDGE_HOST || "imap.gmail.com").trim(),
    imapPort: Number.parseInt(process.env.EMAIL_BRIDGE_PORT || "993", 10) || 993,
    draftsMailbox: (process.env.EMAIL_OUTBOUND_DRAFTS_MAILBOX || "[Gmail]/Drafts").trim(),
    smtpHost: (process.env.EMAIL_OUTBOUND_SMTP_HOST || "smtp.gmail.com").trim(),
    smtpPort: Number.parseInt(process.env.EMAIL_OUTBOUND_SMTP_PORT || "465", 10) || 465,
    allowlist: (process.env.EMAIL_OUTBOUND_TO_ALLOWLIST || "").split(",").filter(Boolean),
    mode,
    dryRun: cli.dryRun,
  };

  const summary = await runOnce(config);

  if (cli.watchSeconds) {
    console.log(`Watching ${config.dir} every ${cli.watchSeconds}s (mode: ${config.mode})...`);
    setInterval(() => {
      runOnce(config).catch((err) => {
        console.error(`[${new Date().toISOString()}] Outbound poll error:`, err instanceof Error ? err.message : String(err));
      });
    }, cli.watchSeconds * 1000);
  } else if (summary.rejectedCount > 0) {
    process.exitCode = 1;
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  formatEmailAsSubmissionMarkdown,
  matchesEmailFilter,
  parseRawEmail,
  stripHtmlToText,
} from "./emailParser.mjs";
import { ingestRawEmail, loadBridgeState, saveBridgeState } from "./bridge.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

describe("email-intake-bridge parser and delivery", () => {
  it("decodes RFC 2047 UTF-8 subjects, multipart/alternative, and quoted-printable cleanly", () => {
    const raw = fs.readFileSync(path.join(__dirname, "sample-submission.eml"), "utf8");
    const parsed = parseRawEmail(raw);

    assert.equal(parsed.fromAddress, "aroha@example.com");
    assert.equal(parsed.subject, "[Story] Barnaby the Brave Kākāpō");
    assert.equal(parsed.messageId, "<story-submission-001@example.com>");
    assert.match(parsed.bodyText, /Barnaby the Brave Kakapo/);
    assert.doesNotMatch(parsed.bodyText, /alert\('ignored'\)/);
  });

  it("strips scripts, styles, and tags when only HTML is present", () => {
    const html = "<html><head><style>body{color:red}</style></head><body><h1>Title</h1><script>evil()</script><p>Hello &amp; welcome!</p></body></html>";
    const text = stripHtmlToText(html);
    assert.equal(text, "Title\nHello & welcome!");
  });

  it("enforces sender allowlist and subject prefix deterministically", () => {
    const parsed = {
      from: "Aroha <aroha@example.com>",
      fromAddress: "aroha@example.com",
      subject: "[Story] A friendly fantail",
      date: "",
      messageId: "",
      bodyText: "Once upon a time...",
    };

    assert.equal(matchesEmailFilter(parsed, { fromAllowlist: ["@example.com"], subjectPrefix: "[Story]" }).ok, true);
    assert.equal(matchesEmailFilter(parsed, { fromAllowlist: ["other@example.com"] }).ok, false);
    assert.equal(matchesEmailFilter(parsed, { subjectPrefix: "[Invoice]" }).ok, false);
  });

  it("writes Markdown atomically with untrusted-input provenance and deduplicates repeat UIDs and Message-IDs", () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "arturo-email-bridge-test-"));
    try {
      const outDir = path.join(tmpRoot, "submissions");
      const statePath = path.join(tmpRoot, "state.json");
      const raw = fs.readFileSync(path.join(__dirname, "sample-submission.eml"));
      const state = loadBridgeState(statePath);

      const first = ingestRawEmail({
        rawEmail: raw,
        uid: 42,
        uidValidity: "9001",
        mailbox: "Submissions",
        outDir,
        state,
        filters: { fromAllowlist: ["@example.com"], subjectPrefix: "[Story]" },
        now: Date.UTC(2026, 11, 3, 17, 45, 0),
      });
      assert.equal(first.status, "written");
      saveBridgeState(statePath, state);

      const files = fs.readdirSync(outDir);
      assert.equal(files.length, 1);
      assert.ok(!files[0].startsWith("."));
      const written = fs.readFileSync(first.filePath, "utf8");
      assert.match(written, /External email \(untrusted input/);
      assert.match(written, /Barnaby the Brave Kakapo/);

      // Re-ingesting the same UID or same Message-ID is deduplicated.
      const reloaded = loadBridgeState(statePath);
      const dupUid = ingestRawEmail({
        rawEmail: raw,
        uid: 42,
        uidValidity: "9001",
        mailbox: "Submissions",
        outDir,
        state: reloaded,
      });
      assert.equal(dupUid.status, "skipped");

      const dupMsgId = ingestRawEmail({
        rawEmail: raw,
        uid: 43,
        uidValidity: "9001",
        mailbox: "Submissions",
        outDir,
        state: reloaded,
      });
      assert.equal(dupMsgId.status, "skipped");
      assert.equal(fs.readdirSync(outDir).length, 1);

      const formatted = formatEmailAsSubmissionMarkdown(parseRawEmail(raw), { mailbox: "Submissions", uid: 42 });
      assert.match(formatted, /IMAP UID:\*\* 42/);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});

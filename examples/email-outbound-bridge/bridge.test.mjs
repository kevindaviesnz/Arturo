import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import {
  loadOutboundState,
  processSignedOffFile,
  saveOutboundState,
} from "./bridge.mjs";
import {
  buildReplyRfc2822,
  computeSignedOffExportHmac,
  matchesRecipientAllowlist,
  parseSignedOffMarkdown,
  verifySignedOffExportMac,
} from "./outboundParser.mjs";

const TEST_SECRET = "test-export-signing-secret-000000000000";

function makeSignedOffSample({
  body = "Once upon a time, there was a kiwi named Ken.",
  signedOffBy = "Kevin Davies",
  replyToFrom = "Kevin D <kdaviesnz@gmail.com>",
  secret = TEST_SECRET,
} = {}) {
  const bodySha256 = crypto.createHash("sha256").update(body.trim(), "utf8").digest("hex");
  const fields = {
    business: "Kid's stories",
    functionLabel: "Dialogue Editor",
    taskId: "task-25",
    signedOffBy,
    signedAtText: "4 Dec 2026, 13:25 NZDT",
    resultSha256: "abcdef1234567890",
    bodySha256,
    toHeader: replyToFrom,
    originalSubjectRaw: "A story",
    inReplyTo: "<msg-123@gmail.com>",
  };
  const exportHmac = computeSignedOffExportHmac(fields, secret);
  return [
    "# A story",
    "",
    `- **Business:** ${fields.business}`,
    `- **Function:** ${fields.functionLabel}`,
    `- **Task ID:** ${fields.taskId}`,
    "- **Worker:** Dialogue Polisher",
    `- **Signed off by:** ${fields.signedOffBy}`,
    `- **Signed off at:** ${fields.signedAtText}`,
    `- **Result SHA-256:** ${fields.resultSha256}`,
    `- **Export Body SHA-256:** ${bodySha256}`,
    `- **Export HMAC-SHA256:** ${exportHmac}`,
    `- **Reply-To-From:** ${replyToFrom}`,
    `- **Original-Subject:** ${fields.originalSubjectRaw}`,
    `- **In-Reply-To:** ${fields.inReplyTo}`,
    "- **Source Artefact:** artefact-4@1",
    "",
    "---",
    "",
    body,
    "",
  ].join("\n");
}

describe("email-outbound-bridge", () => {
  it("parses and verifies signed-off files and refuses unsigned or body-tampered drafts", () => {
    const sample = makeSignedOffSample();
    const parsed = parseSignedOffMarkdown(sample);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.toAddress, "kdaviesnz@gmail.com");
    assert.equal(parsed.signedOffBy, "Kevin Davies");
    assert.equal(parsed.inReplyTo, "<msg-123@gmail.com>");
    assert.equal(verifySignedOffExportMac(parsed, TEST_SECRET).ok, true);

    // Unsigned draft refused
    const unsigned = parseSignedOffMarkdown("# Draft\n\n- **Reply-To-From:** a@b.com\n\n---\n\nHello");
    assert.equal(unsigned.ok, false);
    assert.match(unsigned.reason, /human sign-off/i);

    // Body edited after export -> body SHA-256 mismatch refused
    const tamperedBody = sample.replace("kiwi named Ken", "attacker payload");
    const tamperedParsed = parseSignedOffMarkdown(tamperedBody);
    assert.equal(tamperedParsed.ok, false);
    assert.match(tamperedParsed.reason, /body SHA-256/i);

    // Forged recipient with matching body hash -> HMAC mismatch refused
    const forgedRecipient = sample.replace("kdaviesnz@gmail.com", "victim@example.com");
    const forgedParsed = parseSignedOffMarkdown(forgedRecipient);
    assert.equal(forgedParsed.ok, true);
    const macCheck = verifySignedOffExportMac(forgedParsed, TEST_SECRET);
    assert.equal(macCheck.ok, false);
    assert.match(macCheck.reason, /HMAC-SHA256 verification failed/i);

    // Wrong or missing secret -> fail closed
    assert.equal(verifySignedOffExportMac(parsed, "wrong-secret").ok, false);
    assert.equal(verifySignedOffExportMac(parsed, "").ok, false);
  });

  it("builds a properly threaded RFC 2822 reply and enforces recipient allowlists", () => {
    const parsed = parseSignedOffMarkdown(makeSignedOffSample());
    const rfc = buildReplyRfc2822({ fromAddress: "editor@kidsstories.example", parsed });
    assert.match(rfc, /Subject: Re: A story\r\n/);
    assert.match(rfc, /In-Reply-To: <msg-123@gmail\.com>\r\n/);
    assert.match(rfc, /signed off by Kevin Davies/);
    assert.match(rfc, /kiwi named Ken/);

    assert.equal(matchesRecipientAllowlist("kdaviesnz@gmail.com", ["@gmail.com"]).ok, true);
    assert.equal(matchesRecipientAllowlist("other@evil.example", ["kdaviesnz@gmail.com"]).ok, false);
  });

  it("delivers once in draft mode, deduplicates repeats, and rejects forged files", async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "arturo-outbound-bridge-test-"));
    try {
      const mdPath = path.join(tmpRoot, "2026-12-04 task-25.md");
      const forgedPath = path.join(tmpRoot, "2026-12-04 forged.md");
      const statePath = path.join(tmpRoot, "state.json");
      const sample = makeSignedOffSample();
      fs.writeFileSync(mdPath, sample, "utf8");
      fs.writeFileSync(forgedPath, sample.replace("Kevin Davies", "Forged Signer"), "utf8");

      const delivered = [];
      const state = loadOutboundState(statePath);

      // Missing signing secret refuses fail-closed
      const noSecret = await processSignedOffFile({
        filePath: mdPath,
        fromAddress: "kdaviesnz@gmail.com",
        state,
        signingSecret: "",
        mode: "draft",
        deliver: async (payload) => delivered.push(payload),
      });
      assert.equal(noSecret.status, "rejected");
      assert.equal(delivered.length, 0);

      // Forged signer rejected fail-closed
      const forged = await processSignedOffFile({
        filePath: forgedPath,
        fromAddress: "kdaviesnz@gmail.com",
        state,
        signingSecret: TEST_SECRET,
        mode: "draft",
        deliver: async (payload) => delivered.push(payload),
      });
      assert.equal(forged.status, "rejected");
      assert.equal(delivered.length, 0);

      // Authentic export drafted once
      const first = await processSignedOffFile({
        filePath: mdPath,
        fromAddress: "kdaviesnz@gmail.com",
        state,
        signingSecret: TEST_SECRET,
        mode: "draft",
        deliver: async (payload) => delivered.push(payload),
      });
      assert.equal(first.status, "drafted");
      assert.equal(delivered.length, 1);
      saveOutboundState(statePath, state);

      // Repeat run deduplicated
      const reloaded = loadOutboundState(statePath);
      const second = await processSignedOffFile({
        filePath: mdPath,
        fromAddress: "kdaviesnz@gmail.com",
        state: reloaded,
        signingSecret: TEST_SECRET,
        mode: "draft",
        deliver: async (payload) => delivered.push(payload),
      });
      assert.equal(second.status, "skipped");
      assert.equal(delivered.length, 1);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});

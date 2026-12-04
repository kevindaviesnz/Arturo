import assert from "node:assert/strict";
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
  matchesRecipientAllowlist,
  parseSignedOffMarkdown,
} from "./outboundParser.mjs";

const SAMPLE_SIGNED_OFF = [
  "# A story",
  "",
  "- **Business:** Kid's stories",
  "- **Function:** Dialogue Editor",
  "- **Task ID:** task-25",
  "- **Worker:** Dialogue Polisher",
  "- **Signed off by:** Kevin Davies",
  "- **Signed off at:** 4 Dec 2026, 13:25 NZDT",
  "- **Result SHA-256:** abcdef1234567890",
  "- **Reply-To-From:** Kevin D <kdaviesnz@gmail.com>",
  "- **Original-Subject:** A story",
  "- **In-Reply-To:** <msg-123@gmail.com>",
  "- **Source Artefact:** artefact-4@1",
  "",
  "---",
  "",
  "Once upon a time, there was a kiwi named Ken.",
  "",
].join("\n");

describe("email-outbound-bridge", () => {
  it("parses signed-off files and refuses unsigned drafts", () => {
    const parsed = parseSignedOffMarkdown(SAMPLE_SIGNED_OFF);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.toAddress, "kdaviesnz@gmail.com");
    assert.equal(parsed.signedOffBy, "Kevin Davies");
    assert.equal(parsed.inReplyTo, "<msg-123@gmail.com>");

    const unsigned = parseSignedOffMarkdown("# Draft\n\n- **Reply-To-From:** a@b.com\n\n---\n\nHello");
    assert.equal(unsigned.ok, false);
    assert.match(unsigned.reason, /human sign-off/i);
  });

  it("builds a properly threaded RFC 2822 reply and enforces recipient allowlists", () => {
    const parsed = parseSignedOffMarkdown(SAMPLE_SIGNED_OFF);
    const rfc = buildReplyRfc2822({ fromAddress: "editor@kidsstories.example", parsed });
    assert.match(rfc, /Subject: Re: A story\r\n/);
    assert.match(rfc, /In-Reply-To: <msg-123@gmail\.com>\r\n/);
    assert.match(rfc, /signed off by Kevin Davies/);
    assert.match(rfc, /kiwi named Ken/);

    assert.equal(matchesRecipientAllowlist("kdaviesnz@gmail.com", ["@gmail.com"]).ok, true);
    assert.equal(matchesRecipientAllowlist("other@evil.example", ["kdaviesnz@gmail.com"]).ok, false);
  });

  it("delivers once in draft mode and deduplicates repeat runs", async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "arturo-outbound-bridge-test-"));
    try {
      const mdPath = path.join(tmpRoot, "2026-12-04 task-25.md");
      const statePath = path.join(tmpRoot, "state.json");
      fs.writeFileSync(mdPath, SAMPLE_SIGNED_OFF, "utf8");

      const delivered = [];
      const state = loadOutboundState(statePath);

      const first = await processSignedOffFile({
        filePath: mdPath,
        fromAddress: "kdaviesnz@gmail.com",
        state,
        mode: "draft",
        deliver: async (payload) => {
          delivered.push(payload);
        },
      });
      assert.equal(first.status, "drafted");
      assert.equal(delivered.length, 1);
      saveOutboundState(statePath, state);

      const reloaded = loadOutboundState(statePath);
      const second = await processSignedOffFile({
        filePath: mdPath,
        fromAddress: "kdaviesnz@gmail.com",
        state: reloaded,
        mode: "draft",
        deliver: async (payload) => {
          delivered.push(payload);
        },
      });
      assert.equal(second.status, "skipped");
      assert.equal(delivered.length, 1);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});

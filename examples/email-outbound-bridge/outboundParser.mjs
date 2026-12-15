/**
 * Pure parser, integrity verifier, and RFC 2822 reply builder for signed-off
 * Arturo Markdown files exported into `~/Arturo signed-off/`.
 *
 * Security invariants:
 * - Refuses any file that does not carry explicit `Signed off by:`,
 *   `Result SHA-256:`, `Export Body SHA-256:`, and `Export HMAC-SHA256:` metadata.
 * - Recomputes SHA-256 over the exact Markdown body and fails closed on mismatch.
 * - Verifies the domain-separated HMAC-SHA256 using `crypto.timingSafeEqual` so
 *   folder contents alone can never forge a signed-off reply.
 * - Sanitizes CR/LF from every header field to prevent SMTP/IMAP header injection.
 */

import crypto from "node:crypto";

function stripHeaderNewlines(value) {
  return String(value || "").replace(/[\r\n]+/g, " ").trim();
}

export function extractEmailAddress(headerValue) {
  const bracket = String(headerValue || "").match(/<([^>\s]+@[^>\s]+)>/);
  if (bracket) return bracket[1].trim().toLowerCase();
  const bare = String(headerValue || "").match(/([^\s<>,"']+@[^\s<>,"']+)/);
  return bare ? bare[1].trim().toLowerCase() : "";
}

/**
 * Parses one signed-off Markdown file written by Arturo's `signedOffExport.ts`.
 * Returns `{ ok: false, reason }` if required sign-off or reply metadata is missing.
 */
export function parseSignedOffMarkdown(markdown) {
  const text = String(markdown || "");
  const sepIndex = text.indexOf("\n---\n");
  if (sepIndex === -1) {
    return { ok: false, reason: "missing metadata separator" };
  }
  const head = text.slice(0, sepIndex);
  const body = text.slice(sepIndex + "\n---\n".length).trim();
  if (!body) {
    return { ok: false, reason: "empty signed-off body" };
  }

  const readField = (label) => {
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = head.match(new RegExp(`^-\\s+\\*\\*${escaped}:\\*\\*\\s+(.+)$`, "m"));
    return match?.[1]?.trim();
  };

  const signedOffBy = readField("Signed off by");
  const signedAtText = readField("Signed off at") || "";
  const resultSha256 = readField("Result SHA-256");
  const exportBodySha256 = readField("Export Body SHA-256");
  const exportHmac = readField("Export HMAC-SHA256");
  if (!signedOffBy || !resultSha256) {
    return { ok: false, reason: "file is missing human sign-off metadata" };
  }

  const actualBodySha256 = crypto.createHash("sha256").update(body, "utf8").digest("hex");
  if (!exportBodySha256 || exportBodySha256.toLowerCase() !== actualBodySha256) {
    return { ok: false, reason: "export body SHA-256 is missing or does not match body" };
  }
  if (!exportHmac) {
    return { ok: false, reason: "file is missing Export HMAC-SHA256 signature" };
  }

  const replyToFrom = readField("Reply-To-From");
  const toAddress = extractEmailAddress(replyToFrom);
  if (!toAddress) {
    return { ok: false, reason: "no originating email sender (not an email submission)" };
  }

  const originalSubjectRaw = readField("Original-Subject");
  const originalSubject = originalSubjectRaw || head.match(/^#\s+(.+)$/m)?.[1]?.trim() || "Your submission";
  const inReplyTo = readField("In-Reply-To");
  const business = readField("Business") || "Arturo";
  const functionLabel = readField("Function") || "";
  const taskId = readField("Task ID") || "";

  return {
    ok: true,
    signedOffBy: stripHeaderNewlines(signedOffBy),
    signedAtText: stripHeaderNewlines(signedAtText),
    resultSha256: stripHeaderNewlines(resultSha256),
    bodySha256: actualBodySha256,
    exportHmac: stripHeaderNewlines(exportHmac),
    toHeader: stripHeaderNewlines(replyToFrom),
    toAddress,
    originalSubject: stripHeaderNewlines(originalSubject),
    originalSubjectRaw: originalSubjectRaw ? stripHeaderNewlines(originalSubjectRaw) : undefined,
    inReplyTo: inReplyTo ? stripHeaderNewlines(inReplyTo) : undefined,
    business: stripHeaderNewlines(business),
    functionLabel: stripHeaderNewlines(functionLabel),
    taskId: stripHeaderNewlines(taskId),
    body,
  };
}

/** Computes the expected domain-separated HMAC-SHA256 for a parsed signed-off export. */
export function computeSignedOffExportHmac(parsed, secret) {
  const payload = JSON.stringify({
    purpose: "signed-off-export",
    version: 1,
    businessName: parsed.business,
    functionLabel: parsed.functionLabel,
    taskId: parsed.taskId,
    signedOffBy: parsed.signedOffBy,
    signedAtText: parsed.signedAtText,
    resultSha256: parsed.resultSha256,
    bodySha256: parsed.bodySha256,
    replyToFrom: parsed.toHeader ?? null,
    originalSubject: parsed.originalSubjectRaw ?? null,
    inReplyTo: parsed.inReplyTo ?? null,
  });
  return crypto.createHmac("sha256", secret).update(payload, "utf8").digest("hex");
}

/** Verifies the export HMAC-SHA256 in constant time; fails closed when secret or MAC is invalid. */
export function verifySignedOffExportMac(parsed, secret) {
  if (!secret || typeof secret !== "string" || secret.trim().length === 0) {
    return {
      ok: false,
      reason: "missing APPROVAL_SIGNING_SECRET / ARTURO_EXPORT_SIGNING_SECRET to verify export HMAC",
    };
  }
  const expected = computeSignedOffExportHmac(parsed, secret);
  const actualBuf = Buffer.from(String(parsed.exportHmac || ""), "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");
  if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
    return {
      ok: false,
      reason: "Export HMAC-SHA256 verification failed (file may have been modified or forged)",
    };
  }
  return { ok: true };
}

/** Checks optional recipient allowlist (`EMAIL_OUTBOUND_TO_ALLOWLIST`). */
export function matchesRecipientAllowlist(toAddress, allowlist = []) {
  const rules = allowlist.map((r) => r.trim().toLowerCase()).filter(Boolean);
  if (rules.length === 0) return { ok: true };
  const allowed = rules.some((rule) =>
    rule.startsWith("@") ? toAddress.endsWith(rule) : toAddress === rule
  );
  return allowed
    ? { ok: true }
    : { ok: false, reason: `recipient "${toAddress}" is not in EMAIL_OUTBOUND_TO_ALLOWLIST` };
}

/** Builds a clean, properly threaded RFC 2822 reply message (CRLF line endings). */
export function buildReplyRfc2822({ fromAddress, parsed, now = Date.now() }) {
  const replySubject = /^re:/i.test(parsed.originalSubject)
    ? parsed.originalSubject
    : `Re: ${parsed.originalSubject}`;

  const headers = [
    `From: ${stripHeaderNewlines(fromAddress)}`,
    `To: ${parsed.toHeader}`,
    `Subject: ${stripHeaderNewlines(replySubject)}`,
    `Date: ${new Date(now).toUTCString()}`,
    ...(parsed.inReplyTo ? [`In-Reply-To: ${parsed.inReplyTo}`, `References: ${parsed.inReplyTo}`] : []),
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: 8bit",
  ];

  const intro = `Hi,\n\nThank you for your submission to ${parsed.business}. Here is our edited version (reviewed and signed off by ${parsed.signedOffBy}):\n\n`;
  const cleanBody = parsed.body.replace(/\r?\n/g, "\r\n");
  return `${headers.join("\r\n")}\r\n\r\n${intro.replace(/\n/g, "\r\n")}${cleanBody}\r\n`;
}

/**
 * Pure parser and RFC 2822 reply builder for signed-off Arturo Markdown files
 * exported into `~/Arturo signed-off/`.
 *
 * Security invariants:
 * - Refuses any file that does not carry explicit `Signed off by:` and
 *   `Result SHA-256:` metadata (fail-closed against unsigned drafts).
 * - Sanitizes CR/LF from every header field to prevent SMTP/IMAP header injection.
 */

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
  const resultSha256 = readField("Result SHA-256");
  if (!signedOffBy || !resultSha256) {
    return { ok: false, reason: "file is missing human sign-off metadata" };
  }

  const replyToFrom = readField("Reply-To-From");
  const toAddress = extractEmailAddress(replyToFrom);
  if (!toAddress) {
    return { ok: false, reason: "no originating email sender (not an email submission)" };
  }

  const originalSubject = readField("Original-Subject") || head.match(/^#\s+(.+)$/m)?.[1]?.trim() || "Your submission";
  const inReplyTo = readField("In-Reply-To");
  const business = readField("Business") || "Arturo";
  const taskId = readField("Task ID") || "";

  return {
    ok: true,
    signedOffBy: stripHeaderNewlines(signedOffBy),
    resultSha256: stripHeaderNewlines(resultSha256),
    toHeader: stripHeaderNewlines(replyToFrom),
    toAddress,
    originalSubject: stripHeaderNewlines(originalSubject),
    inReplyTo: inReplyTo ? stripHeaderNewlines(inReplyTo) : undefined,
    business: stripHeaderNewlines(business),
    taskId: stripHeaderNewlines(taskId),
    body,
  };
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

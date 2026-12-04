/**
 * Zero-dependency TLS transports for the Arturo outbound email bridge:
 *   1. `appendGmailDraft`: saves an RFC 2822 reply into Gmail's `[Gmail]/Drafts`
 *      folder over TLS IMAP (port 993) — SAFE DEFAULT so a human clicks Send.
 *   2. `sendSmtpMail`: sends over TLS SMTP (port 465) ONLY when the operator
 *      explicitly opts in with `--send` + `EMAIL_OUTBOUND_ALLOW_SEND=true`.
 */

import tls from "node:tls";

function quoteImap(value) {
  return `"${String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/** Appends one RFC 2822 message into the Gmail Drafts mailbox over TLS IMAP. */
export function appendGmailDraft({
  host = "imap.gmail.com",
  port = 993,
  user,
  password,
  draftsMailbox = "[Gmail]/Drafts",
  rawMessage,
  timeoutMs = 20_000,
}) {
  const payload = Buffer.from(rawMessage, "utf8");
  return new Promise((resolve, reject) => {
    const socket = tls.connect({ host, port, servername: host, rejectUnauthorized: true });
    let buffer = "";
    let stage = "greeting";
    let settled = false;

    const finish = (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (!socket.destroyed) socket.destroy();
      if (err) reject(err);
      else resolve();
    };

    const timer = setTimeout(() => finish(new Error(`IMAP draft append to ${host} timed out.`)), timeoutMs);

    socket.on("error", (err) => finish(err));
    socket.on("close", () => {
      if (!settled) finish(new Error("IMAP connection closed before draft was saved."));
    });

    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      while (buffer.includes("\r\n")) {
        const idx = buffer.indexOf("\r\n");
        const line = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);

        if (stage === "greeting") {
          if (/^\*\s+OK\b/i.test(line)) {
            stage = "login";
            socket.write(`A0001 LOGIN ${quoteImap(user)} ${quoteImap(password)}\r\n`);
          } else if (/^\*\s+(?:NO|BAD|BYE)\b/i.test(line)) {
            finish(new Error(`IMAP greeting rejected: ${line}`));
            return;
          }
        } else if (stage === "login" && line.startsWith("A0001 ")) {
          if (/^A0001 OK\b/i.test(line)) {
            stage = "append-wait";
            socket.write(`A0002 APPEND ${quoteImap(draftsMailbox)} (\\Draft) {${payload.length}}\r\n`);
          } else {
            finish(new Error(`IMAP login failed: ${line}`));
            return;
          }
        } else if (stage === "append-wait") {
          if (line.startsWith("+")) {
            stage = "append-done";
            socket.write(payload);
            socket.write("\r\n");
          } else if (line.startsWith("A0002 ")) {
            finish(new Error(`IMAP APPEND refused: ${line}`));
            return;
          }
        } else if (stage === "append-done" && line.startsWith("A0002 ")) {
          if (/^A0002 OK\b/i.test(line)) {
            stage = "logout";
            socket.write("A0003 LOGOUT\r\n");
          } else {
            finish(new Error(`IMAP APPEND failed: ${line}`));
            return;
          }
        } else if (stage === "logout" && line.startsWith("A0003 ")) {
          finish(null);
          return;
        }
      }
    });
  });
}

/** Sends one RFC 2822 message over implicit TLS SMTP (port 465). */
export function sendSmtpMail({
  host = "smtp.gmail.com",
  port = 465,
  user,
  password,
  from,
  to,
  rawMessage,
  timeoutMs = 20_000,
}) {
  // Dot-stuff lines starting with '.' per RFC 5321 section 4.5.2.
  const dotStuffed = rawMessage.replace(/(^|\r\n)\./g, "$1..");
  return new Promise((resolve, reject) => {
    const socket = tls.connect({ host, port, servername: host, rejectUnauthorized: true });
    let buffer = "";
    let settled = false;
    const steps = [
      { expect: 220, send: () => "EHLO arturo-bridge.local\r\n" },
      { expect: 250, send: () => "AUTH LOGIN\r\n" },
      { expect: 334, send: () => `${Buffer.from(user, "utf8").toString("base64")}\r\n` },
      { expect: 334, send: () => `${Buffer.from(password, "utf8").toString("base64")}\r\n` },
      { expect: 235, send: () => `MAIL FROM:<${from}>\r\n` },
      { expect: 250, send: () => `RCPT TO:<${to}>\r\n` },
      { expect: 250, send: () => "DATA\r\n" },
      { expect: 354, send: () => `${dotStuffed}\r\n.\r\n` },
      { expect: 250, send: () => "QUIT\r\n" },
      { expect: 221, send: () => null },
    ];
    let stepIndex = 0;

    const finish = (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (!socket.destroyed) socket.destroy();
      if (err) reject(err);
      else resolve();
    };

    const timer = setTimeout(() => finish(new Error(`SMTP send to ${host} timed out.`)), timeoutMs);
    socket.on("error", (err) => finish(err));
    socket.on("close", () => {
      if (!settled) finish(new Error("SMTP connection closed unexpectedly."));
    });

    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      while (buffer.includes("\r\n")) {
        const idx = buffer.indexOf("\r\n");
        const line = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        // Multi-line SMTP reply (e.g. `250-SIZE ...`) continues until `250 ...`.
        if (/^\d{3}-/.test(line)) continue;
        const code = Number.parseInt(line.slice(0, 3), 10);
        const current = steps[stepIndex];
        if (!current) {
          finish(null);
          return;
        }
        if (code !== current.expect) {
          finish(new Error(`SMTP error (expected ${current.expect}, got ${line})`));
          return;
        }
        const nextCmd = current.send();
        stepIndex += 1;
        if (nextCmd === null) {
          finish(null);
          return;
        }
        socket.write(nextCmd);
      }
    });
  });
}

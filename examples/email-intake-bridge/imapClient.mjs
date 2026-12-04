/**
 * Minimal, strictly read-only TLS IMAP client using Node's built-in `node:tls`.
 *
 * Security invariants:
 * - Always connects over TLS with certificate verification enabled.
 * - Uses `EXAMINE` (read-only) rather than `SELECT` and `BODY.PEEK[]` so it
 *   never deletes, moves, sends, or even alters `\Seen` flags on the mailbox.
 * - Enforces per-command timeouts so a stalled mail server never hangs cron.
 */

import tls from "node:tls";

function quoteImapString(value) {
  return `"${String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/**
 * Splits a raw IMAP response buffer into complete logical chunks (lines plus
 * any trailing `{N}\r\n<N bytes>` literal payloads). Returns parsed lines and
 * any incomplete remainder buffer.
 */
function consumeImapFrames(buffer) {
  const frames = [];
  let offset = 0;

  while (offset < buffer.length) {
    const crlf = buffer.indexOf("\r\n", offset);
    if (crlf === -1) break;

    const line = buffer.subarray(offset, crlf).toString("utf8");
    const literalMatch = line.match(/\{(\d+)\}$/);
    if (literalMatch) {
      const literalBytes = Number.parseInt(literalMatch[1], 10);
      const literalStart = crlf + 2;
      const literalEnd = literalStart + literalBytes;
      if (literalEnd > buffer.length) {
        break; // Wait for the full literal payload to arrive.
      }
      frames.push({
        line,
        literal: buffer.subarray(literalStart, literalEnd),
      });
      offset = literalEnd;
      // Consume trailing CRLF after a literal if followed immediately by line end.
      if (buffer[offset] === 0x0d && buffer[offset + 1] === 0x0a) {
        offset += 2;
      }
      continue;
    }

    frames.push({ line, literal: undefined });
    offset = crlf + 2;
  }

  return { frames, remainder: buffer.subarray(offset) };
}

export class ReadOnlyImapClient {
  constructor({ host, port = 993, timeoutMs = 20_000 }) {
    this.host = host;
    this.port = port;
    this.timeoutMs = timeoutMs;
    this.socket = undefined;
    this.buffer = Buffer.alloc(0);
    this.tagCounter = 0;
    this.pending = undefined;
    this.frames = [];
  }

  connect() {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.destroy();
        reject(new Error(`IMAP connection to ${this.host}:${this.port} timed out.`));
      }, this.timeoutMs);

      const socket = tls.connect({
        host: this.host,
        port: this.port,
        servername: this.host,
        rejectUnauthorized: true,
      });
      this.socket = socket;

      const onGreeting = (chunk) => {
        this.buffer = Buffer.concat([this.buffer, chunk]);
        const { frames, remainder } = consumeImapFrames(this.buffer);
        this.buffer = remainder;
        for (const frame of frames) {
          if (/^\*\s+OK\b/i.test(frame.line)) {
            clearTimeout(timer);
            socket.off("data", onGreeting);
            socket.on("data", (data) => this.#onData(data));
            resolve();
            return;
          }
          if (/^\*\s+(?:NO|BAD|BYE)\b/i.test(frame.line)) {
            clearTimeout(timer);
            this.destroy();
            reject(new Error(`IMAP server rejected connection: ${frame.line}`));
            return;
          }
        }
      };

      socket.on("data", onGreeting);
      socket.on("error", (err) => {
        clearTimeout(timer);
        if (this.pending) {
          const { reject: rej } = this.pending;
          this.pending = undefined;
          rej(err);
        } else {
          reject(err);
        }
      });
      socket.on("close", () => {
        if (this.pending) {
          const { reject: rej } = this.pending;
          this.pending = undefined;
          rej(new Error("IMAP connection closed unexpectedly."));
        }
      });
    });
  }

  #onData(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    const { frames, remainder } = consumeImapFrames(this.buffer);
    this.buffer = remainder;
    for (const frame of frames) {
      this.frames.push(frame);
      if (this.pending && frame.line.startsWith(`${this.pending.tag} `)) {
        const done = this.pending;
        this.pending = undefined;
        clearTimeout(done.timer);
        const collected = this.frames.splice(0, this.frames.length);
        const statusLine = frame.line.slice(done.tag.length + 1);
        if (/^OK\b/i.test(statusLine)) {
          done.resolve({ statusLine, frames: collected });
        } else {
          done.reject(new Error(`IMAP command failed: ${statusLine}`));
        }
      }
    }
  }

  #sendCommand(command) {
    if (!this.socket || this.socket.destroyed) {
      return Promise.reject(new Error("IMAP socket is not connected."));
    }
    this.tagCounter += 1;
    const tag = `A${String(this.tagCounter).padStart(4, "0")}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending = undefined;
        reject(new Error(`IMAP command timed out (${tag}).`));
      }, this.timeoutMs);

      this.pending = { tag, resolve, reject, timer };
      this.frames = [];
      this.socket.write(`${tag} ${command}\r\n`);
    });
  }

  async login(user, password) {
    await this.#sendCommand(`LOGIN ${quoteImapString(user)} ${quoteImapString(password)}`);
  }

  /** Opens a mailbox strictly read-only (`EXAMINE`) and returns its UIDVALIDITY. */
  async examine(mailbox) {
    const res = await this.#sendCommand(`EXAMINE ${quoteImapString(mailbox)}`);
    let uidValidity = "0";
    for (const frame of res.frames) {
      const match = frame.line.match(/UIDVALIDITY\s+(\d+)/i);
      if (match) {
        uidValidity = match[1];
        break;
      }
    }
    return { uidValidity };
  }

  /** Lists all message UIDs currently in the examined mailbox (oldest first). */
  async searchAllUids() {
    const res = await this.#sendCommand("UID SEARCH ALL");
    const uids = [];
    for (const frame of res.frames) {
      const match = frame.line.match(/^\*\s+SEARCH(?:\s+(.*))?$/i);
      if (match && match[1]) {
        for (const token of match[1].trim().split(/\s+/)) {
          const n = Number.parseInt(token, 10);
          if (Number.isFinite(n) && n > 0) uids.push(n);
        }
      }
    }
    return uids;
  }

  /** Fetches one raw RFC 2822 message without marking it as seen (`BODY.PEEK[]`). */
  async fetchRawMessage(uid) {
    const res = await this.#sendCommand(`UID FETCH ${uid} (BODY.PEEK[])`);
    for (const frame of res.frames) {
      if (frame.literal && frame.literal.length > 0) {
        return frame.literal;
      }
    }
    return undefined;
  }

  async logout() {
    try {
      await this.#sendCommand("LOGOUT");
    } catch {
      // Best-effort clean disconnect.
    } finally {
      this.destroy();
    }
  }

  destroy() {
    if (this.socket && !this.socket.destroyed) {
      this.socket.destroy();
    }
    this.socket = undefined;
  }
}

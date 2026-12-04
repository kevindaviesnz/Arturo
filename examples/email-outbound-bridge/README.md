# Arturo Outbound Email Bridge (Signed-Off -> Gmail Drafts / SMTP)

The mirror image of `examples/email-intake-bridge/`: runs **completely outside Arturo**, watches **`~/Arturo signed-off/`**, and turns human-signed-off email stories into threaded **Gmail Drafts** (safe default!) or live SMTP replies (`--send`).

## Security guarantees

- **Human sign-off required:** Arturo only writes to `~/Arturo signed-off/` inside `signOffTaskResult` after a verified human `/task signoff`. Unsigned AI drafts and AI-only acceptances never enter this folder.
- **Draft-first by default:** Without `--send`, replies are appended to **`[Gmail]/Drafts`** over TLS IMAP so you can review and click Send inside Gmail.
- **Explicit double opt-in to send:** Sending live over TLS SMTP requires **both** `--send` and `EMAIL_OUTBOUND_ALLOW_SEND=true` (plus optional `EMAIL_OUTBOUND_TO_ALLOWLIST`).
- **Deduplicated:** Tracks `(filePath | Result SHA-256)` in `~/.arturo-email-outbound-state.json` (`0600`) so the same signed-off story is never drafted or sent twice.

## Usage

### 1. Safe default — save signed-off replies into Gmail Drafts
Uses the exact same `EMAIL_BRIDGE_USER` and `EMAIL_BRIDGE_PASSWORD` (Google App Password) as the intake bridge:

```bash
node examples/email-outbound-bridge/bridge.mjs --watch 30
```

Now sign off a finished story in Arturo (e.g. `/task signoff task-25 --as "Kevin Davies"`). Within 30 seconds a threaded reply draft (`Re: A story`) appears in your Gmail **Drafts** folder!

### 2. Dry-run preview (no Gmail login required)

```bash
node examples/email-outbound-bridge/bridge.mjs --dry-run
```

### 3. Live send mode (explicit opt-in)

```bash
EMAIL_OUTBOUND_ALLOW_SEND=true \
EMAIL_OUTBOUND_TO_ALLOWLIST="kdaviesnz@gmail.com" \
node examples/email-outbound-bridge/bridge.mjs --send
```

## Run tests

```bash
node --test examples/email-outbound-bridge/bridge.test.mjs
```

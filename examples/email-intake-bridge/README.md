# Arturo Email-to-Folder Intake Bridge (Gmail / IMAP Reference)

This standalone, zero-dependency bridge connects a **Gmail label** (or any TLS IMAP folder) to an Arturo `/artefact watch` folder without ever giving Arturo your mailbox password or OAuth tokens.

## Why a decoupled bridge?

- **Zero credential blast radius inside Arturo:** Arturo never touches your email credentials and cannot read or send mail on its own.
- **Third-party extensibility:** Any external script (Gmail, Outlook, Slack, web forms, Zapier/n8n) can follow the exact same **watched-folder contract**:
  1. Write to a hidden `.tmp-*.md` file first (Arturo ignores hidden files).
  2. Atomically rename to `<name>.md` (or `.txt`, `.docx`, `.csv`, `.json`) under 2 MB.
  3. Never create symlinks inside the watched folder.
  4. Arturo hashes every file with SHA-256, marks its content as untrusted data, and routes it through your governed Function / signed route.

## 1. Test offline in 2 seconds (no mailbox needed)

Assuming Arturo is already watching `~/Arturo submissions` via `/artefact watch add`:

```bash
node examples/email-intake-bridge/bridge.mjs \
  --from-eml examples/email-intake-bridge/sample-submission.eml \
  --out "$HOME/Arturo submissions"
```

Wait ~15 seconds, then run `/tasks` and `/artefacts` in Arturo.

## 2. Connect to Gmail (read-only)

1. In Gmail, create a label called **`Submissions`** (and optionally a Gmail filter that applies `Submissions` to emails with `[Story]` in the subject or from approved writers).
2. In your Google Account (with 2-Step Verification enabled), create a **Google App Password** (*Security -> App passwords*). Never use your main Google password.
3. First, mark any emails already sitting in `Submissions` as already seen so only **new** emails are processed:

```bash
export EMAIL_BRIDGE_USER="you@gmail.com"
export EMAIL_BRIDGE_PASSWORD="your-16-char-app-password"
export EMAIL_BRIDGE_MAILBOX="Submissions"
export EMAIL_BRIDGE_OUT_DIR="$HOME/Arturo submissions"

# Optional deterministic filters:
# export EMAIL_BRIDGE_FROM_ALLOWLIST="@yourwriters.org,aroha@example.com"
# export EMAIL_BRIDGE_SUBJECT_PREFIX="[Story]"

node examples/email-intake-bridge/bridge.mjs --seed-existing
```

4. Poll once (great for `cron`) or keep watching every 60 seconds in its own terminal:

```bash
node examples/email-intake-bridge/bridge.mjs --watch 60
```

## Security properties of this bridge

- Connects strictly over **TLS** (`rejectUnauthorized: true`, port `993`).
- Opens the mailbox strictly **read-only** (`EXAMINE` + `BODY.PEEK[]`) — never deletes, moves, sends, or changes `\Seen` flags.
- Strips `<script>`, `<style>`, and HTML tags when only an HTML part is present.
- Caps each run to 5 emails by default (`EMAIL_BRIDGE_MAX_PER_RUN`) and deduplicates by IMAP `(mailbox, UIDVALIDITY, UID)` plus `Message-ID` in `~/.arturo-email-bridge-state.json` (`0600`).
- Writes atomically via hidden `.tmp-*.md` rename so Arturo never reads a half-written file.

## Run tests

```bash
node --test examples/email-intake-bridge/bridge.test.mjs
```

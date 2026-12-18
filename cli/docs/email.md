# Using email with Arturo

Arturo can process incoming emails and prepare threaded replies without ever
holding your mailbox password or letting an AI Worker connect to your inbox.

Instead of giving AI Workers direct mail access, Arturo uses **two small,
zero-dependency bridges** outside the Arturo process, separated by two plain
folders on your computer:

```text
Gmail label (read-only IMAP)
  → examples/email-intake-bridge
  → ~/Arturo submissions/               (untrusted inbound files)
  → /artefact watch  →  Arturo Functions & Workers
  → human /task signoff                 (explicit human gate)
  → ~/Arturo signed-off/<business>/<function>/
  → examples/email-outbound-bridge
  → [Gmail]/Drafts                      (safe default — human clicks Send)
```

## Security boundary

- **No mailbox credentials inside Arturo.** Your email address and Google App
  Password live only in the external bridge terminal's environment variables,
  never in Arturo's database or `.env` for the bridges. The optional SMTP review-notification transport merged from former Tutorial 007 at the end of this guide is the exception: it uses its own dedicated account credentials in Arturo's untracked `.env`, never a production mailbox password.
- **Inbound mail is untrusted data, readable only by authorised Workers.** The
  intake bridge strips HTML/scripts, attaches an untrusted-input provenance
  header, and writes Markdown files into your watched folder. Arturo registers
  incoming email files as `kind: "email"` Artefacts and refuses (fail-closed)
  to route or execute them on any Worker that does not explicitly hold the
  `email-read` permission. Grant `email-read` only to a dedicated intake Worker
  (such as an `assistant` Mail Desk Worker):

```text
/add-ai-worker "Mail Desk" --archetype assistant --email-read
```

  Or grant/revoke it later (human signer required):

```text
/workers grant "Mail Desk" email-read "Your Name"
/workers revoke "Mail Desk" email-read "Your Name"
```

  Downstream Workers (writers, fact-checkers, editors) never need `email-read`
  and never see raw inbox payloads or sender PII, while Arturo still traces
  reply threading metadata automatically at human sign-off.
- **Only human-signed-off results leave Arturo.** Unsigned drafts and AI-only
  acceptances are **never** written to `~/Arturo signed-off/`. Only a real
  human `/task signoff` exports there.
- **Drafts by default.** The outbound bridge saves threaded replies into
  `[Gmail]/Drafts` so a person reads the message and clicks Send. Automatic SMTP
  sending requires both `--send` and `EMAIL_OUTBOUND_ALLOW_SEND=true`.

## Prerequisites

1. A working Arturo setup (`npm run ui` from `cli/`) with at least one
   Business Function and Worker ready to handle incoming files.
2. For Gmail (or any IMAP/SMTP mailbox):
   - **2-Step Verification** turned on for your Google account.
   - A 16-character **Google App Password** created at
     `myaccount.google.com/apppasswords` (for example named `Arturo Bridge`).
   - A dedicated Gmail label (for example `Submissions`) with a Gmail filter so
     only emails you choose enter the pipeline.
   - IMAP enabled in Gmail Settings → Forwarding and POP/IMAP.

No extra `npm install` packages are needed — both bridges use built-in Node.js
`node:tls` only.

## 1. Test offline first (optional)

Before connecting a live mailbox, you can test the watched-folder intake with
the bundled `.eml` fixture.

In Arturo, watch a submissions folder for your entry Function:

```text
/artefact watch "$HOME/Arturo submissions" --function "Story Writing" --task "Polish this submitted draft while keeping the author's plot and characters intact."
```

In a second terminal from the repository root, feed the sample email file into
that folder:

```zsh
node examples/email-intake-bridge/bridge.mjs \
  --from-eml examples/email-intake-bridge/sample-submission.eml \
  --out "$HOME/Arturo submissions"
```

Verify in Arturo with `/artefacts` and `/tasks` that the file was registered as
an Artefact and queued for your Function.

## 2. Connect live inbound email (read-only IMAP)

In a second terminal from the repository root, export your bridge settings
(substitute your own Gmail address, 16-character App Password, and label):

```zsh
export EMAIL_BRIDGE_USER="you@gmail.com"
export EMAIL_BRIDGE_PASSWORD="xxxx xxxx xxxx xxxx"
export EMAIL_BRIDGE_MAILBOX="Submissions"
export EMAIL_BRIDGE_OUT_DIR="$HOME/Arturo submissions"
```

Optional deterministic filters (all checked before any file is written):

- `EMAIL_BRIDGE_ALLOWLIST` — comma-separated allowed sender addresses or
  `@domain.com` suffixes.
- `EMAIL_BRIDGE_SUBJECT_PREFIX` — only ingest emails whose subject starts with
  this prefix (for example `[Story]`).
- `EMAIL_BRIDGE_HOST` / `EMAIL_BRIDGE_PORT` — defaults to `imap.gmail.com` /
  `993`.

First, verify your TLS login and mark any existing messages in the label as
already seen so old mail is not re-ingested:

```zsh
node examples/email-intake-bridge/bridge.mjs --seed-existing
```

Then start polling (read-only `EXAMINE` — the bridge never marks mail read,
moves, or deletes anything):

```zsh
node examples/email-intake-bridge/bridge.mjs --watch 30
```

Send a test email that matches your Gmail label. Within 30 seconds the bridge
writes a Markdown file into `~/Arturo submissions/`, and Arturo's
`/artefact watch` picks it up automatically.

### Verify inbound delivery

- Run `/governance` or `/overview` in Arturo to confirm your watched folder is
  active.
- Run `/tasks` to see the Task created for the incoming email (and any
  downstream pass-on steps).
- Run `/task inspect <task-id>` to read the AI Worker's result. Remember:
  completed AI output is **unverified model synthesis** until a person reads and
  signs it off.

## 3. Sign off finished work and save a Gmail Draft

When you are satisfied with a finished result, sign it off in Arturo (for a
multi-step route, sign upstream Tasks in order first):

```text
/task signoff <task-id> --as "Your Name"
```

When a person signs off a Task, Arturo automatically:

1. Verifies that a real human sign-off is recorded on the Task.
2. Walks backward along `sourceTaskId` (up to 12 steps) to trace whether the
   chain started from an email-intake Artefact, and preserves `Reply-To-From`,
   `Original-Subject`, and `In-Reply-To`.
3. Writes a private Markdown package to:

```text
~/Arturo signed-off/<business>/<function>/<YYYY-MM-DD> <task-id>.md
```

Arturo prints the exact path (`Signed-off copy saved to ...`) in the sign-off
confirmation.

### Preview and create the threaded Gmail Draft

Point the outbound bridge at the **final Function's** folder inside
`~/Arturo signed-off/` so intermediate step sign-offs are kept for audit without
becoming separate email replies.

First preview with `--dry-run` (writes nothing to Gmail):

```zsh
node examples/email-outbound-bridge/bridge.mjs \
  --dir "$HOME/Arturo signed-off/<Business-Name>/<Final-Function>" \
  --dry-run
```

If the recipient and `Re: <subject>` look right, run without `--dry-run` to
append the threaded reply to **`[Gmail]/Drafts`**:

```zsh
node examples/email-outbound-bridge/bridge.mjs \
  --dir "$HOME/Arturo signed-off/<Business-Name>/<Final-Function>"
```

Or keep it watching continuously:

```zsh
node examples/email-outbound-bridge/bridge.mjs \
  --dir "$HOME/Arturo signed-off/<Business-Name>/<Final-Function>" \
  --watch 30
```

Open Gmail's **Drafts** folder to review the threaded reply and click **Send**
yourself. Each `(filePath, resultSha256)` pair is recorded in
`~/.arturo-email-outbound-state.json` (`0600`) so the same signed-off Task is
never drafted twice.

## 4. Optional: direct SMTP sending

Only enable direct sending when you have already tested Draft mode and want
signed-off files to send automatically over TLS SMTP (port 465). You can also
restrict recipients with `EMAIL_OUTBOUND_TO_ALLOWLIST`:

```zsh
EMAIL_OUTBOUND_ALLOW_SEND=true \
EMAIL_OUTBOUND_TO_ALLOWLIST="you@gmail.com,@example.com" \
node examples/email-outbound-bridge/bridge.mjs \
  --dir "$HOME/Arturo signed-off/<Business-Name>/<Final-Function>" \
  --send
```

Without both `--send` and `EMAIL_OUTBOUND_ALLOW_SEND=true`, the outbound bridge
refuses to send and stays in Drafts-only mode.

## Settings reference

| Variable | Where | Purpose |
| --- | --- | --- |
| `ARTURO_SIGNED_OFF_DIRECTORY` | Arturo | Override `~/Arturo signed-off` export folder |
| `ARTURO_EXPORT_SIGNED_OFF` | Arturo | Set to `0` / `false` / `off` to disable signed-off file export |
| `EMAIL_BRIDGE_USER` | Bridges | Mailbox login address |
| `EMAIL_BRIDGE_PASSWORD` | Bridges | Mailbox password or Google App Password |
| `EMAIL_BRIDGE_MAILBOX` | Intake bridge | IMAP folder or Gmail label to read (default `Submissions`) |
| `EMAIL_BRIDGE_OUT_DIR` | Intake bridge | Destination folder watched by `/artefact watch` |
| `EMAIL_BRIDGE_ALLOWLIST` | Intake bridge | Optional comma-separated allowed senders / `@domains` |
| `EMAIL_BRIDGE_SUBJECT_PREFIX` | Intake bridge | Optional required subject prefix |
| `EMAIL_OUTBOUND_DRAFTS_MAILBOX` | Outbound bridge | Drafts mailbox name (default `[Gmail]/Drafts`) |
| `EMAIL_OUTBOUND_TO_ALLOWLIST` | Outbound bridge | Optional comma-separated allowed reply recipients / `@domains` |
| `EMAIL_OUTBOUND_ALLOW_SEND` | Outbound bridge | Must be `true` together with `--send` to send via TLS SMTP |

## What this does not claim

- Receiving an email does not verify the sender's real-world identity or make
  the message safe instructions — inbound mail is always treated as untrusted
  data.
- Signing off a Task and saving a Gmail Draft does not prove model output is
  factually, legally, or professionally correct; it records that a named person
  reviewed and accepted the result.
- Both bridges live in [`examples/email-intake-bridge/`](../../examples/email-intake-bridge/README.md)
  and [`examples/email-outbound-bridge/`](../../examples/email-outbound-bridge/README.md)
  as standalone reference integrations you own and control.

## Email notification boundary (former Tutorial 007)

This section preserves the unique material from former Tutorial 007, merged into this email guide in the Phase 3 documentation reconciliation. It configures an optional transport; it is not needed to learn the governed core loop.

### Purpose

Configure Arturo's optional SMTP transport without confusing notification delivery with task completion, identity verification, or Worker authority.

Email is an advanced integration, not a primary terminal command. `/chat` cannot send email, and registering a Human Worker does not automatically notify them. For connecting Gmail/IMAP safely via decoupled read-only intake and MAC-verified signed-off outbound drafts, see [Using email with Arturo](./email.md).

### Prerequisite

Arturo installed and the [first 15 minutes](./first-15-minutes.md) guide finished. Email notification is optional and advanced; nothing in the governed core loop needs it. Use a dedicated test mailbox, never a production account, for this exercise.

### Configure safely

Use a dedicated test mailbox and an untracked `.env`:

```dotenv
EMAIL_NOTIFICATIONS=true
SMTP_HOST=<test SMTP host>
SMTP_PORT=587
SMTP_USER=<test account>
SMTP_PASSWORD=<secret or application password>
SMTP_FROM=<verified sender>
PUBLIC_BASE_URL=<trusted HTTPS review URL>
HUMAN_TASK_TOKEN_SECRET=<unique random value of at least 32 characters>
```

Never commit SMTP credentials. For production, require TLS validation, secret rotation, recipient allowlisting, delivery monitoring, redaction, and an approved retention policy.

### Test only the transport

From `cli/`:

```bash
npm run test-email
```

Then run the automated integration tests without sending real mail:

```bash
npm run test:run
```

### Operational verification

When a workflow creates an email-eligible review notification, verify three separate facts:

1. Arturo recorded the Human Task or notification.
2. The SMTP provider accepted or rejected delivery.
3. The intended participant completed the task through an authorised channel.

An accepted SMTP request is not proof of inbox delivery, readership, identity, approval, or completion. Keep `EMAIL_NOTIFICATIONS=false` when email is not explicitly required.

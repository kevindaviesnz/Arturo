# Backup and Recovery Guide

This guide explains how to back up your Arturo records safely and how to
restore them if your computer fails or you move to a new machine.

> **A backup folder on its own is not a complete backup.** `npm run backup`
> snapshots the database and audit events, but it does **not** include the
> signing secret that proves past approvals and audit records have not been
> altered. You must also copy that secret separately, keep the two together
> in encrypted storage, and restore them as a pair. Without the matching
> secret, a restored database cannot verify its past signatures.

> **Important:** Never copy the database file by hand while Arturo is
> running. A live SQLite database can have open write files (`-wal` /
> `-shm`), so a plain file copy can create a broken backup. Always use
> `npm run backup` for the database, and copy the signing secret only while
> Arturo is stopped.

---

## What Arturo stores on your computer

1. **Your workspace data**
   - Default: database at `cli/worker-runtime.db`, with the runtime event
     log and signing secret in `cli/.data/`.
   - With `ARTURO_DATA_DIRECTORY=<folder>` set: database, event log and
     signing secret all live in that folder (the seeded sandbox uses
     `runtime.db` instead of `worker-runtime.db` inside
     `cli/.data/harbour/`).
   - This holds your business areas, workers, tasks, signed approvals,
     personal signing keys (encrypted), safety rules and audit trail.
2. **Your signing secret** — one of these, depending on how you run Arturo:
   - **Auto-provisioned local key (the usual first-run case):** the file
     named `approval-signing-secret` inside your data directory —
     `cli/.data/approval-signing-secret` by default, or
     `<ARTURO_DATA_DIRECTORY>/approval-signing-secret` when you set one
     (for the sandbox: `cli/.data/harbour/approval-signing-secret`).
     You never created a `.env` file for this; Arturo made the key on first
     run, beside the data it protects.
   - **Explicit secret:** `APPROVAL_SIGNING_SECRET` in `cli/.env`, or the
     file named by `APPROVAL_SIGNING_SECRET_FILE` outside the data
     directory, if you configured one for server or CI use.
   - **Keep your signing secret separate from your code and never commit
     it to Git.** Anyone holding it can forge signatures, so store its
     backup encrypted, with the same care as a password.

The backup receipt's next-step line currently names only
`APPROVAL_SIGNING_SECRET_FILE`. If you never set that variable, read it as
the auto-provisioned `approval-signing-secret` file above — that is the
secret your backup needs beside it.

---

## How to back up Arturo

Run these commands from the `cli/` folder. If your data lives in a custom
or sandbox directory, set `ARTURO_DATA_DIRECTORY` the same way you do when
starting Arturo (for example `ARTURO_DATA_DIRECTORY=.data/harbour` on
macOS/Linux, `$env:ARTURO_DATA_DIRECTORY='.data/harbour'` in PowerShell, or
`set ARTURO_DATA_DIRECTORY=.data\harbour` in cmd, before the command).

1. **Create a safe, checked backup:**
   ```bash
   npm run backup
   ```
   Or save it to a chosen folder (such as an external drive or encrypted
   backup folder):
   ```bash
   npm run backup -- --out /path/to/my-arturo-backup
   ```
2. **Read the receipt:**
   - Look for `Integrity      Verified (SQLite snapshot + audit chain OK)`.
   - If you see `[ALERT]`, stop and check `/governance` before overwriting
     older good backups.
3. **Copy the signing secret separately, while Arturo is stopped:**
   - Copy `approval-signing-secret` from your data directory (exact paths
     above) into the same encrypted place as the backup folder — or, if
     you configured one, back up your `APPROVAL_SIGNING_SECRET_FILE` /
     the `APPROVAL_SIGNING_SECRET` value from `cli/.env` instead.
   - The backup folder itself contains only the database snapshot
     (`worker-runtime.db`, or `runtime.db` for the sandbox),
     `runtime-events.json` and `backup-manifest.json`. The secret is
     deliberately not inside it; the pair is complete only when both are
     stored.
   - Also keep your owner password and personal signing-key password
     recorded safely; they are not recoverable from the backup.

Repeat step 3 whenever the secret changes. A backup taken before a secret
change needs the secret that was current when it was taken.

---

## How to check an old backup

Before you trust an older backup folder, verify its SHA-256 manifest and
SQLite health:

```bash
npm run backup -- --verify /path/to/my-arturo-backup
```

- **Good backup:** `Backup check   Verified (... files match SHA-256 manifest + SQLite quick_check OK)`
- **Damaged or altered backup:** `[ALERT] Backup verification FAILED: ...` — do not restore a failed backup.

Verification checks the manifest signature with the signing secret Arturo
can currently read. If you verify on a new machine before restoring the
secret, a good backup can fail verification — restore the matching secret
first (next section), then verify.

---

## How to restore Arturo

Restore the database and the signing secret **as a pair**, from the same
point in time. A database restored with a different secret — including a
freshly auto-provisioned one — will not verify past approvals or the audit
chain, and Arturo will refuse or flag the mismatch rather than silently
trust it. Losing the secret means losing the ability to prove those
records; there is no recovery path that recreates it.

1. **Stop Arturo first**, and verify your backup folder:
   ```bash
   npm run backup -- --verify /path/to/my-arturo-backup
   ```
2. **Put the files back into your Arturo data folder:**
   - Copy the database from the backup folder to your active database path
     (`cli/worker-runtime.db`, or `<ARTURO_DATA_DIRECTORY>/worker-runtime.db`;
     keep the sandbox name `runtime.db` if that is what the backup holds).
   - If you had old `-wal` or `-shm` sidecar files next to the old
     database, delete those old sidecar files so SQLite does not replay
     stale writes.
   - If your backup folder contains `runtime-events.json`, copy it into
     your data folder (`cli/.data/runtime-events.json`, or
     `<ARTURO_DATA_DIRECTORY>/runtime-events.json`).
   - Restore the signing secret beside it: put your backed-up
     `approval-signing-secret` file back at
     `cli/.data/approval-signing-secret` (or
     `<ARTURO_DATA_DIRECTORY>/approval-signing-secret`), replacing any
     freshly auto-provisioned key in that folder — or restore your
     `APPROVAL_SIGNING_SECRET_FILE` / `cli/.env` secret if you configured
     one. Do this **before** starting Arturo, so it does not provision or
     use a different key.
3. **Start Arturo and check health**, with the recommended model selected
   until the runtime default is aligned:

   ```bash
   # macOS / Linux
   ARTURO_LLM_MODEL=qwen2.5:14b npm run ui
   ```

   ```powershell
   # Windows PowerShell
   $env:ARTURO_LLM_MODEL='qwen2.5:14b'; npm run ui
   ```

   ```bat
   :: Windows cmd
   set ARTURO_LLM_MODEL=qwen2.5:14b && npm run ui
   ```

   Inside Arturo, run `/governance` and confirm:
   - `Audit log` shows `Verified`
   - `Memory` shows `Signed & client-isolated`
   - `/me` shows your account and personal key status.

   If the audit log does not verify, stop: the restored secret does not
   match the restored database. Do not keep working on top of it — find
   the secret that was current when the backup was taken.

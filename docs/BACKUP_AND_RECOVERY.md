# Backup and Recovery Guide

This guide explains how to back up your Arturo records safely and how to restore them if your computer fails or you move to a new machine.

> **Important:** Never copy `worker-runtime.db` by hand while Arturo is running. A live SQLite database can have open write files (`-wal` / `-shm`), so a plain file copy can create a broken backup. Always use `npm run backup`.

---

## What Arturo stores on your computer

Your Arturo records live in two places:

1. **Your workspace data** (default: `cli/worker-runtime.db` and `cli/.data/runtime-events.json`, or inside `ARTURO_DATA_DIRECTORY` if you set one)
   - Your business areas, workers, tasks, signed approvals, personal signing keys (encrypted), safety rules, and audit trail.
2. **Your signing secret** (`APPROVAL_SIGNING_SECRET_FILE` or the secret inside `cli/.env`)
   - The key that proves past approvals and audit records have not been altered.
   - **Keep your signing secret separate from your code and never commit it to Git.**

---

## How to back up Arturo (3 steps)

Run these commands from the `cli/` folder:

1. **Create a safe, checked backup:**
   ```bash
   npm run backup
   ```
   Or save it to a chosen folder (such as an external drive or encrypted backup folder):
   ```bash
   npm run backup -- --out /path/to/my-arturo-backup
   ```
2. **Read the 3-line receipt:**
   - Look for `Integrity      Verified (SQLite snapshot + audit chain OK)`.
   - If you see `[ALERT]`, stop and check `/governance` before overwriting older good backups.
3. **Store the backup folder and your signing secret in a safe encrypted place:**
   - Copy the backup folder (containing `worker-runtime.db`, `runtime-events.json`, and `backup-manifest.json`) to your encrypted backup drive or password-protected archive.
   - Make sure you also have a safe offline backup of your `APPROVAL_SIGNING_SECRET_FILE` (or the signing keys from `cli/.env`), plus your owner password and personal signing-key password.

---

## How to check an old backup

Before you trust an older backup folder, verify its SHA-256 manifest and SQLite health:

```bash
npm run backup -- --verify /path/to/my-arturo-backup
```

- **Good backup:** `Backup check   Verified (... files match SHA-256 manifest + SQLite quick_check OK)`
- **Damaged or altered backup:** `[ALERT] Backup verification FAILED: ...` — do not restore a failed backup.

---

## How to restore Arturo (3 steps)

1. **Stop Arturo first**, and verify your backup folder:
   ```bash
   npm run backup -- --verify /path/to/my-arturo-backup
   ```
2. **Put the files back into your Arturo data folder:**
   - Copy `worker-runtime.db` from the backup folder to your active database path (`cli/worker-runtime.db`, or `<ARTURO_DATA_DIRECTORY>/worker-runtime.db`).
   - If you had old `-wal` or `-shm` sidecar files next to the old `worker-runtime.db`, delete those old sidecar files so SQLite does not replay stale writes.
   - If your backup folder contains `runtime-events.json`, copy it into your data folder (`cli/.data/runtime-events.json`, or `<ARTURO_DATA_DIRECTORY>/runtime-events.json`).
   - Restore your `APPROVAL_SIGNING_SECRET_FILE` (or `cli/.env`) so Arturo can verify past signatures.
3. **Start Arturo and check health:**
   ```bash
   npm run ui
   ```
   Inside Arturo, run `/governance` and confirm:
   - `Audit log` shows `Verified`
   - `Memory` shows `Signed & client-isolated`
   - `/me` shows your account and personal key status.

# First 15 Minutes with Arturo (Solo Professional Guide · v1.0.1)

A hands-on walkthrough for your first quarter-hour with Arturo. You will explore a safe, pre-seeded one-person practice, approve a task, inspect and sign off (or set aside) its draft, test a sensitive-work lock, check your safety controls, run a verified backup, and see how to start your own business.

> **Nothing leaves your computer in this guide.** Everything runs locally with Ollama, inside a disposable sandbox folder (`.data/harbour`), with external internet access blocked by default.

---

## Before you start

- **Node.js 22.12+** (or Node 24 LTS) and **npm** (`node -v` to check)
- **[Ollama](https://ollama.com/)** running locally with one model installed:

```bash
ollama pull qwen2.5:14b      # recommended model; 16 GB+ RAM
# or: ollama pull llama3.2:latest   # lighter option for 8 GB RAM machines
```

- Arturo installed from the `cli` folder:

```bash
git clone https://github.com/kevindaviesnz/Arturo.git
cd Arturo/cli
npm install
```

Start Arturo with `ARTURO_LLM_MODEL=qwen2.5:14b` in the environment (the
exact command for your shell is printed at each start step below; or pick
qwen with `/model` after starting) until the runtime default is aligned;
otherwise the banner may show `llama3.2:latest` even though qwen is
installed. On a smaller machine, pull llama instead and set
`ARTURO_LLM_MODEL=llama3.2:latest` in the same place.

*(If `npm install` hits a native-module build issue for SQLite on your machine, see the troubleshooting note in [getting_started.md](./getting_started.md).)*

---

## Minutes 0–4: Open the safe sandbox and approve your first task

Start the pre-seeded one-lawyer sandbox (**Harbour Legal**), with the
recommended model selected explicitly:

```bash
# macOS / Linux
ARTURO_LLM_MODEL=qwen2.5:14b npm run try
```

```powershell
# Windows PowerShell
$env:ARTURO_LLM_MODEL='qwen2.5:14b'; npm run try
```

```bat
:: Windows cmd
set ARTURO_LLM_MODEL=qwen2.5:14b && npm run try
```

Check Arturo reports `Local only (qwen2.5:14b)` — on the startup governance
line once a business exists, or under `/governance`. If it
shows `llama3.2:latest`, the variable did not reach Arturo — stop, fix the
command for your shell, and start again.

**What this does:** Creates a self-contained database in `cli/.data/harbour` (never touching your real Arturo data), turns sign-in on, and signs you in automatically as **Principal Lawyer**. Your prompt shows who is signed in: `arturo [Principal Lawyer] ›`. *(The startup banner also prints the temporary sandbox password in case you ever sign out and back in.)*

### 1. Check what needs you now

```text
/overview
```

Look at the three sections:
- **Needs you now:** One task (`task-1`) is waiting for your approval before an AI worker can start.
- **Your business:** Four staffed areas marked `ready (on demand)`, plus your team ratio (`1 human · 5 AI`).
- **Safety:** `Local AI only · Internet blocked · Sign-in on (Owner: Principal Lawyer)`.

### 2. Inspect why it is waiting, then give it a go-ahead

```text
/approvals
```

`/approvals` shows the full pending record for `task-1`:
- the exact instruction and the full supplied **Draft services agreement** (`artefact-1@1`, SHA-256 `verified`),
- **Why it needs you:** *"This is the first Task at this business, so it always needs a go-ahead from a person before it starts."*, and
- **To approve:** `/approve task-1 --as "Principal Lawyer"`.

Now give the go-ahead — any of these three work identically while you are signed in as `Principal Lawyer` (no extra password prompt needed):

```text
/approve task-1 --as "Principal Lawyer"
```

*(You can also type `/approve task-1`, or bare `/approve` and pick `1` for `Principal Lawyer`.)*

Arturo records your approval and binds a cryptographic hash of the exact task instruction, worker, and attached agreement.

> **Important boundary:** `/approve` only authorises the AI worker to **start**. It is **not** approval of what the AI goes on to write.

The clause-by-clause review runs all 11 clauses individually, so on a local model it can take **1–5 minutes** depending on your machine. Run `/tasks` until `Status` changes from `Running` to `Completed`:

```text
/tasks
```

Once `task-1` shows **`Completed`**, inspect the full record using `/task` → `2` (**Look at one task in full**), or run directly:

```text
/task inspect task-1
```

*(If `Status` still says `Running` with `No output yet.`, give the local model a little more time and check `/tasks` again.)*

Notice the provenance lines at the top: Arturo explicitly labels the output as written by an AI model and not yet checked by a person. Any unsigned draft saved to disk is quarantined in `~/Arturo drafts (unsigned)/` — never mixed with signed-off work.

---

## Minutes 4–7: Read, sign off, or set aside

Now review the finished draft through the sign-off gate:

```text
/signoff
```

1. Pick `1` to open `task-1`.
2. Read the **`Check before signing`** summary (figures, terms, and assumptions detected in the draft) and the draft preview underneath. *(Long drafts cut off at 120 lines in `/signoff` — run `/task inspect task-1` if you want to read the full text before deciding. Read the reasoning critically: local models can misread a clause such as an asymmetric liability cap, which is why Arturo keeps a person in charge of sign-off.)*
3. Choose what to do:
   - Reply **`yes`** to sign it off as Principal Lawyer. Arturo records a separate signed-off hash of the exact result and exports a private (`0600`), HMAC-verified copy to `~/Arturo signed-off/Harbour-Legal/...`.
   - Or reply **`set aside`** if the draft isn't good enough — Arturo asks for a short reason, marks the result as not accepted on the audit record, and exports **nothing**.

### Verify the audit trail

```text
/timeline
```

You should see separate, plain-English entries for:
- approval to start (`Task approved`: `released to run, result not signed off`),
- unsigned draft saved (`Unsigned draft saved (not signed off)` — never called `"exported"`), and
- your sign-off (`Task result signed off` + `Task signed off exported`) or set-aside.

Run `/overview` again — `Work` now shows `1 signed off (1 total)` (or set aside), never falsely lumped into a vague `"done"` count.

---

## Minutes 7–10: Run your own routine draft — and test a safety lock

### 1. Ask for a routine reply

Try a realistic everyday task:

```text
/task "Draft a short reply confirming we received the client's lease documents and will reply by Friday." --type general
```

Because you already gave the business's first go-ahead on `task-1` and this is routine general work (ordinary English *"will reply"* is not treated as a legal testament), Arturo routes it straight to an AI worker. When it finishes, run `/signoff` to review it or set it aside.

### 2. Test a sensitive-work lock

Now try a mixed morning-intake batch where one item touches a locked area (a court hearing):

```text
/task "Triage today's enquiries: 1) shop lease question, 2) urgent court hearing next week." --type general
```

**Verify:** Arturo refuses **before** creating any task or calling any AI model. It names the exact trigger word (`"court"` / `Court work`) and tells you to handle that item yourself (or track it with `/create-human-task`) and re-run `/task` with just the routine items.

*(Tip: you can also try `/ask "sort my overnight enquiries and flag anything urgent"` to have Arturo propose a workflow plan — even if your local model replies in plain prose, Arturo falls back cleanly to a single-step plan.)*

---

## Minutes 10–13: Inspect your safety controls

Check the live governance dashboard:

```text
/governance
```

Verify that:
- **Model boundary** is `Local only` (nothing leaves your computer),
- **External access** is off (`Web search off · Paid escalation off · Outbound HTTP blocked`),
- **Audit log** shows **`Verified (N chained events)`** (every runtime, policy, and approval event is hash-chained and HMAC-signed),
- **Memory** is `Signed & client-isolated`, and
- **Cloud budget** (`Local only (no cloud spend)`) and **MCP tools** (`None connected`) are off.

*(Press `Esc` if you want to leave the interactive governance menu without adding a rule.)*

### Optional controls to know about as you grow

| Command | What it does |
|---|---|
| `/model` | Switch local Ollama models or opt into a cloud model (Gemini, Claude, or OpenAI — off by default, fenced per business by `externalModelsAllowed`, and capped per session). |
| `/budget` | Set HMAC-signed daily/monthly USD spend caps and per-task approval thresholds if you ever turn on a cloud model. |
| `/my-key` | Enrol a local, password-encrypted personal **Ed25519 signing key** to co-sign your approvals on top of Arturo's local HMAC secret. |
| `/mcp` | Register read-only or owner-pinned external MCP tools (SHA-256 pinned, fail-closed, off by default). |
| `/me` | View your active session, change your password (`/owner-password`), or invite a colleague (`/invite`). Run `/sign-in` at the start of a session so `/approve <task-id>` uses your signed-in identity automatically. |

---

## Minutes 13–15: Make a verified backup & start your own business

Exit the sandbox terminal:

```text
/exit
```

### 1. Take and verify a safe online backup

From `cli/`, back up the Harbour Legal sandbox (Arturo auto-detects `.data/harbour/runtime.db` from `ARTURO_DATA_DIRECTORY`):

```bash
ARTURO_DATA_DIRECTORY=.data/harbour npm run backup
```

Check the receipt: it names the **Source folder**, **Business** (`Harbour Legal` + task/worker counts), **Backup saved** path, and **Integrity** (`Verified`).

**The backup folder alone is not a complete backup.** It holds the database
snapshot (`runtime.db` in the sandbox; `worker-runtime.db` in a normal data
directory), `runtime-events.json` and `backup-manifest.json` — but not the
signing secret. While Arturo is stopped, also copy
`.data/harbour/approval-signing-secret` (the auto-provisioned local key) into
the same encrypted place as the backup folder, and restore the two as a
pair. Without the matching secret, a restored database cannot verify past
signatures. The receipt's next-step line names `APPROVAL_SIGNING_SECRET_FILE`;
if you never set that variable, it means this `approval-signing-secret`
file. See [BACKUP_AND_RECOVERY.md](../../docs/BACKUP_AND_RECOVERY.md) for the
full pairing and restore steps.

Then copy the **Backup saved** path from your receipt (inside quotes, so your shell does not misread special characters) to verify the snapshot against its HMAC-signed SHA-256 manifest:

```bash
# Replace the quoted path with the "Backup saved" path printed above:
ARTURO_DATA_DIRECTORY=.data/harbour npm run backup -- --verify ".data/harbour/backups/arturo-backup-YYYY-MM-DDTHH-MM-SS-MMMZ"
```

*(Notice that running plain `npm run backup` against an empty database refuses fail-closed so you never accidentally back up an empty folder and think you're protected. See [BACKUP_AND_RECOVERY.md](../../docs/BACKUP_AND_RECOVERY.md) for restore steps.)*

### 2. Set up your own real business

When you're ready to leave the sandbox and set up your own practice or business in your main data directory:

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

*(If you have already used Arturo in your default folder and want a brand-new database instead, add a fresh data directory to the same command, such as `ARTURO_DATA_DIRECTORY=.data/my-practice` before `npm run ui` on macOS/Linux, or the matching `$env:`/`set` form on Windows.)*

Inside Arturo, run:

```text
/setup
```

The four-step wizard walks you through one screen at a time:
1. **Step 1 of 4:** Business name, one-sentence mission, owner name, optional recovery email, hidden owner password, and one-time offline recovery code (write the recovery code down).
2. **Step 2 of 4:** Keeping or skipping locally suggested ongoing Business Functions (choosing `1 AI allowed`, `2 People only`, or `3 Locked` for each — or naming your own).
3. **Step 3 of 4:** Choosing `1 Just me` (or `2 Me and others`) and attaching an AI worker to each AI-allowed Function.
4. **Step 4 of 4:** Writing your first bounded Task right away (`1`) or finishing setup for now (`3`).

> **Tip for your first approval after `/setup`:** Arturo never guesses who is at the keyboard. Unless you run `/sign-in` first, include `--as "<your name>"` when approving — e.g. `/approve task-1 --as "<your name>"` — and confirm with your owner password when prompted.

*(You can press `Esc` to pause `/setup` at any time and type `/setup` later to pick up where you left off. Once your business is set up, re-running `/setup` always asks before adding a second business.)*

---

## What Arturo guarantees — and what stays yours

- **Guaranteed in code:** AI workers cannot start gated work without a signed go-ahead bound to the exact task definition; post-approval tampering is refused and flagged as `INVALIDATED`; unsigned drafts stay quarantined from `~/Arturo signed-off/`; and locked work types never reach an AI model.
- **Always yours:** Checking facts, numbers, dates, and professional judgement before signing off. A completed AI task is a draft — never verified truth.

**Next reads:** [Command reference](./command-reference.md) · [Backup & Recovery](../../docs/BACKUP_AND_RECOVERY.md) · [Model Routing & Budgets](../../docs/Model_Routing.md) · [Email Bridges](./email.md)

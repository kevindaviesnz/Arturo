# Arturo

> **Arturo takes the donkey work off a solo professional's desk — morning intake triage, first drafts of routine replies, and the Friday round-up — and nothing leaves in your name until you've signed it off.**
>
> *Long-term ambition: the open-source command-line operating system for governed AI-native companies.*

Arturo runs locally on your computer from the terminal, backed by SQLite. It organises recurring work into clear business areas (**Functions**), runs AI and Human **Workers** behind deterministic **Governance** rules, requires a signed **go-ahead** bound to the exact task definition before consequential work runs, and records a separate signed **sign-off** before any finished result is exported outside Arturo.

New to Arturo? Read [Arturo in plain English](./docs/START_HERE.md) and the [glossary](./docs/GLOSSARY.md).

```text
Mission → ongoing Functions → bounded Tasks → Workers
                              ↘ signed go-aheads, separate sign-offs, Events, Memory, Health
```

## Try Arturo in two minutes

Requirements: **Node.js 22.12+** (or Node 24 LTS), npm, and [Ollama](https://ollama.com/) with the recommended local model, `qwen2.5:14b` (`ollama pull qwen2.5:14b`; a 16 GB-class machine is realistic — `llama3.2:latest` is the smaller-machine option). The local approval signing key auto-provisions on first run — you do not need to create `.env` secrets just to try Arturo.

```bash
git clone https://github.com/kevindaviesnz/Arturo.git
cd Arturo/cli
npm install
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

(The explicit model variable is needed until the runtime default is aligned with the recommended model; without it Arturo may start on `llama3.2:latest` even though you pulled qwen. Check Arturo reports `Local only (qwen2.5:14b)` — on the startup governance
line once a business exists, or under `/governance`.)

`npm run try` launches a pre-seeded one-lawyer sandbox in its own isolated `.data/harbour` folder (never touching your real data) and signs you in automatically so you can explore `/overview`, `/signoff`, `/files`, `/governance`, and `/me` immediately:

```text
arturo [Principal Lawyer] › /overview

◆ Needs you now
Tasks waiting for approval to start
1. Review the supplied draft services agreement and list the clauses t…
Run /approve task-1 to approve it (or /approvals to inspect).

◆ Your business
Harbour Legal
Purpose       Run a one-lawyer practice that gives small businesses clear, affordable commercial advice.
Areas
"Client Intake"           ready (on demand)
"Client Advice"           ready (on demand)
"Contract Review"         ready (on demand)
"Practice Administration" ready (on demand)

Work   0/1 tasks finished · 6/6 workers ready (1 human · 5 AI · 1:5 ratio)

◆ Safety
Local AI only (qwen2.5:14b) · Internet blocked · Sign-in on (Owner: Principal Lawyer)
Run /governance to see every safety rule.
```

To start with your own business from scratch:

```bash
cd cli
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

Then run `/setup` to walk through naming your business, setting up areas of work, staffing your team, and creating your first task.

Other pre-seeded sandboxes you can try:
- `npm run try:patch-tuesday` — governed Patch Tuesday control plane (deterministic checklists, Ring 0 safety stop + rollback, signed production gates)
- `npm run try:claims-fleet` — 3 humans governing 120 AI workers with circuit breakers and random human audit sampling

### Optional configuration (`cli/.env`)

For custom local settings (model overrides, outbound HTTP host allowlist, governed web search, or optional cloud API keys), copy the placeholder template:

```bash
cd cli
cp .env.example .env
```

`.env`, `cli/.env`, and `.env.*` are gitignored; `cli/.env.example` contains placeholders only. See [Getting Started](./cli/docs/getting_started.md) and [Model Routing](./docs/Model_Routing.md) for full details.

### Documentation map

- [`cli/docs/first-15-minutes.md`](./cli/docs/first-15-minutes.md) — hands-on 15-minute walkthrough for solo professionals (`v1.0.1`);
- [`cli/docs/getting_started.md`](./cli/docs/getting_started.md) — installation, prerequisites, and contributor setup;
- [`cli/docs/command-reference.md`](./cli/docs/command-reference.md) — every command on the primary terminal surface;
- [`docs/BACKUP_AND_RECOVERY.md`](./docs/BACKUP_AND_RECOVERY.md) — plain-English 3-step safe backup (`npm run backup`) and recovery guide;
- [`cli/docs/email.md`](./cli/docs/email.md) — experimental decoupled Gmail/IMAP intake and HMAC-verified signed-off outbound bridges;
- [`cli/docs/off-terminal-own-tunnel.md`](./cli/docs/off-terminal-own-tunnel.md) — opt-in passkey sign-off from another device behind your own tunnel;
- [`cli/docs/scenarios/README.md`](./cli/docs/scenarios/README.md) — scenario exercise index; and
- [`docs/README.md`](./docs/README.md) — conceptual chapters and architecture guide.

## Why Arturo matters

AI chats easily turn into an untraceable pile of prompts and unchecked drafts. Arturo keeps the boundary clear:

- **Morning intake triage:** sort overnight enquiries with every assumption labelled — nothing leaves your computer.
- **First drafts of routine replies:** draft standard responses ready to inspect and sign off with `/signoff` — never sent by Arturo on its own.
- **Friday round-up:** see what moved, what is waiting on you, and what stopped for safety in `/overview` and `/timeline`.

## Current capabilities (v1.0.1)

The maintained terminal interface (`npm run ui`) supports:

- **Guided business & client setup:** `/setup`, Enterprises, ongoing Functions, Clients (`/talk`, `/assistant`, `/clients`, `/client`), and named matters/work with "no AI" locks (`/work`);
- **AI and Human Workers:** 16 single-archetype roles, strict opt-in `email-read` permission (assistant-only), and read-only Worker Chat (`/chat`);
- **Deterministic Governance & safety stops:** pure-code policy rules signed over content and evaluation order, HMAC-signed deterministic Procedures (`/procedure`), oversight circuit breakers with `/resume`, and random human audit sampling;
- **Separate signed go-aheads and sign-offs:** `/approve` binds a canonical SHA-256 hash of the exact task definition (instruction, capabilities, worker, procedure, web-search query, artefacts) and re-verifies at release, execution, and across `/approvals`, `/approval-status`, and `/task inspect`; unsigned AI drafts stay quarantined in `~/Arturo drafts (unsigned)/`, while `/signoff` binds the finished result hash and exports only human-signed-off HMAC-verified copies to `~/Arturo signed-off/`;
- **Identity, personal Ed25519 keys & off-terminal sign-off (opt-in):** owner and invited-worker sign-in (`/owner-password`, `/invite`, `/sign-in`, `/me`) with scrypt password hashing, wrong-guess limits, and hash-chained authority log; opt-in local password-encrypted personal Ed25519 signing keys (`/my-key`) with key rotation, revocation, and downgrade defense; plus opt-in passkey-verified off-terminal sign-off (`/off-terminal`) on a localhost-only listener;
- **Hash-chained audit log, client-isolated memory & safe backups:** hash-chained & HMAC-signed runtime event log, HMAC-signed Operational Memory strictly isolated by client and matter (`clientId`/`workId`), live `/governance` tamper checks, and online SQLite snapshots with HMAC-signed SHA-256 manifests (`npm run backup` / `npm run backup -- --verify`);
- **Files, schedules & intake:** versioned local files (`/files`, `/file read`, `/file open`) with SHA-256 integrity checks and `.docx` text extraction, watched-folder intake, and persistent daily/weekly local-time schedules (`/schedule`);
- **Model routing, external fences & cloud spend budgets:** local-first Ollama default; persisted cloud `/model` choices enforce a fail-closed session call cap and a per-business signed `externalModelsAllowed` fence (blocked by default); persistent SQLite token & estimated-USD ledger (`llm_usage_ledger`), HMAC-signed per-business daily/monthly spend caps and per-Task approval thresholds (`/budget`), and per-Task estimated cost in `/task inspect`;
- **Governed integrations & MCP:** zero-dependency Streamable HTTP MCP client (`/mcp` with interactive menus, `Mcp-Session-Id` forwarding, and encrypted `api-secrets.json` auto-loading) featuring HMAC-signed server records, canonical SHA-256 read-only tool pinning (`mcp.call`), and explicit single-tool approval-gated external write tools (`--allow-write`, deterministic `mcp.write` steps bound to H1 `jobContentHash` + H2 personal Ed25519 co-signing + atomic SQLite idempotency keys); local `stdio` governed MCP server (`npm run mcp:server`) for Claude Desktop, Cursor, and IDE agents (read-only inspection + bounded Task submission only — never approving or signing off); opt-in public Web Search (Brave/SearXNG) with domain allowlists, process-local call caps, and streaming byte ceilings; HTTPS-only outbound allowlist (`ARTURO_HTTP_ALLOWED_HOSTS`) with DNS IP pinning, IPv4-mapped IPv6 SSRF blocking, and default-blocked loopback HTTP; and **experimental** zero-dependency inbound/outbound email bridges (`examples/email-intake-bridge/`, `examples/email-outbound-bridge/`) verified with body SHA-256 + export HMAC-SHA256; and
- **Built-in help & auditability:** `/help <command>` for the primary surface (`/help all` for low-level kernel/replay tools), `/timeline`, `/events`, `/memory`, and `/health`.

## What Arturo does not claim

Arturo is open-source software designed for local single-operator or small-team use. It does not:

- make model output true merely because a Task completed;
- turn a go-ahead to run work into approval of its eventual result;
- prove signatures against a fully compromised host or keylogger — even with personal Ed25519 keys (`/my-key`), private keys are unlocked in local process memory while signed in (see [THREAT_MODEL.md](./THREAT_MODEL.md));
- verify a person's real-world legal identity or professional authority unless opt-in sign-in / passkeys are configured (and even then identity is trust-on-first-use owned by the local operator);
- detect silent tail truncation of local event logs without an external append-only anchor;
- provide a production OS/container sandbox for AI host filesystem or shell execution (host file/shell capabilities fail closed by default);
- provide production multi-tenant isolation or a hosted cloud service; or
- replace legal, financial, medical, security, or other professional judgement.

External model calls transfer prompt context to the configured provider. Keep external models disabled for any business whose confidentiality rules forbid external transfer.

## Contributing, roadmap, and licence

- **Licence:** [Apache License 2.0](./LICENSE) — all source code and documentation in this repository are licensed under the Apache License 2.0 unless otherwise noted.
- **Contributing:** See [CONTRIBUTING.md](./CONTRIBUTING.md) and [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md)
- **Roadmap:** See [ROADMAP.md](./ROADMAP.md)
- **Security & Threat Model:** See [SECURITY.md](./SECURITY.md) and [THREAT_MODEL.md](./THREAT_MODEL.md)

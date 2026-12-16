# Arturo roadmap

This page separates what Arturo supports now from what is planned next.

## Current status

Arturo (`v0.9.0`) is open-source, pre-release, command-line-only software licensed under the Apache License 2.0. It runs locally on SQLite, serving **solo and small professional practices** first (intake triage, routine first drafts, and weekly round-ups under human sign-off), with *"operating system for AI-native companies"* as the long-term ambition.

Current goals:

- keep the first-run experience simple and trustworthy (Node 22+, Ollama, `npm run try` in two minutes);
- keep every trust claim strictly true in code (content-bound go-aheads, personal Ed25519 co-signing, separate result sign-offs, per-business external-model & spend fences, verified exports);
- keep local-first model routing and fail-closed defaults predictable; and
- learn directly from the first external solo-practice operators before building for large-scale multi-tenancy.

## Supported now

The maintained terminal interface (`npm run ui`) supports:

- **Business, clients & named work:** `/setup`, Enterprises, ongoing Functions, Clients (`/talk`, `/assistant`, `/clients`, `/client`), and named matters/deals with "no AI" locks (`/work`);
- **Workers & capabilities:** 16 single-archetype AI/Human Worker roles, opt-in assistant-only `email-read`, capability routing, `/task reply` clarification loops, and read-only Worker Chat (`/chat`);
- **Deterministic Governance & Procedures:** pure-code policy rules signed over content and order, HMAC-signed deterministic Procedures (`/procedure`), oversight circuit breakers (`/resume`), and random human audit sampling;
- **Content-bound go-aheads, personal Ed25519 keys & separate sign-offs:** `/approve` / `/reject` bound to a canonical SHA-256 hash of the Job definition (re-verified at approval, release, and execution); opt-in password-encrypted personal Ed25519 keys (`/my-key`) with key rotation, revocation, and downgrade defense; separate `/signoff` / `/task setaside` bound to the result hash;
- **Opt-in local identity & off-terminal sign-off:** scrypt-hashed owner and invited-worker sign-in (`/owner-password`, `/invite`, `/sign-in`, `/me`), hash-chained authority log, and passkey-verified off-terminal sign-off (`/off-terminal`) on a localhost listener;
- **Hash-chained audit log, client-isolated memory & safe backups:** hash-chained & HMAC-signed runtime events with monotonic sequence checks, HMAC-signed Operational Memory strictly isolated by client and matter (`clientId`/`workId`), live `/governance` tamper checks, and online SQLite snapshots with HMAC-signed SHA-256 manifests (`npm run backup`, `docs/BACKUP_AND_RECOVERY.md`);
- **Model routing, external fences & cloud cost controls:** local-first Ollama default, persisted cloud `/model` session caps, per-business signed `externalModelsAllowed` fences, persistent SQLite per-Task token & estimated USD spend ledger, HMAC-signed per-business daily/monthly budgets and per-Task spend approval thresholds (`/budget`);
- **Files, schedules & intake:** versioned local files (`/files`, `/file read`, `/file open`) with SHA-256 verification and `.docx` text extraction, clause-by-clause review checks, watched-folder intake, and persistent daily/weekly local-time schedules (`/schedule`);
- **Governed integrations & MCP (`v0.8.0`–`v0.9.0`):** zero-dependency Streamable HTTP MCP client (`/mcp`, with interactive numbered menus, stateful `Mcp-Session-Id` forwarding, and encrypted `<data-dir>/api-secrets.json` auto-loading) with HMAC-signed server records, canonical SHA-256 read-only tool pinning (`mcp.call`), and explicit single-tool approval-gated external write tools (`--allow-write`, deterministic `mcp.write` Procedure steps bound to H1 `jobContentHash` + H2 personal Ed25519 co-signing + atomic SQLite `mcp_write_executions` idempotency keys); local `stdio` governed MCP server (`npm run mcp:server`) exposing 6 bounded read/submit tools for external IDE/desktop agents (never bypassing `/approve` or `/signoff`); opt-in Web Search (Brave/SearXNG) with domain allowlists, call caps, and streaming byte ceilings; HTTPS-only outbound allowlist (`ARTURO_HTTP_ALLOWED_HOSTS`) with DNS IP pinning, IPv4-mapped IPv6 blocking, and default-blocked loopback HTTP; and **experimental** decoupled email bridges (`examples/email-intake-bridge/`, `examples/email-outbound-bridge/`) with body SHA-256 and HMAC-SHA256 verification;
- **Observability, packaging & toolchain:** clean `dist/` production build (`0` test files), TypeScript 6 + Vitest 5 + `tsx` + V8 coverage (`npm run test:coverage`), `/overview`, `/timeline`, `/events`, `/health`, `/memory`, and low-level kernel/replay tools (`/help all`).

"Supported" does not mean "safe for every production use." Read [What Arturo does not claim](./README.md#what-arturo-does-not-claim) and [THREAT_MODEL.md](./THREAT_MODEL.md).

## Planned areas of work

### 1. Sandboxed local `stdio` MCP child servers & programmable Workers

- OS/container isolation with explicit resource and time budgets before permitting Arturo's client to spawn local third-party `stdio` MCP executables or execute host filesystem/shell Worker capabilities (currently fail-closed by default).

### 2. Continued UI modularization & isolated parallel tests

- Finish splitting remaining large command clusters out of `cli/src/ui/uiCommandHandlers.ts` by domain.
- Isolate per-file SQLite fixtures so CI test files can execute safely in parallel.

### 3. Sandboxed programmable Workers

- OS/container isolation with explicit resource and time budgets if/when real operator use cases require host filesystem or process execution (currently fail-closed by default).

## Later architectural directions

Exploratory ideas documented in later conceptual chapters, not near-term promises:

- multi-tenant isolation and hosted team deployments;
- federated cross-Enterprise delegation;
- Enterprise versioning and staged migrations; and
- evidence-gated operational improvement proposals.

## How this roadmap changes

Update this file when an item becomes supported, changes priority, or is discarded. Move implemented features into "Supported now."

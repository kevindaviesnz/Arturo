# Arturo roadmap

This page separates what Arturo supports now from what is planned next.

## Current status

Arturo (`v0.5.0`) is open-source, pre-release, command-line-only software licensed under the Apache License 2.0. It runs locally on SQLite, serving **solo and small professional practices** first (intake triage, routine first drafts, and weekly round-ups under human sign-off), with *"operating system for AI-native companies"* as the long-term ambition.

Current goals:

- keep the first-run experience simple and trustworthy (Node 22+, Ollama, `npm run try` in two minutes);
- keep every trust claim strictly true in code (content-bound go-aheads, separate result sign-offs, per-business external-model fences, verified exports);
- keep local-first model routing and fail-closed defaults predictable; and
- learn directly from the first external solo-practice operators before building for large-scale multi-tenancy.

## Supported now

The maintained terminal interface (`npm run ui`) supports:

- **Business, clients & named work:** `/setup`, Enterprises, ongoing Functions, Clients (`/talk`, `/assistant`, `/clients`, `/client`), and named matters/deals with "no AI" locks (`/work`);
- **Workers & capabilities:** 16 single-archetype AI/Human Worker roles, opt-in assistant-only `email-read`, capability routing, `/task reply` clarification loops, and read-only Worker Chat (`/chat`);
- **Deterministic Governance & Procedures:** pure-code policy rules signed over content and order, HMAC-signed deterministic Procedures (`/procedure`), oversight circuit breakers (`/resume`), and random human audit sampling;
- **Content-bound go-aheads & separate sign-offs:** `/approve` / `/reject` bound to a canonical SHA-256 hash of the Job definition (re-verified at approval, release, and execution); separate `/signoff` / `/task setaside` bound to the result hash;
- **Opt-in local identity & off-terminal sign-off:** scrypt-hashed owner and invited-worker sign-in (`/owner-password`, `/invite`, `/sign-in`, `/me`), hash-chained authority log, and passkey-verified off-terminal sign-off (`/off-terminal`) on a localhost listener;
- **Files, schedules & intake:** versioned local files (`/files`, `/file read`, `/file open`) with SHA-256 verification and `.docx` text extraction, clause-by-clause review checks, watched-folder intake, and persistent daily/weekly local-time schedules (`/schedule`);
- **Model routing & external fences:** local-first Ollama default, session-capped external escalation and cloud `/model` selections, and per-business signed `externalModelsAllowed` gating (fail-closed by default);
- **Governed integrations:** opt-in Web Search (Brave/SearXNG) with domain allowlists and call caps, HTTPS-only outbound allowlist (`ARTURO_HTTP_ALLOWED_HOSTS`), and **experimental** decoupled email bridges (`examples/email-intake-bridge/`, `examples/email-outbound-bridge/`) with body SHA-256 and HMAC-SHA256 verification;
- **Observability & persistence:** SQLite persistence, `/overview`, `/timeline`, `/events`, `/health`, Operational Memory (`/memory`), and low-level kernel/replay tools (`/help all`).

"Supported" does not mean "safe for every production use." Read [What Arturo does not claim](./README.md#what-arturo-does-not-claim) and [THREAT_MODEL.md](./THREAT_MODEL.md).

## Planned areas of work

### 1. Packaging, distribution & backup/recovery (Days 31–60)

- clean build/package separation (exclude compiled tests from `dist/`, whitelist published files, align `arturo` binary entrypoint);
- documented backup, restore, and upgrade procedures for solo operators;
- CI hardening (Node 22 + 24 matrix, dependency audits, Dependabot); and
- structured feedback loops with the first external solo-practice users.

### 2. Asymmetric per-person signing keys & key rotation (Days 61–90)

- replace the single shared symmetric signing key with per-person asymmetric keypairs enrolled with owner confirmation (mirroring the existing passkey work); and
- key-rotation support that preserves verification of historical signed records.

### 3. Memory scoping & audit log integrity (Days 61–90)

- sign and scope Operational Memory strictly by client/matter (or keep scope boundaries explicit in every view);
- hash-chain or sign the runtime event log; and
- consistent purpose/version domain separation across all signed records.

### 4. Network & runtime hardening

- pin validated DNS answers on outbound HTTP requests and add streaming response-size caps to web search;
- faster parallel test execution with isolated per-file SQLite fixtures; and
- splitting the large UI command-handler module by domain.

### 5. Cost controls

- persistent per-Task token/cost attribution, monetary budgets per business, and approval thresholds before cloud spend.

### 6. Sandboxed programmable Workers

- OS/container isolation with explicit resource and time budgets if/when real operator use cases require host filesystem or process execution (currently fail-closed by default).

## Later architectural directions

Exploratory ideas documented in later conceptual chapters, not near-term promises:

- multi-tenant isolation and hosted team deployments;
- federated cross-Enterprise delegation;
- Enterprise versioning and staged migrations; and
- evidence-gated operational improvement proposals.

## How this roadmap changes

Update this file when an item becomes supported, changes priority, or is discarded. Move implemented features into "Supported now."

# Business Requirements Document — Arturo v0.8.0: Governed MCP Integration

```markdown
## 1. Executive Summary & Project Objectives

Arturo `v0.7.0` delivers deterministic Governance, content-bound go-aheads, personal Ed25519 signing keys (`/my-key`), hash-chained audit logs, client-isolated Operational Memory, safe backups (`npm run backup`), and HMAC-signed cloud spend budgets (`/budget`).

**v0.8.0** introduces **Governed Model Context Protocol (MCP) Integration** — connecting Arturo cleanly to the broader MCP ecosystem *without compromising Arturo's zero-trust, fail-closed security claims*:

1. **Read-Only Governed MCP Client (Phase 1):** Allow business owners to enrol remote **HTTPS Streamable HTTP MCP servers** in SQLite behind HMAC-SHA256 integrity signing and **SHA-256 tool-schema/description pinning** (defending against "rug-pull" prompt-injection attacks where a remote MCP server silently mutates a tool's description or schema after approval). Allow human-published, HMAC-signed deterministic Procedures to invoke pinned read-only MCP tools (`mcp.call`) over Arturo's hardened DNS-pinned, SSRF-protected HTTPS transport (`httpCapabilityAdapter.ts`).
2. **Local `stdio` Governed MCP Server (Phase 3):** Provide a zero-dependency local `stdio` MCP server entrypoint (`npm run mcp:server`) so external AI clients (Claude Desktop, Cursor, VS Code / Antigravity agents) can inspect business overview/tasks/files and submit bounded Tasks through Arturo's deterministic governance firewall — **never** approving, signing off, editing policies/budgets, or bypassing human gates.
3. **Plain-English Operator Visibility & Zero New Dependencies:** Expose `/mcp` on the primary terminal interface (`npm run ui`), surface MCP posture and `[ALERT]` tamper/drift warnings in `/governance` and `/overview`, implement MCP JSON-RPC 2.0 natively with **zero new external runtime dependencies**, and keep `ROADMAP.md` / `README.md` / `THREAT_MODEL.md` strictly accurate.

---

## 2. Target Audience / User Personas

- **Persona 1 — Solo Professional / Business Owner (Primary):** Runs a small practice or managed service locally (e.g., Harbour Legal, Aotearoa Managed Infrastructure). Wants safe, read-only access to approved external MCP data sources (e.g., advisory feeds, status catalogs, document indexes) and wants their IDE or desktop AI assistant to queue bounded Tasks into Arturo without ever gaining authority to approve or sign off work.
- **Persona 2 — Team Member / Non-Owner Worker:** Signed into Arturo with limited authority. Can inspect configured MCP servers and read-only pinned tools via `/mcp` (read-only), and run Tasks/Procedures that use owner-approved MCP tools, but cannot enrol, re-pin, or remove MCP servers.
- **Persona 3 — External MCP Client (Claude Desktop / Cursor / IDE Agent):** Connects over local `stdio` to `npm run mcp:server` as an untrusted requester. Can query read-only Arturo state (overview, tasks, files, governance summary) and submit bounded Tasks that enter the exact same canonical `createTask` / deterministic Governance queue as terminal users — never mutating approvals, sign-offs, keys, policies, or budgets.

---

## 3. In-Scope vs. Out-of-Scope

### In-Scope (v0.8.0)
- **WS1 — Signed MCP Server Registry & SHA-256 Tool Pinning (SQLite):**
  - Persistent SQLite table `mcp_servers` (registered in `resetRegistry.ts`).
  - Owner-only enrolment, tool discovery (`tools/list`), explicit SHA-256 pinning of canonical `{ name, title, description, inputSchema, annotations }` per tool, re-pinning, and removal.
  - HMAC-SHA256 signing (`purpose: "mcp-server", version: 1`) verified via `crypto.timingSafeEqual`; any tampered SQLite row fails closed with `[ALERT]`.
  - Read-only enforcement: only tools explicitly allowed as read-only (defaulting to denying tools whose MCP `annotations.readOnlyHint === false` or `annotations.destructiveHint === true`) can be pinned and invoked in `v0.8.0`.
- **WS2 — Zero-Dependency Streamable HTTP MCP Client & Deterministic `mcp.call` Procedure Step:**
  - Native JSON-RPC 2.0 Streamable HTTP client (`initialize`, `tools/list`, `tools/call`) built on Arturo's existing hardened HTTPS / DNS-pinning / IPv4-mapped IPv6 SSRF-blocking / `ARTURO_HTTP_ALLOWED_HOSTS` allowlist / bounded streaming byte cap (`httpCapabilityAdapter.ts`).
  - Pre-call verification against pinned SHA-256 tool hashes and live drift detection (refusing execution with `[ALERT]` if the server record is tampered or the requested tool is unpinned/drifted).
  - Support `action: "mcp.call"` inside HMAC-signed deterministic Procedures (`procedureExecution.ts`), requiring explicit `web` capability authorization, recording capability receipts, and wrapping every returned payload with explicit external untrusted-source provenance + bounded byte size.
- **WS3 — Plain-English `/mcp` Terminal Command & Governance Visibility:**
  - `/mcp` / `/mcp list` (status of enrolled MCP servers and pinned tools), `/mcp add <name> --url <https-url> [--secret <secret-name>]`, `/mcp inspect <name>`, `/mcp pin <name> [--tool <tool-name>]`, `/mcp remove <name>`.
  - Plain-English (~12-year-old reading level) `NO_COLOR=1`-safe copy (`[ALERT]`, `[BLOCKED]`, `Verified`), owner-only mutation enforcement when sign-in is on, quiet-when-unused `/overview` posture, and live `MCP tools:` line in `/governance`.
  - Updated `/help`, `/help mcp`, `cli/docs/command-reference.md`, and worker session allowlist (`ALWAYS_ALLOWED_FOR_WORKER` read-only `/mcp`).
- **WS4 — Local `stdio` Governed MCP Server (`npm run mcp:server`):**
  - Zero-dependency newline-delimited JSON-RPC 2.0 `stdio` MCP server implementing `initialize`, `notifications/initialized`, `ping`, `tools/list`, and `tools/call`.
  - Exposes strictly bounded tools:
    1. `arturo_overview` (read-only live overview & safety posture)
    2. `arturo_list_tasks` (read-only list of recent Tasks and statuses)
    3. `arturo_inspect_task` (read-only Task details, governance receipt, result preview, estimated cost)
    4. `arturo_list_files` (read-only list of saved Artefacts)
    5. `arturo_governance_status` (read-only live governance, audit log, memory, budget, and MCP posture)
    6. `arturo_submit_task` (submits a bounded Task through canonical `createTask` / `enqueueJob` + deterministic Governance evaluation; returns `taskId`, `status`, and whether human `/approve` is required — **never** auto-approves or auto-signs off).
  - Hard negative guarantee: **zero** MCP server tools for `/approve`, `/reject`, `/signoff`, `/reset`, `/budget set`, `/mcp add`, `/my-key`, `/owner-password`, or policy edits.
- **WS5 — End-to-End Smoke Test, Docs & `v0.8.0` Packaging:**
  - Extend `scenarioSmoke.test.ts` with deterministic MCP client pinning, rug-pull drift refusal, `mcp.call` deterministic Procedure execution (via local stub transport), and `stdio` MCP server JSON-RPC framing & firewall tests.
  - Update `ROADMAP.md`, `README.md`, `THREAT_MODEL.md`, `cli/docs/command-reference.md`, and bump `cli/package.json` / `cli/package-lock.json` to `0.8.0`.

### Out-of-Scope (Deferred to v0.9.0+)
- **Write / Destructive MCP Tools (Phase 2):** Calling external MCP write/mutating tools bound to H1 `jobContentHash` + H2 Ed25519 co-signing.
- **Spawning Untrusted Local `stdio` Child MCP Servers:** Executing arbitrary local child processes from Arturo's client runtime (requires OS/container sandboxing).
- **Autonomous Free-Form LLM Tool Discovery:** AI Workers discovering or calling unpinned MCP tools on their own without an owner-pinned record and signed Procedure.
- **Remote / Network-Exposed Arturo MCP Server:** `npm run mcp:server` is local `stdio` only (no HTTP listener or public network exposure).
- **OAuth 2.1 Dynamic Client Registration for MCP:** Static header secret injection via Arturo's existing encrypted `apiSecretStore` is used for authenticated HTTPS MCP servers in `v0.8.0`.

---

## 4. Functional Requirements (User Stories & Acceptance Criteria)

### US-1: Owner-Enrolled, HMAC-Signed MCP Server Registry with SHA-256 Tool Pinning
**As a** business owner, **I want to** enrol trusted HTTPS MCP servers and cryptographically pin their allowed read-only tools **so that** a remote server cannot silently alter tool behavior or inject hidden instructions later.

**Acceptance Criteria:**
- AC-1.1: Enrolling an MCP server requires a valid `https://` URL whose host is explicitly allowed by `ARTURO_HTTP_ALLOWED_HOSTS` (refusing HTTP, private/loopback/IPv4-mapped IPv6 targets, and non-allowlisted hosts).
- AC-1.2: Each enrolled server record in SQLite (`mcp_servers`) is HMAC-SHA256 signed (`purpose: "mcp-server", version: 1`) over `{ enterpriseId, name, url, secretName, pinnedTools, updatedBy, updatedAt }` and verified with `crypto.timingSafeEqual`.
- AC-1.3: Pinning computes a canonical SHA-256 digest of each tool's `{ name, title, description, inputSchema, annotations }`. Tools declaring `annotations.readOnlyHint === false` or `annotations.destructiveHint === true` are refused in `v0.8.0`.
- AC-1.4: When sign-in is enabled for the business, only the business Owner may add, pin/re-pin, or remove MCP servers; non-owners receive `[BLOCKED]`.
- AC-1.5: Direct SQLite modification of any `mcp_servers` row causes verification to return `state: "tampered"`, blocks all MCP calls for that server, and surfaces `[ALERT]` in `/mcp`, `/governance`, and `/overview`.

### US-2: Anti-Rug-Pull Drift Detection & Governed Read-Only Streamable HTTP Client
**As a** business owner, **I want** Arturo to verify remote MCP tool definitions against their pinned SHA-256 hashes and enforce strict HTTPS/SSRF/byte-cap transport rules **so that** remote tool rug-pulls and oversized/untrusted payloads fail closed before reaching any Worker.

**Acceptance Criteria:**
- AC-2.1: The Streamable HTTP MCP client sends JSON-RPC 2.0 requests (`initialize`, `tools/list`, `tools/call`) over Arturo's hardened DNS-pinned HTTPS transport with timeout and bounded streaming byte cap (e.g., 256 KB max response body).
- AC-2.2: Before invoking `tools/call`, the client verifies (a) the server's HMAC signature, (b) that the requested tool is pinned, and (c) optionally re-checks live `tools/list` (or enforces pinned hash match when verifying), failing closed with `[ALERT]` if the remote tool's SHA-256 hash differs from the pinned hash.
- AC-2.3: Every `tools/call` result is tagged with explicit untrusted external provenance (`source: "mcp:<server>/<tool>"`, `verified: false`, `pinnedHash`), truncated/rejected if exceeding the response byte ceiling, and recorded as a runtime event/receipt.
- AC-2.4: Optional bearer/header authentication reads only from Arturo's encrypted `apiSecretStore` (`secretName`) — secrets are never stored in plaintext in `mcp_servers` or logged in events/UI output.

### US-3: Deterministic `mcp.call` Procedure Step
**As a** business owner, **I want** human-published, HMAC-signed deterministic Procedures to call pinned read-only MCP tools **so that** AI Workers can gather live external data deterministically without ever choosing arbitrary tools or URLs on their own.

**Acceptance Criteria:**
- AC-3.1: `procedureExecution.ts` supports deterministic step `action: "mcp.call"` with signed `params: { server, tool, arguments? }`.
- AC-3.2: Execution fails closed if the Procedure lacks `"web"` in `requiredCapabilities`, the Worker lacks `"web"` capability, the server is tampered/missing, or the tool is unpinned/drifted.
- AC-3.3: Step output is recorded cleanly as bounded external evidence with provenance metadata and never auto-signed-off.

### US-4: Plain-English `/mcp` Terminal Command & Live Governance Visibility
**As a** non-technical operator, **I want** a clear `/mcp` command and quiet-when-unused safety posture lines **so that** I can inspect, add, pin, or remove external MCP tools without reading raw JSON-RPC or cryptographic jargon.

**Acceptance Criteria:**
- AC-4.1: `/mcp` (and `/mcp list`) displays enrolled servers, pinned tool counts, and clear next-step commands; `/mcp inspect <name>` lists pinned tools and their short hash fingerprints; `/mcp add`, `/mcp pin`, and `/mcp remove` perform owner-gated changes with clear plain-English feedback.
- AC-4.2: Unknown flags (e.g. `--uri`) are refused explicitly via `findUnknownUiFlags`.
- AC-4.3: `/overview` stays completely silent about MCP when no MCP servers are enrolled or all are healthy; any tampered server record immediately raises `[ALERT]` in `/overview` and `/governance`.
- AC-4.4: `/governance` displays an honest `MCP tools:` posture line (`None connected` vs. `N server(s) · M pinned read-only tool(s)` vs. `[ALERT]`).
- AC-4.5: `/mcp` is documented in `/help`, `/help mcp`, and `cli/docs/command-reference.md` (passing `uiCommandReferenceDoc.test.ts` and `uiGuidanceConformance.test.ts`).

### US-5: Local `stdio` Governed MCP Server (`npm run mcp:server`)
**As an** operator using Claude Desktop, Cursor, or another MCP-compatible IDE agent, **I want** to connect my external AI assistant to Arturo over local `stdio` **so that** it can inspect status and queue bounded Tasks through Arturo's deterministic governance firewall without bypassing human approvals or sign-offs.

**Acceptance Criteria:**
- AC-5.1: `cli/src/mcp/mcpStdioServer.ts` (wired to `npm run mcp:server` in `cli/package.json`) speaks MCP JSON-RPC 2.0 over newline-delimited `stdin`/`stdout` (never writing logs to `stdout`, using `stderr` only for diagnostics).
- AC-5.2: Exposes strictly 6 bounded tools: `arturo_overview`, `arturo_list_tasks`, `arturo_inspect_task`, `arturo_list_files`, `arturo_governance_status`, and `arturo_submit_task`.
- AC-5.3: `arturo_submit_task` validates inputs strictly (rejecting missing/blank instruction or unknown business/function), routes through Arturo's canonical Task creation & deterministic Governance evaluation, marks task provenance clearly as submitted via MCP, and **never** approves, signs off, or executes consequential work without human go-ahead.
- AC-5.4: Calling any unknown tool or sending malformed/oversized JSON-RPC messages returns a standard JSON-RPC error without crashing the process; **zero** tools exist to approve, reject, sign off, modify budgets/policies/MCP servers, or reset data.

### US-6: End-to-End Verification, Documentation & `v0.8.0` Packaging
**As a** maintainer, **I want** deterministic tests, updated security/product docs, and a clean `0.8.0` build **so that** all claims in `README.md`, `ROADMAP.md`, and `THREAT_MODEL.md` match verified code.

**Acceptance Criteria:**
- AC-6.1: `scenarioSmoke.test.ts` covers MCP server enrolment, SHA-256 tool pinning, rug-pull drift refusal, SQLite tamper `[ALERT]`, deterministic `mcp.call` Procedure step, and `stdio` MCP server JSON-RPC handling (including firewall refusal of non-existent approval/mutation tools).
- AC-6.2: `ROADMAP.md`, `README.md`, and `THREAT_MODEL.md` accurately describe `v0.8.0` MCP guarantees and residual boundaries (no write MCP tools yet, no local `stdio` child-server spawning, static host allowlist + secret store).
- AC-6.3: `cli/package.json` and `cli/package-lock.json` are bumped to `0.8.0`, with zero new runtime dependencies, `tsc --noEmit` green, `tsc -p tsconfig.build.json` producing `0` test files in `dist/`, and `resetRegistry.test.ts` passing with `mcp_servers` registered.

---

## 5. Non-Functional Requirements

- **Security:**
  - Zero new external runtime dependencies (native Node.js 22+ `crypto`, `http`/`https`, `readline`).
  - HTTPS-only + `ARTURO_HTTP_ALLOWED_HOSTS` allowlist + DNS IP pinning + IPv4-mapped IPv6 / loopback / private-IP SSRF blocking on every outbound MCP client request.
  - HMAC-SHA256 (`timingSafeEqual`) on `mcp_servers` rows and canonical SHA-256 pinning on every tool definition; fail closed on any mismatch or corruption.
  - Strict bounded request/response byte limits (256 KB max response body, 15s default timeout, 1 MB max `stdio` JSON-RPC line) to prevent memory exhaustion.
  - Zero secret leakage in SQLite `mcp_servers` payloads, terminal output, or runtime events.
- **Usability & Accessibility:**
  - Plain-English copy (~12-year-old reading level) matching `.agents/rules/plain-language-ui.md`.
  - `NO_COLOR=1` safe markers (`[ALERT]`, `[BLOCKED]`, `Verified`) with no ANSI escapes in stored data.
- **Performance & Reliability:**
  - All unit & smoke tests run deterministically offline without live network access (using injected/mocked transport or in-process JSON-RPC message handlers).
  - `stdio` MCP server handles malformed lines gracefully without unhandled exceptions and never pollutes `stdout`.

---

## 6. Open Questions / Future Considerations

1. **v0.9.0 Phase 2 (Write MCP Tools):** Binding consequential external MCP writes to H1 `jobContentHash` + H2 personal Ed25519 co-signing, with per-argument schema validation and idempotency keys.
2. **v0.9.0+ Sandboxed Local `stdio` Child Servers:** Evaluating container/OS sandboxing before allowing Arturo's client to spawn local third-party MCP server executables.
3. **Interactive Guided `/mcp` Menu:** Adding a numbered interactive wizard for `/mcp` (alongside `/budget` and `/my-key`) for non-technical operators who prefer menu choices over flags.
```

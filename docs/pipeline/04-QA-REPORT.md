# Quality Assurance Report — v0.8.0 (Governed MCP Integration)

## Analysis

### Scope Evaluated
- **Stage 1 BRD:** `docs/pipeline/01-BRD.md` (US-1 through US-6)
- **Stage 2 UX Spec:** `docs/pipeline/02-UX-SPEC.md` (plain-English `/mcp`, quiet-when-unused `/overview`, `/governance` `MCP tools:` line, transparent `stdio` firewall receipts, `NO_COLOR=1` / WCAG 1.4.1 compliance)
- **Stage 3 Implementation + Stage 4 Security Remediations:**
  - HMAC-signed SQLite MCP server registry & canonical SHA-256 read-only tool pinning (`mcp_servers`, `mcpServerRepository.ts`, `mcpToolPinning.ts`, `mcpRegistry.ts`, `resetRegistry.ts`)
  - Zero-dependency Streamable HTTP MCP client (`mcpHttpClient.ts`, reusing `httpCapabilityAdapter.ts` DNS pinning, SSRF blocking, `ARTURO_HTTP_ALLOWED_HOSTS`, 256 KB streaming cap, and JSON-RPC `id` matching) + deterministic `mcp.call` step (`procedureExecutor.ts`)
  - Plain-English `/mcp` terminal command & `/governance` / `/overview` visibility (`uiMcpCommand.ts`, `uiGovernanceSummary.ts`, `uiCommandHandlers.ts`, `uiUserSession.ts`, `uiCommandHelp.ts`, `uiCommandLongHelp.ts`, `command-reference.md`)
  - Zero-dependency local `stdio` governed MCP server (`mcpStdioServer.ts`, `npm run mcp:server`) exposing strictly 6 bounded read/submit tools through canonical `createTask`
  - End-to-end smoke test (`scenarioSmoke.test.ts`), docs (`ROADMAP.md`, `README.md`, `THREAT_MODEL.md`), and `0.8.0` packaging (`cli/package.json`, `cli/package-lock.json`)

### Verification Summary (Observed Results)
- `tsc --noEmit`: **Passed (0 errors)**
- `tsc -p tsconfig.build.json`: **Passed (0 errors, 0 test files in `dist/`)**
- `npm pack --dry-run`: **Passed (`arturo-cli-0.8.0.tgz`, 642 files, 1.3 MB)**
- Targeted Vitest regression suite (`vitest run --fileParallelism=false --pool=forks`): **14/14 files, 95/95 tests passed (7.33 s)**
- Email intake/outbound bridges (`node --test`): **7/7 tests passed (96 ms)**
- V8 coverage across the 5 new `v0.8.0` MCP modules: **79.23% lines, 85.18% functions, 78.36% statements** (`mcpToolPinning.ts` 91.42%, `mcpRegistry.ts` 86.53%, `uiMcpCommand.ts` 79.85%, `mcpHttpClient.ts` 77.39%, `mcpStdioServer.ts` 69.44%)

### Remaining Risks & Non-Blocking Gaps
1. **Stateful `Mcp-Session-Id` header forwarding not yet implemented on the Streamable HTTP client:** Stateless Streamable HTTP MCP servers work cleanly, whereas remote servers that require echoing an `Mcp-Session-Id` header returned by `initialize` on subsequent `tools/list` / `tools/call` requests will need session-header forwarding in a `v0.8.1` follow-up.
2. **Encrypted secret-store bootstrap for `/mcp pin` on authenticated servers:** `/mcp add --secret <name>` stores only the secret reference name cleanly, and `McpCommandDeps` accepts an injected `ApiSecretStore`, but interactive terminal `/mcp pin` does not yet auto-open a persisted `apiSecretRepository` file path without an explicit store configuration.
3. **No interactive numbered menu for `/mcp`:** `/mcp` uses copy-pasteable subcommands (`/mcp add`, `/mcp pin`, `/mcp inspect`, `/mcp remove`), matching `/budget`.

---

## Test Cases

### Happy Path (Positive Testing)
1. **Enrol allowlisted HTTPS MCP server & pin read-only tools:** Owner runs `/mcp add "security-feed" --url https://example.com/mcp` and `/mcp pin "security-feed"` → HMAC-signed row persisted in `mcp_servers`, canonical SHA-256 digest locked for `readOnlyHint: true` tools, `/mcp inspect` prints 8-char fingerprint and 1-line description.
2. **Canonical key-order stability:** Reordering keys inside a remote tool's `inputSchema` produces the exact same SHA-256 digest and passes `verifyPinnedMcpTool`.
3. **Streamable HTTP JSON & SSE tool invocation:** `callPinnedMcpTool` parses both `application/json` and `text/event-stream` (`data: {...}`) responses with strict JSON-RPC `id` matching, returning `provenance: "mcp:<server>/<tool>"`, `verified: false`, and logging an audit event.
4. **Deterministic `mcp.call` Procedure step:** Human-published deterministic Procedure with `requiredCapabilities: ["web"]` executes `action: "mcp.call"` cleanly when run by a `web`-capable Worker.
5. **Local `stdio` MCP server (`npm run mcp:server`):** Responds cleanly to `initialize`, `notifications/initialized` (no stdout emission), `ping`, `tools/list` (strictly 6 tools), `arturo_overview`, `arturo_governance_status`, `arturo_list_tasks`, `arturo_inspect_task`, `arturo_list_files`, and `arturo_submit_task` (which routes through canonical `createTask` and holds governed work for `/approve`).
6. **Quiet-when-unused `/overview` & single-line `/governance`:** Zero MCP noise on `/overview` when healthy/unused; `/governance` displays `MCP tools: None connected` or `N server(s) · M locked read-only tool(s)`.

### Negative Testing
1. **Omitted `annotations` / `readOnlyHint` fails closed:** Remote tool omitting `annotations` or `readOnlyHint` (default `false` in MCP spec) or declaring `destructiveHint: true` is refused during pinning and verification.
2. **Rug-pull description/schema drift blocked before `tools/call`:** Mutating a remote tool's description after pinning causes `callPinnedMcpTool` to fail closed with `[ALERT]` and **never** invoke `tools/call`.
3. **Spoofed or mismatched JSON-RPC `id` rejected:** Direct JSON or trailing SSE frame with a non-matching `id` is rejected fail-closed.
4. **Plain HTTP & non-allowlisted hosts refused:** `http://example.com/mcp` and `https://evil.invalid/mcp` are rejected at enrolment and transport time.
5. **SQLite tampering fails closed across all surfaces:** Direct edit to `mcp_servers.record_json` triggers `state: "tampered"`, blocks all MCP calls, and emits `[ALERT]` in `/mcp`, `/governance`, and `/overview`.
6. **Non-owner mutation blocked when sign-in is on:** Signed-in non-owners can read `/mcp` / `/mcp inspect` but receive `[BLOCKED]` on `/mcp add`, `/mcp pin`, and `/mcp remove`.
7. **Governance firewall on local `stdio` MCP server:** Calling `arturo_approve`, `arturo_signoff`, `arturo_reset`, `arturo_budget_set`, or `arturo_mcp_add` returns JSON-RPC error `-32602` (`terminal/owner only`); untyped Tasks on a law practice are refused by canonical `createTask`; flag-shaped arguments (`--*`) are rejected.

### Extreme Edge Cases
1. **Uppercase URL scheme (`HTTPS://EXAMPLE.COM/mcp`):** Normalized via `new URL(...)` to `https://example.com/mcp` at enrolment and verifies cleanly on read.
2. **Oversized remote `tools/list` (>200 tools):** Rejected fail-closed (`maximum allowed is 200`) before persisting to SQLite.
3. **Oversized `stdio` JSON-RPC line (>1 MB) & oversized `arturo_submit_task` instruction (>8,000 chars):** Rejected cleanly with JSON-RPC / tool error without crashing the `stdio` loop or bloating SQLite `jobs`.
4. **Malformed JSON on `stdio`:** Returns standard JSON-RPC `-32700` Parse error while keeping the server loop alive.
5. **Missing `web` capability on deterministic `mcp.call`:** Procedure resolution refuses execution before any step runs.
6. **`/reset` cleanliness:** `resetRegistry.test.ts` confirms `mcp_servers` (`mcpServerRepository`) is registered and cleared cleanly on `/reset`.

---

## Bug Reports

### Bug Report 1 (Non-Blocking Enhancement)
- **Issue Title:** Streamable HTTP MCP client does not yet forward `Mcp-Session-Id` across stateful endpoints
- **Steps to Reproduce:**
  1. Enrol a remote Streamable HTTP MCP server that issues an `Mcp-Session-Id` response header during `initialize` and rejects `tools/list` / `tools/call` without that header.
  2. Run `/mcp pin "<server>"`.
- **Expected Behavior:** The client captures `Mcp-Session-Id` from `initialize` and echoes it on subsequent `tools/list` and `tools/call` requests within the same call sequence.
- **Actual Behavior:** Stateless Streamable HTTP servers succeed; stateful servers requiring `Mcp-Session-Id` return an HTTP/JSON-RPC session error.
- **Severity/Priority:** Low / Follow-up for `v0.8.1`

### Bug Report 2 (Non-Blocking UX Enhancement)
- **Issue Title:** Interactive `/mcp pin` on `--secret`-authenticated servers requires a configured `ApiSecretStore`
- **Steps to Reproduce:**
  1. Run `/mcp add "private-feed" --url https://example.com/mcp --secret my-token`.
  2. Run `/mcp pin "private-feed"` from the terminal without wiring an encrypted `ApiSecretStore` instance.
- **Expected Behavior:** `/mcp pin` automatically loads `my-token` from the installation's default encrypted secret store file when `API_SECRET_ENCRYPTION_KEY` is configured.
- **Actual Behavior:** Fails closed with a clear message (`no secret store was provided`) unless a store is supplied programmatically via `McpCommandDeps`.
- **Severity/Priority:** Low / Follow-up for `v0.8.1`

---

## Recommendations

1. **Ship `v0.8.0` now:** All Stage 1 BRD acceptance criteria, Stage 2 UX specs, and all 7 Stage 4 security/maintainability findings are resolved and verified across 14 Vitest files (95/95 tests), 7/7 bridge tests, clean `tsc` production build (`0` test files in `dist/`), and clean `npm pack`.
2. **Follow-ups for `v0.8.1` / `v0.9.0`:**
   - Capture and echo `Mcp-Session-Id` headers across `initialize` → `tools/list` → `tools/call` in `mcpHttpClient.ts`.
   - Wire a default data-directory encrypted secret store loader for `/mcp pin` and deterministic `mcp.call` steps when `secretName` is set.
   - Implement **MCP Phase 2 (Write MCP Tools)** in `v0.9.0` bound to H1 `jobContentHash` + H2 personal Ed25519 co-signing.

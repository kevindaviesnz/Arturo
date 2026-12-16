# Business Requirements Document — Arturo v0.8.1: MCP & Budget Polish

```markdown
## 1. Executive Summary & Project Objectives

`v0.8.1` closes the three non-blocking follow-ups logged in the `v0.7.0` and `v0.8.0` Quality Assurance reports so that both `/budget` and `/mcp` work seamlessly for real operators before `v0.9.0` (Governed MCP Phase 2 — Write Tools):

1. **Stateful Streamable HTTP MCP Sessions (`Mcp-Session-Id`):** Capture and forward the `Mcp-Session-Id` response header issued during `initialize` across subsequent `tools/list` and `tools/call` calls within the same client sequence, enabling stateful remote MCP servers.
2. **Default Encrypted Secret Store Loader for Authenticated MCP Servers:** Automatically load the business's encrypted `<data-dir>/api-secrets.json` file (AES-256-GCM via `API_SECRET_ENCRYPTION_KEY`) when `/mcp pin` or a deterministic `mcp.call` Procedure invokes a server enrolled with `--secret <name>`, failing closed cleanly if the key or secret is missing.
3. **Interactive Numbered Menus for `/budget` and `/mcp`:** When an operator runs bare `/budget` or bare `/mcp` in an interactive terminal (`isInteractiveSession()`), offer a plain-English numbered menu (mirroring `/governance` and `/my-key`) so non-technical owners never need to memorize CLI flags — while keeping non-interactive/scripted runs and explicit flag commands 100% unchanged and fail-closed.

---

## 2. Target Audience / User Personas

- **Solo Professional / Business Owner:** Wants to adjust cloud spend caps or connect/pin external read-only MCP servers by choosing simple numbered options (`1`, `2`, `3`) instead of typing flags.
- **Technical Operator Connecting Real Remote MCP Endpoints:** Connects Arturo to stateful Streamable HTTP MCP servers that require `Mcp-Session-Id` and bearer token authentication stored in Arturo's encrypted secret store.

---

## 3. In-Scope vs. Out-of-Scope

### In-Scope (v0.8.1)
- **WS1 — Stateful `Mcp-Session-Id` Header Forwarding (`httpCapabilityAdapter.ts` + `mcpHttpClient.ts`):**
  - Return optional response headers (`headers?: Readonly<Record<string, string>>`) on `HttpCapabilitySuccess` when `rawText: true` is used (or expose `mcp-session-id` cleanly).
  - Validate `Mcp-Session-Id` against CRLF/control characters and maximum length (256 chars) before forwarding to `tools/list` and `tools/call` on the same URL.
- **WS2 — Default Encrypted `ApiSecretStore` Loader (`runtimeStoragePaths.ts` + `mcpHttpClient.ts` + `uiMcpCommand.ts` + `procedureExecutor.ts`):**
  - Define canonical `<data-dir>/api-secrets.json` path helper (`getApiSecretsFile()`).
  - When `secretName` is set and no explicit `secretStore` was injected, load `<data-dir>/api-secrets.json` via `loadApiSecrets` (requiring `API_SECRET_ENCRYPTION_KEY`); fail closed with a clear plain-English error if the encryption key is unset, the file is tampered, or the named secret is absent.
  - Register `api-secrets` cleanly with `resetRegistry.ts` (preserving existing keep/clear policy cleanly so `resetRegistry.test.ts` stays green).
- **WS3 — Interactive Numbered Menus for `/budget` and `/mcp` (`uiBudgetCommand.ts`, `uiMcpCommand.ts`, `uiLineRouter.ts`):**
  - Only engage when `isInteractiveSession()` is true and the operator has owner edit rights (non-owners and non-interactive/CI/test shells receive the exact existing read-only status output without prompting).
  - `/budget` interactive menu: `1. Set or update spend limits` (guided prompts for daily, monthly, and per-task approval limits — blank keeps current), `2. Remove all spend limits` (requires `yes` confirmation). `ESC` or `q` cancels with zero changes.
  - `/mcp` interactive menu: `1. Connect a new external tool server` (guided name, `https://` URL, optional secret name), `2. Lock (pin) read-only tools for a server`, `3. Inspect a server's locked tools`, `4. Remove a server` (requires `yes` confirmation). `ESC` or `q` cancels with zero changes.
- **WS4 — Verification, Docs & `0.8.1` Version Bump:**
  - Co-located tests for `Mcp-Session-Id` forwarding & CRLF rejection, encrypted secret-store auto-loading & tamper/missing-key failure, and interactive `/budget` & `/mcp` menus.
  - Bump `cli/package.json` & `cli/package-lock.json` to `0.8.1`.

### Out-of-Scope (Deferred to v0.9.0)
- **Write / Destructive MCP Tools (Phase 2):** Deferred to `v0.9.0` (H1 `jobContentHash` + H2 Ed25519 co-signed write tools).
- **Interactive secret creation wizard (`/secret add`):** Operators continue managing `api-secrets.json` via `apiSecretRepository` / `saveApiSecrets` (or a dedicated follow-up command if needed).

---

## 4. Functional Requirements (User Stories & Acceptance Criteria)

### US-1: Stateful `Mcp-Session-Id` Forwarding on Streamable HTTP MCP Client
**As an** operator connecting to a stateful Streamable HTTP MCP server, **I want** Arturo to echo the server's `Mcp-Session-Id` header from `initialize` onto `tools/list` and `tools/call` **so that** standard stateful MCP servers work reliably.

**Acceptance Criteria:**
- AC-1.1: When `initialize` returns an `Mcp-Session-Id` HTTP response header, `discoverRemoteMcpTools` and `callPinnedMcpTool` forward `Mcp-Session-Id` on the follow-up `tools/list` and `tools/call` requests to the same server.
- AC-1.2: Header values containing control characters (`\r`, `\n`, `\0`) or exceeding 256 characters are rejected/ignored safely (never injected into outbound headers).
- AC-1.3: Stateless servers that omit `Mcp-Session-Id` continue working identically.

### US-2: Default Encrypted Secret Store Auto-Loader for Authenticated MCP Servers
**As an** operator connecting to a token-authenticated HTTPS MCP server, **I want** `/mcp pin` and deterministic `mcp.call` Procedures to automatically read the named bearer token from Arturo's encrypted `<data-dir>/api-secrets.json` store **so that** authenticated MCP servers work out of the box without plaintext secrets in SQLite.

**Acceptance Criteria:**
- AC-2.1: When a server has `secretName` configured and no explicit `secretStore` is passed, Arturo attempts to load `<data-dir>/api-secrets.json` using `loadApiSecrets`.
- AC-2.2: If `API_SECRET_ENCRYPTION_KEY` is missing, the secret file fails AES-256-GCM decryption, or `secretName` is not found in the store, the call fails closed with a plain-English `[BLOCKED]` error and never sends an unauthenticated request.
- AC-2.3: Secret values are never persisted in `mcp_servers` or written to logs/UI entries.

### US-3: Interactive Numbered Menus for `/budget` and `/mcp`
**As a** non-technical business owner using `npm run ui`, **I want** bare `/budget` and bare `/mcp` to show clear numbered menu options **so that** I can set spend limits or connect/pin/remove MCP servers without memorizing flags.

**Acceptance Criteria:**
- AC-3.1: In non-interactive sessions (`isInteractiveSession() === false`, including CI/scripts/non-TTY tests) or for non-owner workers, bare `/budget` and `/mcp` print their read-only status immediately and never open a pending prompt.
- AC-3.2: In an interactive TTY for an eligible owner, bare `/budget` displays the current budget summary followed by numbered choices (`1. Set or update spend limits`, `2. Remove all spend limits`), walks step-by-step through inputs, enforces the exact same `setBusinessBudget` / `removeBusinessBudget` validation, and cancels cleanly on `q` / `cancel` / `ESC`.
- AC-3.3: In an interactive TTY for an eligible owner, bare `/mcp` displays connected servers followed by numbered choices (`1. Connect a new server`, `2. Lock read-only tools`, `3. Inspect a server`, `4. Remove a server`), delegates to the exact canonical `enrollMcpServer` / `discoverRemoteMcpTools` / `pinMcpServerTools` / `removeMcpServer` functions, and cancels cleanly on `q` / `cancel` / `ESC`.
- AC-3.4: All existing explicit flag commands (`/budget set ...`, `/mcp add ...`, etc.) continue working unchanged.

---

## 5. Non-Functional Requirements

- **Security:** Zero new dependencies; strict CRLF/header sanitization on `Mcp-Session-Id`; AES-256-GCM fail-closed secret loading via `API_SECRET_ENCRYPTION_KEY`; zero bypass of owner-only sign-in checks in interactive menus.
- **Accessibility & Usability:** ~12-year-old plain-English prompts matching `.agents/rules/plain-language-ui.md`, `NO_COLOR=1` safe markers (`[ALERT]`, `[BLOCKED]`, `Verified`), zero ANSI escapes stored.
- **Compatibility:** `isInteractiveSession()` pinned to `false` by `vitest.setup.ts` ensures zero breakage to existing tests; interactive tests opt in via TTY mocking.

---

## 6. Open Questions / Future Considerations

1. **`v0.9.0` Governed MCP Phase 2 (Write Tools):** Immediately follows `v0.8.1` — consequential MCP write tools bound to H1 `jobContentHash` + H2 personal Ed25519 co-signing.
```

# Quality Assurance Report — v0.8.1 (MCP & Budget Polish)

## Analysis

### Scope Evaluated
- **Stage 1 BRD:** `docs/pipeline/01-BRD.md` (US-1 through US-3)
- **Stage 2 UX Spec:** `docs/pipeline/02-UX-SPEC.md` (interactive `/budget` and `/mcp` numbered menus, plain-English secret-store recovery, non-interactive safety)
- **Stage 3 Implementation + Stage 4 Security Remediations:**
  - Stateful `Mcp-Session-Id` capture & forwarding (`httpCapabilityAdapter.ts`, `mcpHttpClient.ts`)
  - Default encrypted `ApiSecretStore` auto-loader (`apiSecretRepository.ts` `getDefaultApiSecretsFile` + `tryLoadDefaultApiSecretStore` with symlink refusal & basename-only error messages, wired into `mcpHttpClient.ts`)
  - Interactive numbered menus for bare `/budget` and `/mcp` (`uiBudgetCommand.ts`, `uiMcpCommand.ts`, `uiLineRouter.ts`, `uiOwnerSignIn.ts`) with live session re-verification on every mutation
  - `0.8.1` version bump (`cli/package.json`, `cli/package-lock.json`, `mcpStdioServer.ts`)

### Verification Summary (Observed Results)
- `tsc --noEmit`: **Passed (0 errors)**
- `tsc -p tsconfig.build.json`: **Passed (0 errors, 0 test files in `dist/`)**
- `npm pack --dry-run`: **Passed (`arturo-cli-0.8.1.tgz`, 642 files, 1.3 MB)**
- Targeted Vitest regression suite (`vitest run --fileParallelism=false --pool=forks`): **12/12 files, 77/77 tests passed (5.52 s)**
- Email intake/outbound bridges (`node --test`): **7/7 tests passed (98 ms)**

### Remaining Risks & Non-Blocking Gaps
- None blocking for `v0.8.1`. The two low-priority follow-ups from `v0.8.0` (`Mcp-Session-Id` forwarding and default encrypted secret-store auto-loading) and the interactive menu follow-up from `v0.7.0` are now closed.

---

## Test Cases

### Happy Path (Positive Testing)
1. **Stateful `Mcp-Session-Id` forwarding:** Remote MCP server returns `Mcp-Session-Id: sess-live-42` on `initialize` → `discoverRemoteMcpTools` and `callPinnedMcpTool` echo `Mcp-Session-Id: sess-live-42` on subsequent `tools/list` and `tools/call` calls.
2. **Default encrypted secret-store auto-loading:** Saving an encrypted token to `<data-dir>/api-secrets.json` via `saveApiSecrets` lets `callPinnedMcpTool` authenticate automatically with `Authorization: Bearer <token>` when `secretStore` is omitted.
3. **Interactive `/budget` numbered menu (TTY):** Owner runs bare `/budget` → selects `1`, enters daily/monthly/skip → HMAC-signed budget saved; selects `2` → confirms `yes` → budget removed cleanly.
4. **Interactive `/mcp` numbered menu (TTY):** Owner runs bare `/mcp` → selects `1` to add server, `2` to pin read-only tools, `4` + `yes` to remove server.

### Negative Testing
1. **Session sign-out mid-menu fails closed:** Owner opens `/budget`, selects `2`, then signs out before typing `yes` → `answerBudgetMenu` re-checks live session authority and refuses with `[BLOCKED]`.
2. **Missing secret or missing `API_SECRET_ENCRYPTION_KEY` fails closed:** `tryLoadDefaultApiSecretStore` returns `[BLOCKED]` (with basename `api-secrets.json`, no host path leak) and sends zero outbound requests.
3. **Corrupted or symlinked `api-secrets.json` fails closed:** Decryption failure or symlinked file returns `[ALERT]` and sends nothing.
4. **CRLF / oversized `Mcp-Session-Id` rejected:** `sanitizeMcpSessionId` rejects header values containing `\r\n` or exceeding 256 characters.

### Extreme Edge Cases
1. **Non-interactive / CI sessions:** `isInteractiveSession()` returns `false`, so bare `/budget` and `/mcp` return read-only status immediately without opening pending menus.
2. **Abandoning an open menu via a new slash command or `ESC`/`q`:** `uiLineRouter.ts` clears `clearBudgetMenu()` and `clearMcpMenu()` and reports the abandoned flow cleanly.
3. **Sign-out / owner sign-in reset:** `clearOwnerSignIn()` clears any pending `/budget` and `/mcp` menu state.

---

## Bug Reports

*(Zero open defects found in `v0.8.1` after Stage 4 remediations.)*

---

## Recommendations

1. **Ship `v0.8.1` now** (merge PR and tag `v0.8.1`), then immediately begin **`v0.9.0` (Governed MCP Phase 2 — Write Tools)** bound to H1 `jobContentHash` + H2 personal Ed25519 co-signing.

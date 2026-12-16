# UX Specification — Arturo v0.8.1: MCP & Budget Polish

### 1. Pain Point Analysis

Non-technical business owners who run `npm run ui` expect everyday commands like `/budget` and `/mcp` to work like `/governance` and `/my-key` — showing their current status and letting them pick a numbered option (`1`, `2`, `3`) rather than memorizing CLI flags (`--daily`, `--monthly`, `--approval-over`, `--url`, `--secret`). At the same time, technical operators connecting real token-authenticated or stateful remote MCP servers hit dead-end errors when a server requires an `Mcp-Session-Id` header or when `--secret` fails without clear instructions on setting `API_SECRET_ENCRYPTION_KEY` and storing the encrypted token. Applying Nielsen Norman Group heuristics (*Consistency and standards*, *Recognition rather than recall*, and *Help users recognize, diagnose, and recover from errors*), `v0.8.1` should bring `/budget` and `/mcp` into parity with Arturo's interactive numbered menus while keeping non-interactive/CI runs and non-owner views 100% read-only and predictable.

### 2. Design Recommendations

1. **Consistent Interactive Numbered Menu for Bare `/budget` (Recognition Over Recall):**
   When an eligible owner runs bare `/budget` in an interactive TTY (`isInteractiveSession()`), show the exact existing plain-English spend summary followed by numbered choices:
   ```text
   ◆ Cloud AI budget
   Business          Harbour Legal
   Today             $0.00 of $5.00 daily limit (estimated USD)
   This month        $0.00 of $25.00 monthly limit (estimated USD)
   Ask first over    $1.00 per task
   Local AI          Free ($0.00 on this computer — never counts toward budget)

   1. Set or update spend limits
   2. Remove all spend limits

   Reply with a number, or ESC to go back.
   ```
   - Choosing `1` walks through three short plain-English prompts (`Daily cloud AI limit in USD`, `Monthly cloud AI limit in USD`, `Ask for approval on any cloud task over (USD)`), where pressing Enter keeps the current value or leaves it unset, and invalid values re-prompt with an example.
   - Choosing `2` asks for explicit `yes` confirmation before calling canonical `removeBusinessBudget`.
   - Non-interactive sessions and non-owner workers never open a pending prompt and see the read-only status immediately.

2. **Consistent Interactive Numbered Menu for Bare `/mcp` (Consistency & Safe Discovery):**
   When an eligible owner runs bare `/mcp` in an interactive TTY (`isInteractiveSession()`), display the connected servers followed by clear numbered actions (hiding server-specific actions when zero servers exist):
   ```text
   ◆ External tool servers (MCP)
   Business          Harbour Legal
   1. security-feed  Verified · 2 locked read-only tools · https://example.com/mcp

   1. Connect a new external tool server
   2. Lock (pin) read-only tools for a server
   3. Inspect a server's locked tools
   4. Remove a server

   Reply with a number, or ESC to go back.
   ```
   - Choosing `1` asks for `Server name`, `HTTPS URL`, and optional `Secret name (press Enter for none)` — then calls canonical `enrollMcpServer` and immediately prints the next step (`/mcp pin "<name>"`).
   - Choosing `2`, `3`, or `4` lets the owner pick a server by number (auto-selecting when only 1 server exists for `inspect`/`pin`, while `remove` always asks for explicit `yes` confirmation before deleting).

3. **Plain-English Failure Recovery for Authenticated & Stateful MCP Servers (Error Recovery):**
   When `/mcp pin` or deterministic `mcp.call` loads a server with `--secret "<name>"` from `<data-dir>/api-secrets.json` and something is missing or unreadable, fail closed with an actionable 1-sentence fix instead of a raw technical error:
   - Missing encryption key: `[BLOCKED] Secret "<name>" cannot be unlocked because API_SECRET_ENCRYPTION_KEY is not set. Set API_SECRET_ENCRYPTION_KEY in cli/.env and try again.`
   - Missing named secret: `[BLOCKED] Secret "<name>" was not found in your encrypted API secret store (<path>). Save it first before connecting this server.`
   - Corrupted/wrong-key secret file: `[ALERT] Could not unlock your encrypted API secret store — check API_SECRET_ENCRYPTION_KEY or restore from backup. Nothing was sent.`
   - Stateful `Mcp-Session-Id` forwarding stays completely invisible to the operator on success and rejects malformed/CRLF session headers fail-closed without leaking raw header bytes.

### 3. Edge Case & Accessibility Concern

**Preventing Prompt Hijacking in Non-Interactive Sessions, Bots, and Screen Readers (WCAG 3.2.2 & 3.3.2):**
An interactive menu that triggers unexpectedly inside automated tests, piped scripts, or non-owner sessions would hang or swallow the next slash command. Both `/budget` and `/mcp` menus must gate strictly on `isInteractiveSession() && canEdit`, clear pending state cleanly on `ESC`, `q`, `cancel`, or when a new `/command` is typed, expose explicit `NO_COLOR=1` text markers (`[BLOCKED]`, `[ALERT]`, `Verified`), and include clear step labels (`BUDGET · 1/3`, `MCP · 1/3`) so screen-reader and keyboard-only users always know where they are and how to exit.

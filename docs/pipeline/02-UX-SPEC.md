Appro# UX Specification — Arturo v0.8.0: Governed MCP Integration

### 1. Pain Point Analysis

Solo professionals and small-practice owners do not think in terms of "JSON-RPC 2.0 Streamable HTTP transports", "SHA-256 schema digests", or "rug-pull prompt injection" — they simply want to know **(a) which outside tool servers are connected to their business**, **(b) whether those tools can only read data or change anything**, **(c) if an outside server tried to change what a tool does behind their back**, and **(d) what an external assistant like Claude Desktop or Cursor is allowed to do when connected to Arturo**. Applying Nielsen Norman Group heuristics (*Match between system and the real world*, *Visibility of system status*, *Error prevention*, and *Help users recognize, diagnose, and recover from errors*), the main risks are: (1) overwhelming local-only operators who never connect MCP tools with noisy empty sections on `/overview`; (2) leaving non-technical owners unsure how to recover when a pinned tool changes on a remote server; and (3) causing confusion when an external IDE/desktop assistant submits a Task via `npm run mcp:server` and the user expects it to auto-run without noticing it is safely waiting for `/approve`.

### 2. Design Recommendations

1. **Plain-English `/mcp` Command with Action-First Next Steps (IA & Friction Reduction):**
   Translate every MCP concept into everyday language (`external tool server`, `read-only tools`, `locked fingerprint`, `Verified`) and print exact copy-pasteable commands at the bottom of every response so owners never have to memorize flags. Support `--flag=value` and reject typos (`--uri`) clearly.
   - **Empty state (`/mcp`):**
     ```text
     ◆ External tool servers (MCP)
     Business          Harbour Legal
     Status            No external tool servers connected.
     Safety rule       Read-only HTTPS servers only. Every tool must be locked by the owner before a checklist can use it.

     Add a server      /mcp add "<name>" --url https://example.com/mcp
     Connect an IDE    Run `npm run mcp:server` from cli/ (read-only + submit tasks only; never approves or signs off)
     ```
   - **Enrolled state (`/mcp` and `/mcp inspect "<name>"`):**
     ```text
     ◆ External tool servers (MCP)
     Business          Harbour Legal
     1. security-feed  Verified · 2 locked read-only tools · https://feeds.example.com/mcp

     Inspect tools     /mcp inspect "<name>"
     Lock tools        /mcp pin "<name>"
     Remove server     /mcp remove "<name>"
     ```
   - **Owner-only boundary for signed-in non-owners:** Non-owners can read `/mcp` and `/mcp inspect`, while `/mcp add`, `/mcp pin`, and `/mcp remove` fail closed with:
     `[BLOCKED] Only the business owner can add, lock, or remove external tool servers.`
   - **Anti-rug-pull drift recovery message (when a remote tool changes after pinning):**
     ```text
     [ALERT] Tool "lookup_cve" on "security-feed" changed since it was locked (expected a1b2c3d4, saw 9f8e7d6c). Nothing was run.
     Check the change with /mcp inspect "security-feed", or lock the new version as the owner with /mcp pin "security-feed".
     ```

2. **Quiet-When-Unused `/overview` & Honest Single-Line `/governance` Posture (Visibility Without Noise):**
   Follow the exact same progressive-disclosure pattern proven in `v0.7.0` `/budget`:
   - **`/overview`:** Emit **zero** MCP lines when no MCP servers are connected or when all enrolled servers verify cleanly. Only interrupt `/overview` when a server record fails HMAC tamper verification:
     `[ALERT] External tool server "<name>" failed tamper check — its tools are blocked. Run /mcp as the owner.`
   - **`/governance`:** Always show one concise `MCP tools:` line inside the Safety posture block:
     - When none connected: `MCP tools:         None connected`
     - When healthy: `MCP tools:         1 server · 2 locked read-only tools`
     - When tampered: `MCP tools:         [ALERT] 1 server failed tamper check — tools blocked.`

3. **Transparent Firewall Receipts on External `stdio` MCP Server (`npm run mcp:server`) (Error Prevention & Trust Clarity):**
   When an external AI client (Claude Desktop, Cursor, or IDE agent) calls `arturo_submit_task`, return a structured, plain-English receipt that makes Arturo's trust boundary unmistakable to both the calling AI and the human reading the chat:
   - Clearly report `taskId`, `status` (`queued` vs. `awaiting_approval`), `approvalRequired`, and the exact terminal command the human must run inside Arturo (`Run /approve <taskId> in Arturo to release it, then /signoff after inspecting the result.`).
   - Tag the created Task's governance/origin metadata clearly as `Submitted via local MCP` so the owner inspecting `/tasks` or `/approvals` knows at a glance that an external assistant requested it.
   - Keep `stdout` 100% pure JSON-RPC 2.0 (never printing banners, hints, or logs to `stdout`) so external MCP hosts never choke on startup output.

### 3. Edge Case & Accessibility Concern

**Color-Independent Tamper/Drift Warnings & Long Schema Readability in `NO_COLOR=1` / Screen Readers (WCAG 1.4.1 & 1.3.1):**
Because Arturo is a terminal-only tool used by operators with `NO_COLOR=1`, monochrome terminals, or screen readers, security states (`Verified`, `[BLOCKED]`, `[ALERT]`) must **never** rely on ANSI color or icons alone, and `/mcp inspect` must never dump raw multi-kilobyte JSON schemas to the screen. Every security line must start with an explicit plain-text marker (`[ALERT]`, `[BLOCKED]`, `Verified`), truncate long tool descriptions cleanly to one scannable line (~120 chars), and display only a short 8-character fingerprint (`fingerprint: a1b2c3d4`) rather than a 64-character hex wall that screen readers read character by character.

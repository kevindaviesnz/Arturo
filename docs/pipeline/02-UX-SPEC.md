# UX Specification — Arturo v0.9.0: Governed MCP Phase 2 (Consequential Write Tools)

### 1. Pain Point Analysis

Allowing an external MCP tool to *change* data outside Arturo (creating a ticket, posting a note, or modifying a remote record) is fundamentally riskier than reading data — an accidental bulk unlock, a silent tool-definition change, or a duplicate retry after a network blip can cause real-world harm. Applying Nielsen Norman Group heuristics (*Error prevention*, *Visibility of system status*, *Match between system and the real world*, and *Help users recognize, diagnose, and recover from errors*), the key friction points for solo professionals and small-team owners are: (1) accidentally unlocking write tools when they only meant to lock read-only tools; (2) not being able to tell at a glance which locked tools can only read vs. which can change external records; and (3) receiving confusing cryptographic errors when a write tool is blocked because `/approve` is missing, a personal key isn't unlocked, or a duplicate write was safely prevented.

### 2. Design Recommendations

1. **Deliberate Friction on Unlocking Write Tools (Error Prevention):**
   Keep default `/mcp pin "<server>"` strictly read-only so normal usage can never unlock a write tool by accident. Require the business owner to name a single write tool explicitly and confirm the extra risk:
   - Bulk `--allow-write` without `--tool` fails closed with an exact copy-pasteable fix:
     ```text
     [BLOCKED] Write tools must be locked one at a time.
     Name one specific tool: /mcp pin "<server>" --tool "<tool-name>" --allow-write
     ```
   - Destructive tools (`destructiveHint: true`) require `--allow-destructive` in addition to `--allow-write`, printing an unmistakable warning when locked:
     ```text
     Verified — locked 1 WRITE tool on "ticketing": create_ticket (requires human /approve before every run).
     ```
   - When a destructive tool is skipped because `--allow-destructive` was omitted:
     ```text
     [BLOCKED] Tool "delete_ticket" is marked destructive. Nothing was locked.
     If you truly intend to allow it behind human /approve gates, run:
       /mcp pin "ticketing" --tool "delete_ticket" --allow-write --allow-destructive
     ```

2. **Unmistakable Read-Only vs. Write Labelling in `/mcp inspect` and `/governance` (Visibility of System Status):**
   Make the external write surface impossible to miss in plain English without cluttering read-only businesses:
   - **`/mcp inspect "<server>"`:**
     ```text
     Server            ticketing
     Status            Verified (HTTPS · read-only + write tools behind /approve)
     URL               https://tickets.example.com/mcp
     Auth secret       ticket-api-token
     Locked tools      2 (1 read-only · 1 write)

     1. get_ticket [read-only] (fingerprint: a1b2c3d4)
        Read-only lookup for one support ticket.
     2. create_ticket [WRITE — requires /approve] (fingerprint: 9f8e7d6c)
        Creates one new support ticket in the queue.
     ```
   - **`/governance` `MCP tools:` line:**
     - Read-only only: `MCP tools:         1 server · 2 locked read-only tools`
     - With write tools: `MCP tools:         1 server · 1 read-only · 1 write tool (human /approve required)`
     - With tampered server: `MCP tools:         [ALERT] 1 server failed tamper check — tools blocked.`

3. **Plain-English Refusal & Duplicate-Write Receipts on `mcp.write` (Error Recovery):**
   Every deterministic write refusal must name *why* nothing was sent and *exactly what to do next*:
   - Missing or unverified `/approve`: `[BLOCKED] External write "ticketing/create_ticket" requires a verified human go-ahead for task-4. Run /approve task-4 first. Nothing was sent.`
   - Missing personal Ed25519 co-signature (when `requirePersonalKey: true`): `[BLOCKED] External write "ticketing/create_ticket" requires a personal signing key co-signature (/my-key). Nothing was sent.`
   - Duplicate write prevented by idempotency ledger: `[BLOCKED] External write "ticketing/create_ticket" for task-4 already ran (idempotency key 4a1b2c3d). Nothing was sent again.`
   - Read-only `mcp.call` pointing at a write tool: `[BLOCKED] Tool "create_ticket" on "ticketing" is a WRITE tool and cannot run in a read-only mcp.call step. Use an approval-gated mcp.write step instead. Nothing was sent.`

### 3. Edge Case & Accessibility Concern

**Color-Independent Risk Distinction Between Read-Only, Write, and Destructive Tools in `NO_COLOR=1` / Screen Readers (WCAG 1.4.1 & 1.3.1):**
A terminal operator with `NO_COLOR=1`, color blindness, or a screen reader must never have to rely on red/yellow color to distinguish a harmless read-only tool from a state-changing or destructive write tool. Every tool line in `/mcp inspect` must carry an explicit bracketed text tag right after the tool name (`[read-only]`, `[WRITE — requires /approve]`, or `[DESTRUCTIVE WRITE — requires /approve]`), every refusal must begin with `[BLOCKED]` or `[ALERT]`, and idempotency keys shown in receipts must be truncated to an 8-character prefix (`4a1b2c3d`) rather than dumping a 64-character hex string.

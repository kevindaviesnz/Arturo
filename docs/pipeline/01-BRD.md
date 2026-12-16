# Business Requirements Document — Arturo v0.9.0: Governed MCP Phase 2 (Consequential Write Tools)

```markdown
## 1. Executive Summary & Project Objectives

Arturo `v0.8.0` and `v0.8.1` shipped zero-dependency read-only Streamable HTTP MCP client support (`/mcp`, SHA-256 tool pinning, stateful `Mcp-Session-Id` forwarding, encrypted secret auto-loading, deterministic `mcp.call` Procedure steps) plus a local `stdio` governed MCP firewall server (`npm run mcp:server`).

**v0.9.0** delivers **Governed MCP Phase 2 — Consequential Write Tools** over allowlisted HTTPS, enabling businesses to authorize external state-changing MCP tool calls (such as creating tickets, posting CRM notes, or opening draft records) under Arturo's strictest deterministic trust boundary:

1. **Per-Tool Explicit Owner Write Pinning:** Bulk `/mcp pin` remains strictly read-only (`readOnlyHint: true`). Unlocking any write tool requires the business owner to name that single tool explicitly (`/mcp pin "<server>" --tool "<tool>" --allow-write`, and `--allow-destructive` if `destructiveHint: true`), storing its `accessMode: "write"` and canonical SHA-256 digest inside the HMAC-signed `mcp_servers` record.
2. **H1 `jobContentHash` + H2 Ed25519 Approval-Gated Write Execution (`mcp.write`):** Every external MCP write executes exclusively through a human-published, HMAC-signed deterministic Procedure step (`action: "mcp.write"`, requiring `execution` + `web` capabilities) tied to a live approved Job whose `jobContentHash` and signed human go-ahead (plus personal Ed25519 co-signature whenever enrolled) verify cleanly via canonical `resolveApprovalGate`.
3. **Deterministic Idempotency & Duplicate-Write Refusal (`mcp_write_executions`):** Persist a deterministic SHA-256 idempotency ledger in SQLite so retrying or replaying an approved Job/step can never fire the same external write twice.
4. **Honest Plain-English Visibility & Zero New Dependencies:** Distinguish read-only vs. write-enabled locked tools in `/mcp`, `/mcp inspect`, `/governance`, and `/overview` (`NO_COLOR=1` safe), keep zero new external runtime dependencies, and defer untrusted local `stdio` child-server spawning until OS/container sandboxing exists.

---

## 2. Target Audience / User Personas

- **Persona 1 — Business Owner / Practice Principal:** Wants AI-assisted deterministic workflows to perform bounded external writes (e.g., logging a support ticket or posting a status note via an allowlisted HTTPS MCP server), **only** after explicitly locking the exact tool, publishing the Procedure, and signing a content-bound `/approve` go-ahead for each Task.
- **Persona 2 — Team Member / Non-Owner Worker:** Can inspect which locked tools are read-only vs. write-enabled via `/mcp` and `/governance`, and can run approved Tasks if authorised, but can never enrol servers or unlock write tools.
- **Persona 3 — Auditor / Security Reviewer:** Inspects the hash-chained runtime event log and `mcp_write_executions` ledger to confirm exactly which Job, `jobContentHash`, human approver (and Ed25519 `personalKeyId`), tool SHA-256 pin, and idempotency key authorized every external MCP write.

---

## 3. In-Scope vs. Out-of-Scope

### In-Scope (v0.9.0)
- **WS1 — Per-Tool Write Pinning & Backwards-Compatible Registry Schema (`mcpToolPinning.ts`, `mcpRegistry.ts`):**
  - Extend `PinnedMcpTool` with optional `accessMode?: "read-only" | "write"` (defaulting to `"read-only"` when absent so existing `v0.8.x` signed rows remain 100% valid!) and `destructive?: boolean`.
  - Bulk `/mcp pin "<server>"` continues locking **only** `readOnlyHint: true` tools.
  - Explicit single-tool write pinning (`allowWrite: true`, requiring a single named tool) locks non-read-only tools with `accessMode: "write"`; tools declaring `destructiveHint: true` additionally require `allowDestructive: true`.
  - Live `verifyPinnedMcpTool` enforces both canonical SHA-256 match AND that a `read-only`-pinned tool never silently turns non-read-only, and a non-destructive `write`-pinned tool never silently turns `destructiveHint: true`.
- **WS2 — Persistent Write Idempotency Ledger & Approval-Gated `callPinnedMcpWriteTool` (`database.ts`, `mcpWriteExecutionRepository.ts`, `mcpHttpClient.ts`, `resetRegistry.ts`):**
  - New SQLite table `mcp_write_executions` (primary key `idempotency_key`, registered in `resetRegistry.ts`) storing `{ idempotencyKey, enterpriseId, jobId, procedureRef, stepIndex, serverName, toolName, pinnedSha256, jobContentHash, approvedBy, personalKeyId, executedAt, status }`.
  - `callPinnedMcpWriteTool` enforces 7 fail-closed gates before network I/O:
    1. Enrolled server HMAC signature verifies (`state === "verified"`).
    2. Tool is pinned with `accessMode === "write"` (read-only tools use `mcp.call`; unpinned tools fail closed).
    3. Live Job exists for `jobId`, belongs to `enterpriseId`, and matches `procedureRef` (when supplied).
    4. Canonical `resolveApprovalGate(job, getApprovalChain(job.id), true) === "approved"` (verifying H1 `jobContentHash` binding + H2 Ed25519 co-signature when enrolled + chain integrity). Optional `requirePersonalKey: true` refuses approvals lacking a verified Ed25519 `personalKeyId` + `personalSignature`.
    5. Deterministic idempotency check in `mcp_write_executions` — refuses duplicate execution before sending anything, and records the reservation before network I/O so even a partial timeout never silently double-fires on retry.
    6. Live `tools/list` SHA-256 anti-rug-pull verification passes (and `Mcp-Session-Id` + encrypted `api-secrets.json` auth work seamlessly).
    7. Sends `tools/call` (passing `X-Idempotency-Key` header via HTTP boundary or deterministic key metadata), records `mcp.write_executed` audit event with full approval + key provenance, and returns an external evidence envelope with `verified: false` (keeping `/approve` strictly separate from `/signoff`).
- **WS3 — Deterministic `mcp.write` Procedure Step & Governance Enforcement (`procedureExecutor.ts`, `jobGovernanceEngine.ts`):**
  - Add built-in deterministic handler `"mcp.write"` in `procedureExecutor.ts`:
    - Requires `step.capability === "execution"`, Procedure `requiredCapabilities` containing both `"web"` and `"execution"`, and Worker holding both `"web"` and `"execution"`.
    - Requires `input.approvedJobId` (refusing any unattached/ad-hoc run without a real approved Job!).
    - Uses ONLY HMAC-signed `step.params.{ server, tool, arguments, idempotencyKey?, requirePersonalKey? }`.
  - Ensure `callPinnedMcpTool` (read-only `mcp.call`) explicitly refuses tools pinned as `accessMode === "write"` so write tools can NEVER be invoked through the read-only path.
  - Ensure `jobGovernanceEngine.ts` deterministically requires human approval (`require-approval`) for any Job referencing a Procedure that contains an `mcp.write` step (even if no custom policy rule exists!).
- **WS4 — Plain-English `/mcp` Write Controls & Governance Visibility (`uiMcpCommand.ts`, `uiGovernanceSummary.ts`, `uiCommandHelp.ts`, `uiCommandLongHelp.ts`, `command-reference.md`):**
  - Support `/mcp pin "<server>" --tool "<tool>" --allow-write [--allow-destructive]` (owner-only, refusing bulk `--allow-write` without `--tool`).
  - Clearly label every locked tool in `/mcp inspect` as `[read-only]` vs. `[WRITE — requires /approve]` (and `[DESTRUCTIVE WRITE]` if applicable).
  - Update `/governance` `MCP tools:` line to separate counts honestly (e.g., `1 server · 2 read-only · 1 write tool (human /approve required)`).
- **WS5 — End-to-End Smoke Test, Docs & `0.9.0` Packaging:**
  - Extend `scenarioSmoke.test.ts` with full H1 + H2 co-signed `mcp.write` Procedure approval, execution, duplicate idempotency refusal, tamper/drift refusal, and read-only path isolation.
  - Sync `ROADMAP.md`, `README.md`, `THREAT_MODEL.md`, and bump `cli/package.json` / `cli/package-lock.json` / `mcpStdioServer.ts` to `0.9.0`.

### Out-of-Scope (Deferred to v0.10.0 / v1.0.0)
- **Spawning Local Third-Party `stdio` MCP Child Servers:** Deferred until OS/container Worker sandboxing exists (remains fail-closed).
- **Free-Form LLM-Chosen MCP Writes:** AI models never invent MCP write tool calls or arguments on the fly; write calls remain 100% deterministic, HMAC-signed Procedure steps bound to `jobContentHash`.
- **Automatic Remote Rollback Compensation:** External SaaS writes are non-transactional across networks; Arturo prevents duplicate sends via deterministic idempotency keys and records full audit receipts, rather than claiming automatic external undo.

---

## 4. Functional Requirements (User Stories & Acceptance Criteria)

### US-1: Explicit Single-Tool Owner Write Pinning
**As a** business owner, **I want** bulk `/mcp pin` to stay strictly read-only while letting me explicitly unlock one named write tool at a time **so that** an external server can never smuggle write tools into my business automatically.

**Acceptance Criteria:**
- AC-1.1: `/mcp pin "<server>"` without `--allow-write` continues locking only `readOnlyHint: true` tools and skipping write/unannotated tools.
- AC-1.2: `/mcp pin "<server>" --allow-write` without `--tool "<name>"` is refused (`[BLOCKED] Name one specific tool with --tool "<name>" when using --allow-write`).
- AC-1.3: `/mcp pin "<server>" --tool "<name>" --allow-write` locks that single tool with `accessMode: "write"` (if `destructiveHint: true`, refuses unless `--allow-destructive` is also passed), re-signs the HMAC server record, and preserves all other existing pinned tools.
- AC-1.4: Existing `v0.8.x` signed `mcp_servers` records without `accessMode` continue verifying cleanly as `read-only`.

### US-2: Approval-Gated, Content-Bound `mcp.write` Execution
**As a** business owner, **I want** every external MCP write call to require a verified, content-bound human `/approve` go-ahead (plus my personal Ed25519 co-signature when enrolled) **so that** no AI Worker, queued job tamper, or procedure swap can trigger an unauthorized external change.

**Acceptance Criteria:**
- AC-2.1: `callPinnedMcpTool` (read-only `mcp.call`) refuses any tool pinned with `accessMode: "write"`.
- AC-2.2: `callPinnedMcpWriteTool` and deterministic `mcp.write` Procedure steps fail closed unless: (a) server HMAC verifies, (b) tool is pinned `write`, (c) live Job exists and matches `enterpriseId` + `procedureRef`, (d) `resolveApprovalGate(job, chain, true) === "approved"` (verifying H1 `jobContentHash` and H2 Ed25519 co-signature when enrolled), and (e) live remote `tools/list` matches the pinned SHA-256 digest.
- AC-2.3: Modifying the Job's task/procedureRef/capabilities after `/approve` invalidates `jobContentHash` and blocks `mcp.write` fail-closed before any network request.
- AC-2.4: When `params.requirePersonalKey === true`, an approval without a verified Ed25519 `personalKeyId` + `personalSignature` is refused fail-closed.
- AC-2.5: `jobGovernanceEngine.ts` deterministically requires human approval (`effect: "require-approval"`) for any Job referencing a deterministic Procedure containing an `mcp.write` step.

### US-3: Deterministic Idempotency & Duplicate-Write Prevention
**As a** business owner, **I want** Arturo to guarantee that retrying or replaying an approved Job cannot send the same external MCP write twice **so that** network timeouts or retries never create duplicate external actions.

**Acceptance Criteria:**
- AC-3.1: Each `mcp.write` execution derives a deterministic SHA-256 idempotency key from `(enterpriseId, jobId, procedureRef, stepIndex, serverName, toolName, arguments)` (or uses signed `params.idempotencyKey`).
- AC-3.2: The key is atomically reserved (`INSERT` into `mcp_write_executions` primary key) BEFORE network I/O; any second attempt with the same key fails closed with `[BLOCKED]` and sends zero network requests.
- AC-3.3: `mcp_write_executions` is registered in `resetRegistry.ts` so `/reset` clears it cleanly and `resetRegistry.test.ts` passes.

### US-4: Plain-English Write Visibility in `/mcp` & `/governance`
**As an** operator, **I want** `/mcp inspect` and `/governance` to clearly distinguish read-only tools from write tools **so that** I can audit my external write surface at a glance in plain English.

**Acceptance Criteria:**
- AC-4.1: `/mcp inspect "<server>"` labels each tool `[read-only]` or `[WRITE — requires /approve]` (or `[DESTRUCTIVE WRITE — requires /approve]`).
- AC-4.2: `/governance` `MCP tools:` line displays separate read-only and write tool counts when any write tool is locked.
- AC-4.3: `/help mcp` and `cli/docs/command-reference.md` accurately document `--allow-write` and `--allow-destructive`.

---

## 5. Non-Functional Requirements

- **Security:**
  - Zero new external runtime dependencies.
  - Strict separation between read-only (`mcp.call`, `web`) and write (`mcp.write`, `web` + `execution` + verified H1/H2 approval).
  - Atomic SQLite idempotency reservation (`PRIMARY KEY` constraint) prior to outbound HTTPS POST to eliminate race-condition double writes.
  - Full audit trail in hash-chained runtime events (`mcp.write_executed`, `mcp.write_refused`) with zero secret leakage.
- **Accessibility & Plain Language:**
  - ~12-year-old plain-English labels, explicit `NO_COLOR=1` text markers (`[WRITE]`, `[DESTRUCTIVE WRITE]`, `[BLOCKED]`, `[ALERT]`, `Verified`).
- **Backwards Compatibility:**
  - Zero breaking changes to `v0.8.x` read-only MCP servers, pins, `mcp.call` Procedures, or `npm run mcp:server`.

---

## 6. Open Questions / Future Considerations

1. **`v0.10.0+` Sandboxed Local `stdio` Child Servers:** Evaluating container/OS sandboxing before allowing Arturo's MCP client to spawn local third-party executables.
2. **Continued `uiCommandHandlers.ts` Modularization & Parallel Test Isolation:** Splitting remaining large UI command groups and isolating per-file SQLite fixtures.
```

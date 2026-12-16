# Quality Assurance Report — v0.9.0 (Governed MCP Phase 2 — Consequential Write Tools)

## Analysis

### Scope Evaluated
- **Stage 1 BRD:** `docs/pipeline/01-BRD.md` (US-1 through US-4)
- **Stage 2 UX Spec:** `docs/pipeline/02-UX-SPEC.md` (single-tool write pinning friction, `[read-only]` / `[WRITE — requires /approve]` / `[DESTRUCTIVE WRITE]` tags, plain-English refusal & idempotency receipts, `NO_COLOR=1` / WCAG 1.4.1 compliance)
- **Stage 3 Implementation + Stage 4 Security Remediations:**
  - Single-tool explicit write pinning (`mcpToolPinning.ts`, `mcpRegistry.ts`, backwards-compatible with `v0.8.x` read-only pins)
  - Atomic SQLite idempotency ledger (`mcp_write_executions` with `PRIMARY KEY (idempotency_key)` + `UNIQUE INDEX (job_id, step_index, server_name, tool_name)`, `mcpWriteExecutionRepository.ts`, `resetRegistry.ts`)
  - 7-gate approval-bound `callPinnedMcpWriteTool` (`mcpHttpClient.ts`: HMAC server verification, write-pin check, strict `enterpriseId` + `procedureRef` binding, canonical `resolveApprovalGate` H1 `jobContentHash` + H2 Ed25519 co-signature + release-only `kind` filter + multi-approver personal-key count, live SHA-256 anti-rug-pull pin check, atomic SQLite idempotency reservation + `X-Idempotency-Key` header)
  - Deterministic `mcp.write` Procedure step (`procedureExecutor.ts`) + deterministic Governance auto-approval gate (`jobGovernanceEngine.ts`)
  - Plain-English `/mcp pin --tool <name> --allow-write [--allow-destructive]`, bulk-refresh write-clear notice, `/mcp inspect` & `/governance` write visibility (`uiMcpCommand.ts`, `uiGovernanceSummary.ts`, `uiCommandHelp.ts`, `uiCommandLongHelp.ts`, `command-reference.md`)
  - End-to-end smoke test (`scenarioSmoke.test.ts`), synced docs (`ROADMAP.md`, `README.md`, `THREAT_MODEL.md`), and `0.9.0` packaging (`cli/package.json`, `cli/package-lock.json`, `mcpStdioServer.ts`)

### Verification Summary (Observed Results)
- `tsc --noEmit`: **Passed (0 errors)**
- `tsc -p tsconfig.build.json`: **Passed (0 errors, 0 test files in `dist/`)**
- `npm pack --dry-run`: **Passed (`arturo-cli-0.9.0.tgz`, 643 files, 1.3 MB)**
- Targeted Vitest regression suite (`vitest run --fileParallelism=false --pool=forks`): **15/15 files, 78/78 tests passed (8.31 s)**
- Email intake/outbound bridges (`node --test`): **7/7 tests passed (96 ms)**
- V8 coverage across the 5 `v0.9.0` MCP/write modules: **83.3% lines, 91.3% functions, 82.68% statements** (`mcpWriteExecutionRepository.ts` 100%, `mcpToolPinning.ts` 91.66%, `mcpRegistry.ts` 87.28%, `mcpHttpClient.ts` 83.73%, `uiMcpCommand.ts` 78.11%)

### Remaining Risks & Non-Blocking Gaps
1. **Non-transactional remote SaaS writes:** If a remote MCP server receives `tools/call` and times out after mutating external state, Arturo preserves the `transport_failed` idempotency reservation so automatic retries never double-fire; operators must verify remote state before creating a new approved Task.
2. **Untrusted local `stdio` child MCP servers remain blocked:** Spawning third-party local executables from Arturo's client remains intentionally out of scope until OS/container Worker sandboxing exists.

---

## Test Cases

### Happy Path (Positive Testing)
1. **Single-tool explicit write pinning:** Owner runs `/mcp pin "ticketing" --tool "create_ticket" --allow-write` → locked with `accessMode: "write"`, `/mcp inspect` displays `[WRITE — requires /approve]`, `/governance` displays `1 read-only · 1 write tool (human /approve required)`.
2. **Governance auto-gate for `mcp.write` Procedures:** `evaluateJobGovernance` on a Job referencing a deterministic Procedure containing an `mcp.write` step deterministically returns `effect: "require-approval"` (`matchedRuleId: "mcp-write-approval"`).
3. **H1 + H2 co-signed `mcp.write` Procedure execution:** Owner enrols & unlocks personal Ed25519 key, approves the Job (`approveJobInChain`), and `executeDeterministicProcedure({ approvedJobId })` runs `tools/call` once with `X-Idempotency-Key`, records `mcp_write_executions` + `mcp.write_executed`, and returns `verified: false` evidence with `approvedBy`, `personalKeyId`, `jobContentHash`, and `idempotencyKey`.

### Negative Testing
1. **Bulk `--allow-write` refused without `--tool`:** `/mcp pin "ticketing" --allow-write` fails closed with `[BLOCKED] Write tools must be locked one at a time`.
2. **Destructive write tool refused without `--allow-destructive`:** Locking `delete_ticket` (`destructiveHint: true`) with only `--allow-write` fails closed with `[BLOCKED]`.
3. **Read-only `mcp.call` refuses write-pinned tools:** Calling `callPinnedMcpTool` on `create_ticket` fails closed with `[BLOCKED] ... WRITE tool`.
4. **Unapproved Job fails closed:** Calling `executeDeterministicProcedure` before `/approve` blocks with `verified human go-ahead` and sends zero network calls.
5. **Post-approval Job tampering fails closed (H1):** Modifying `job.task` after `/approve` invalidates `jobContentHash` → `callPinnedMcpWriteTool` fails closed (`status: rejected`) and sends nothing.
6. **Missing personal Ed25519 co-signature fails closed when `requirePersonalKey: true`:** Approval without an enrolled personal key is refused before network I/O.
7. **Live rug-pull / safety downgrade fails closed BEFORE reservation:** Remote server mutating `create_ticket` to `destructiveHint: true` triggers `[ALERT]`, sends zero `tools/call`, and writes zero `mcp_write_executions` rows.

### Extreme Edge Cases
1. **Duplicate replay with SAME or DIFFERENT custom `idempotencyKey`:** Both exact replay and replay supplying a brand-new custom `idempotencyKey` for the same `(job_id, step_index, server_name, tool_name)` fail closed via SQLite unique index (`[BLOCKED] ... already ran`) and send zero outbound calls.
2. **Procedure-bound Job called without `procedureRef`:** Fails closed (`Procedure binding mismatch`).
3. **Unscoped Job (`enterpriseId` omitted):** Fails closed (`not bound to business`).
4. **Bulk read-only refresh clearing prior write tools:** Displays explicit notice that previously locked write tool(s) were cleared and must be re-locked individually.
5. **`/reset` cleanliness:** `resetRegistry.test.ts` confirms `mcp_write_executions` is registered and cleared cleanly on `/reset`.

---

## Bug Reports

*(Zero open defects found in `v0.9.0` after Stage 4 security remediations.)*

---

## Recommendations

1. **Ship `v0.9.0` now:** All Stage 1–4 security invariants, UX specs, and regression checks are green with 83.3% V8 line coverage (100% on `mcpWriteExecutionRepository.ts`) and zero new external dependencies.
2. **Next roadmap milestone (`v0.10.0` / `v1.0.0`):**
   - Evaluate OS/container sandboxing before permitting local third-party `stdio` child MCP servers or host filesystem/shell Worker capabilities.
   - Continue splitting remaining command clusters out of `cli/src/ui/uiCommandHandlers.ts` and isolating per-file SQLite fixtures for parallel CI test runs.

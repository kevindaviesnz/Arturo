# Quality Assurance Report — v0.7.0 (Cost Controls, UI Modularization & Roadmap Sync)

## Analysis

### Scope Evaluated
- **Stage 1 BRD:** `docs/pipeline/01-BRD.md` (US-1 through US-6)
- **Stage 2 UX Spec:** `docs/pipeline/02-UX-SPEC.md` (plain-English `/budget`, quiet-when-local `/overview`, `/governance`, `/task inspect`, `NO_COLOR=1` accessibility, `<$0.01` formatting)
- **Stage 3 Implementation + Stage 4 Security Remediations:**
  - Persistent SQLite cost ledger (`llm_usage_ledger`, `modelPricing.ts`, `costLedgerRepository.ts`, `costLedger.ts`, provider `usage` extraction)
  - HMAC-signed per-business cloud spend budgets & deterministic gates (`business_budgets`, `budgetPolicyRepository.ts`, `budgetPolicy.ts`, `llmClient.ts`, `jobGovernanceEngine.ts`, `taskExecutor.ts`, `resetRegistry.ts`)
  - Plain-English `/budget` command & UI posture (`uiBudgetCommand.ts`, `uiGovernanceSummary.ts`, `uiJobDetailEntries.ts`, `uiUserSession.ts`, `uiCommandHelp.ts`, `uiCommandLongHelp.ts`, `command-reference.md`)
  - UI modularization (`uiFlagHelpers.ts`, `uiFunctionFormatters.ts`, `uiWorkflowFormatters.ts`, re-exported from `uiCommandHandlers.ts`: 12,789 → 12,091 lines, -698 lines)
  - Roadmap, README, version bump (`0.7.0`), and end-to-end smoke test (`scenarioSmoke.test.ts`)

### Verification Summary (Observed Results)
- `tsc --noEmit`: **Passed (0 errors)**
- `tsc -p tsconfig.build.json`: **Passed (0 errors, 0 test files in `dist/`)**
- `npm pack --dry-run`: **Passed (`arturo-cli-0.7.0.tgz`, 636 files, 1.3 MB)**
- Targeted Vitest regression suite (`vitest run --fileParallelism=false --pool=forks`): **22/22 files, 120/120 tests passed (9.44 s)**
- Email intake/outbound bridges (`node --test`): **7/7 tests passed (135 ms)**
- V8 coverage across all 7 new `v0.7.0` logic/UI modules: **90.43% lines, 97.26% functions, 87.81% statements** (`costLedger.ts` 100%, `uiFlagHelpers.ts` 100%, `uiWorkflowFormatters.ts` 100%, `modelPricing.ts` 95.83%, `budgetPolicy.ts` 84.69%, `uiBudgetCommand.ts` 84.09%, `uiFunctionFormatters.ts` 71.42%)

### Remaining Risks & Non-Blocking Gaps
1. **No interactive guided `/budget` menu flow yet:** `/budget set` uses explicit flags (`--daily`, `--monthly`, `--approval-over`), whereas `/governance` and `/my-key` offer interactive numbered menus. Non-technical operators must type flag syntax (guided by the command's plain-English examples).
2. **Pre-call cloud cost estimate uses a bounded output heuristic:** Before a cloud API responds, `estimatePreCallCostUsd` estimates output tokens as `max(512, min(4096, inputTokens))`. A single very long cloud response (>4,096 output tokens) can push actual recorded spend slightly above the configured cap on that final call, after which subsequent calls are immediately blocked.
3. **Continued `uiCommandHandlers.ts` size:** Extracting 3 helper modules removed 698 lines (down to 12,091 lines), meeting the `v0.7.0` US-5 target cleanly, but additional handler clusters remain for future releases (`v0.8.0+`).

---

## Test Cases

### Happy Path (Positive Testing)
1. **Local Ollama usage recorded at `$0.00` without budget friction:** Execute a local Ollama call → row persisted in `llm_usage_ledger` with `estimated_cost_usd = 0`, `pricing_source = "local-free"`, excluded from cloud daily/monthly totals, and `/task inspect` renders `$0.00 (local model on this computer · N tokens)`.
2. **Owner configures HMAC-signed budget via `/budget set`:** Run `/budget set --daily 5 --monthly 25 --approval-over 1` (and `--daily=3 --monthly=15 --approval-over=0.50`) → signed row stored in `business_budgets`, verified with `timingSafeEqual`, rendered in `/budget` and `/governance` with explicit `estimated USD` wording.
3. **Cloud call recorded with provider usage tokens:** Execute cloud call returning provider `usage` → exact input/output token counts persisted in `llm_usage_ledger`, summed by local calendar day & month per Enterprise and per `jobId`.
4. **Per-Task spend approval threshold triggers deterministic go-ahead:** Submit a cloud Task whose estimated cost (including attached input Artefacts) meets or exceeds `taskApprovalThresholdUsd` → `jobGovernanceEngine` deterministically returns `effect: "require-approval"` (`matchedRuleId: "budget-spend-threshold"`).
5. **Quiet-when-local `/overview` posture:** Local-only business with zero cloud spend renders zero budget clutter in `/overview` and `Cloud budget: Local only (no cloud spend)` in `/governance`.
6. **Paid escalation honours budget & logs spend:** `generateWithPaidEscalation` checks `refuseCloudCallForBudget` before reserving allowance and logs completed Gemini usage to `llm_usage_ledger`.
7. **Re-exported UI helpers preserve backwards compatibility:** Importing all 22 extracted helpers from `uiCommandHandlers.ts` or from `uiFlagHelpers.ts` / `uiFunctionFormatters.ts` / `uiWorkflowFormatters.ts` yields identical behavior.

### Negative Testing
1. **Cloud call exceeding daily or monthly cap fails closed pre-call:** When `todayUsd + estimated > dailyLimitUsd` or `monthUsd + estimated > monthlyLimitUsd`, both `generateWithConfiguredLlm` and `generateWithPaidEscalation` throw a `[BLOCKED]` error before network I/O and before consuming session call allowance.
2. **SQLite budget tampering fails closed across all surfaces:** Modifying `business_budgets.record_json` directly in SQLite causes `getBusinessBudgetStanding` to return `state: "tampered"`, blocks all paid cloud calls (even when `enterpriseId` is omitted), holds cloud Tasks in `jobGovernanceEngine`, and surfaces `[ALERT]` in `/budget`, `/governance`, and `/overview`.
3. **Non-owner blocked from modifying or clearing budget when sign-in is on:** Signed-in non-owner worker can read `/budget` (read-only) but receives `[BLOCKED]` on `/budget set` and `/budget clear`.
4. **Invalid flag values and typos refused cleanly:** Negative numbers, non-numeric values, `dailyLimitUsd > monthlyLimitUsd`, sub-cent positive values (`0.004`), unknown flags (`--day 5`), and omitted `set` (`/budget --daily 5`) are refused with plain-English guidance rather than silently ignored or coerced.
5. **Empty actor/enterprise refused on mutation:** `setBusinessBudget` and `removeBusinessBudget` refuse blank `enterpriseId` or actor names.

### Extreme Edge Cases
1. **Tiny non-zero cloud cost (`0 < usd < 0.005`):** `formatEstimatedUsd` renders `<$0.01` rather than `$0.00` so paid cloud usage is never mistaken for free local usage.
2. **Explicit `$0.00` cloud spend cap:** Setting `--daily 0` or `--monthly 0` blocks every paid cloud call pre-call, permits local Ollama freely, and surfaces `[BLOCKED]` in `/overview` whenever a cloud model is active (while staying quiet if the operator is on local Ollama).
3. **Unattributed cloud call (`enterpriseId` omitted):** `refuseCloudCallForBudget` fails closed on any tampered persisted budget row and enforces the sole Enterprise's budget (or any verified exhausted budget) rather than bypassing spend controls.
4. **Approval-only budget (no daily/monthly cap):** Configuring only `--approval-over 1` displays `ask first over $1.00/task` in `/governance` instead of `(no limit set)`.
5. **`/reset` cleanliness:** `resetRegistry.test.ts` confirms both `llm_usage_ledger` and `business_budgets` are registered and cleared cleanly on `/reset`.
6. **Provider omits token counts:** `recordLlmCallCost` falls back cleanly to character-based token estimation (`+estimated-chars`) without throwing or returning `NaN`.

---

## Bug Reports

### Bug Report 1 (Non-Blocking UX Enhancement)
- **Issue Title:** `/budget` does not yet offer an interactive numbered menu for setting limits
- **Steps to Reproduce:**
  1. Launch `npm run ui` in an interactive TTY with a configured business.
  2. Run `/budget`.
  3. Attempt to update spend limits without typing CLI flags (`--daily`, `--monthly`, `--approval-over`).
- **Expected Behavior:** Non-technical users can optionally walk through a numbered interactive menu (similar to `/governance` or `/my-key`) to set or clear limits without remembering flag names.
- **Actual Behavior:** `/budget` displays current status and prints copy-pasteable flag examples (`/budget set --daily 5 --monthly 25 --approval-over 1`), requiring manual flag entry.
- **Severity/Priority:** Low / Post-v0.7.0 enhancement

### Bug Report 2 (Non-Blocking Architectural Limitation)
- **Issue Title:** Single cloud response exceeding 4,096 output tokens can overshoot a remaining cap on that final call
- **Steps to Reproduce:**
  1. Set `/budget set --daily 0.05` on a business using a high-cost cloud model (e.g., `claude-opus-4-8`).
  2. Send a short prompt whose pre-call estimate (`expectedOutputTokens = 512`) fits under `$0.05`, but where the cloud model returns 8,000+ output tokens.
- **Expected Behavior:** Total daily spend never exceeds `$0.05` even by a fraction on a single response.
- **Actual Behavior:** Because exact output token count is unknown until the provider finishes responding, that single call can land above `$0.05`; all subsequent cloud calls are immediately blocked pre-call.
- **Severity/Priority:** Low / Known cloud-billing limitation (pass `max_tokens` derived from remaining budget in a future release if strict hard capping per response is desired)

---

## Recommendations

1. **Ship `v0.7.0` now:** All Stage 1 BRD acceptance criteria, Stage 2 UX copy/accessibility specs, and all 7 Stage 4 security/maintainability findings are resolved and verified across 22 test files (120/120 tests) + 7/7 bridge tests + clean `tsc` build and `npm pack`.
2. **Follow-up in `v0.7.1` / `v0.8.0`:**
   - Add an optional interactive numbered prompt flow to `/budget` (mirroring `/my-key`) for non-technical operators.
   - Continue extracting cohesive handler groups from `cli/src/ui/uiCommandHandlers.ts` (e.g., task/approval command handlers and enterprise/staffing handlers) alongside the planned `v0.8.0` Governed MCP work.
   - Consider threading a dynamic `max_tokens` ceiling derived from remaining daily/monthly budget into provider clients when a strict budget cap is active.

# Code Review & Security Audit — v0.7.0 (Cost Controls, UI Modularization & Roadmap Sync)

```markdown
- **Line/Function:** `cli/src/llm/llmClient.ts` (`generateWithPaidEscalation`, lines 213–240)
- **Severity:** High
- **Category:** Security Vulnerabilities
- **Explanation:** `generateWithPaidEscalation` invokes `generateWithGemini` directly without calling `refuseCloudCallForBudget` (or `areExternalModelsAllowed`) and without recording completed usage via `recordLlmCallCost`. A paid escalation call therefore bypasses the business's HMAC-signed daily/monthly spend caps, bypasses tampered-budget fail-closed blocking, and omits its spend from `llm_usage_ledger`.

- **Line/Function:** `cli/src/llm/budgetPolicy.ts` (`refuseCloudCallForBudget`, lines 244–247) & `cli/src/llm/llmClient.ts` (`assertExternalAllowed`, lines 84–99)
- **Severity:** High
- **Category:** Security Vulnerabilities
- **Explanation:** When `generateWithConfiguredLlm` is called without `input.enterpriseId` (for example from helper flows outside `taskExecutor.ts`), `refuseCloudCallForBudget` returns `undefined` and permits the paid cloud request unconditionally — even when a single business exists with an exhausted daily/monthly budget cap or a tampered `business_budgets` row. Failing open on missing `enterpriseId` creates a spend-cap and tamper-check bypass path for cloud calls that omit explicit enterprise attribution.

- **Line/Function:** `cli/src/ui/uiBudgetCommand.ts` (`readFlag`, lines 30–34; `handleBudgetCommand`, lines 167–195)
- **Severity:** Medium
- **Category:** Security Vulnerabilities
- **Explanation:** `readFlag` only parses `--flag value` (not `--flag=value`), and `handleBudgetCommand` does not validate unknown flags via `findUnknownUiFlags`. Consequently: (1) `/budget --daily 5` (missing `set`) matches `sub.startsWith("--")` on line 168 and silently displays current status instead of warning or saving, misleading the operator into thinking a cap was set; and (2) typos such as `/budget set --day 5` or trailing unknown flags are silently ignored rather than refused.

- **Line/Function:** `cli/src/llm/budgetPolicy.ts` (`setBusinessBudget`, lines 172–199; `removeBusinessBudget`, lines 214–224)
- **Severity:** Medium
- **Category:** Coding Conventions
- **Explanation:** Three validation gaps exist in budget mutations: (1) `setBusinessBudget` accepts inconsistent limits where `dailyLimitUsd > monthlyLimitUsd` (e.g. `--daily 50 --monthly 10`); (2) rounding sub-cent positive values with `Math.round(val * 100) / 100` silently coerces values such as `0.004` to `0`, turning a half-cent `--approval-over` threshold into `$0.00` (which holds every cloud Task for approval); and (3) `removeBusinessBudget` does not reject an empty `enterpriseId` or empty `clearedBy`, unlike `setBusinessBudget` on lines 166–168.

- **Line/Function:** `cli/src/runtime/jobGovernanceEngine.ts` (`evaluateJobGovernanceWithDomain`, lines 156–173)
- **Severity:** Medium
- **Category:** Maintainability
- **Explanation:** `evaluateJobGovernanceWithDomain` passes `model: resolveConfiguredModel("")` and `prompt: job.task` into `evaluateTaskSpendThreshold`. When `ARTURO_LLM_PROVIDER=gemini` is configured without a `/model` selection, `resolveConfiguredModel("")` returns `""`, causing `resolveModelPricing` to miss the Gemini catalog rate and fall back to the conservative fallback rate instead of using `process.env.ARTURO_LLM_MODEL`. In addition, estimating solely from `job.task` omits attached input Artefacts, which can materially underestimate prompt size at governance time (though pre-call `refuseCloudCallForBudget` checks the full assembled prompt before network I/O).

- **Line/Function:** `cli/src/ui/uiGovernanceSummary.ts` (`formatLiveGovernancePostureLines`, lines 285–298; `formatCompactSafetyOverviewLines`, lines 404–427)
- **Severity:** Medium
- **Category:** Maintainability
- **Explanation:** Two edge cases cause inaccurate operator posture output: (1) in `formatCompactSafetyOverviewLines`, the guards `dailyLimitUsd > 0` (line 404) and `monthlyLimitUsd > 0` (line 416) skip emitting `[BLOCKED]` when the owner intentionally sets a `$0.00` cloud spend cap; and (2) in `formatLiveGovernancePostureLines`, a business with only `taskApprovalThresholdUsd` set (`--approval-over`) and no daily/monthly cap falls through to `(no limit set — estimated USD)`, hiding the active per-Task cost gate.

- **Line/Function:** `cli/src/llm/modelPricing.ts` (`estimatePreCallCostUsd`, lines 161–164), `cli/src/storage/costLedgerRepository.ts` (lines 1–15), `cli/src/storage/budgetPolicyRepository.ts` (lines 1–5)
- **Severity:** Low
- **Category:** Documentation & Comments
- **Explanation:** `estimatePreCallCostUsd` has an incomplete JSDoc header that omits parameter/return documentation and omits the `SIDE EFFECT` annotation even though its default `env` argument reads `process.env.ARTURO_MODEL_PRICING_JSON` via `resolveModelPricing`. In addition, `costLedgerRepository.ts` and `budgetPolicyRepository.ts` omit top-level file/module headers describing their persistence purpose, inconsistent with `costLedger.ts` and `budgetPolicy.ts`.
```

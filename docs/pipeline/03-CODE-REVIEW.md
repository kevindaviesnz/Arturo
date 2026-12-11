```markdown
# Code Review Report — Stage 4 (Phase 2: Governed Patch Tuesday & Persisted Deterministic Procedures)

**Reviewed Files:**
- `cli/src/storage/database.ts`
- `cli/src/storage/procedureRepository.ts`
- `cli/src/reset/resetRegistry.ts`
- `cli/src/procedures/procedure.ts`
- `cli/src/procedures/procedureStore.ts`
- `cli/src/procedures/procedureResolution.ts`
- `cli/src/procedures/procedureExecutor.ts`
- `cli/src/ui/uiProcedureEntries.ts`
- `cli/src/ui/uiGovernanceSummary.ts`
- `cli/src/ui/uiCommandHandlers.ts`
- `cli/src/ui/uiCommandHelp.ts`
- `cli/src/ui/uiCommandLongHelp.ts`
- `cli/src/ui/uiPromptState.ts`
- `cli/src/security/patchTuesdayFeeds.ts`
- `cli/src/scenarios/patchTuesdaySandbox.ts`
- `cli/src/scenarios/patchTuesdaySeed.ts`
- `cli/src/scenarios/patchTuesdayScenario.ts`
- `cli/src/scenarios/runPatchTuesdayScenario.ts`
- `cli/src/scenarios/tryPatchTuesday.ts`
- `cli/src/procedures/procedurePersistenceAndExecution.test.ts`
- `cli/src/scenarios/patchTuesdayScenario.test.ts`

---

## Findings

- **Line/Function:** `cli/src/storage/procedureRepository.ts:37-64` (`loadProcedureRecord`, `listProcedureRecords`)
- **Severity:** High
- **Category:** Security Vulnerabilities
- **Explanation:** Both repository readers call `JSON.parse(row.record_json)` without error handling. If an attacker or storage fault corrupts a single `procedures.record_json` row into malformed JSON, `loadProcedureRecord` and `listProcedureRecords` throw an uncaught `SyntaxError`, crashing `resolveProcedureForExecution`, `/procedure`, `/governance`, `/overview`, and terminal startup (`formatStartupGovernanceLine`) instead of failing closed and reporting the corrupted row as `TAMPERED`.

- **Line/Function:** `cli/src/procedures/procedureExecutor.ts:80-110` (`executeDeterministicHttpGet`)
- **Severity:** High
- **Category:** Security Vulnerabilities
- **Explanation:** Two trust-boundary gaps exist in the built-in `http.get` deterministic step handler: (1) when `ctx.step.params?.url` is absent, lines 86-88 fall back to mutable caller input `ctx.inputs.url`, allowing an unsigned Task payload to steer a signed deterministic Procedure to an arbitrary allowlisted URL outside the HMAC contract; and (2) the handler does not enforce `ctx.step.capability === "web"`, so a Procedure declaring a non-network capability alongside `action: "http.get"` could invoke outbound HTTPS without requiring the Worker to hold `web`.

- **Line/Function:** `cli/src/security/patchTuesdayFeeds.ts:710-713` (`createPatchTuesdayProcedureHandlers`)
- **Severity:** Medium
- **Category:** Security Vulnerabilities
- **Explanation:** The `kev-msrc-intake` handler selects live mode via `ctx.step.params?.mode === "live" || config.mode === "live"`. This allows caller configuration (`config.mode = "live"`) to override a signed Procedure whose HMAC-bound `step.params.mode` explicitly specifies `"offline"`, weakening Procedure-by-reference determinism.

- **Line/Function:** `cli/src/security/patchTuesdayFeeds.ts:441-485` (`fetchLiveKevAndMsrcFeeds`)
- **Severity:** Medium
- **Category:** Performance & Efficiency
- **Explanation:** `fetchLiveKevAndMsrcFeeds` routes `CISA_KEV_FEED_URL` through `executeHttpCapabilityRuntime`, which enforces `MAX_HTTP_RESPONSE_BYTES = 1024 * 1024` (1 MiB in `httpCapabilityAdapter.ts:470`). Assuming the live CISA KEV JSON catalog exceeds 1 MiB (worst-case operational assumption without live network access in this static review), live `--live` runs against `www.cisa.gov` would fail with `HttpResponseLimitError` unless the response size limit or feed handling accounts for the live catalog size.

- **Line/Function:** `cli/src/scenarios/patchTuesdaySeed.ts:456-480` (`createPatchTuesdayCompletedTask`)
- **Severity:** Medium
- **Category:** Documentation & Comments
- **Explanation:** `createPatchTuesdayCompletedTask` still accepts `workerName?: string` in its input signature and documents "optional Worker attribution" in its JSDoc header (line 452), but the implementation ignores `input.workerName` completely (dead parameter and inaccurate doc header contradicting actual behavior).

- **Line/Function:** `cli/src/ui/uiProcedureEntries.ts:115-117` (`readProcedureInspectionEntry`)
- **Severity:** Low
- **Category:** Performance & Efficiency
- **Explanation:** Inspecting a single exact-version Procedure calls `listProcedureStatuses()`, which loads, parses, and HMAC-verifies every row in `procedures` before calling `.find(...)`, instead of querying and verifying only the requested `normalizedRef`.

- **Line/Function:** `cli/src/ui/uiProcedureEntries.ts:79` (`readProcedureInspectionEntry`) and `cli/src/procedures/procedureExecutor.ts:75-82` (`executeDeterministicHttpGet`)
- **Severity:** Low
- **Category:** Documentation & Comments
- **Explanation:** `uiProcedureEntries.ts:79` contains a malformed reference placeholder typo (`proc-<id@version>` instead of `proc-<id>@<version>`), and `executeDeterministicHttpGet` in `procedureExecutor.ts:75-82` omits parameter, return, and side-effect annotations inconsistent with the surrounding JSDoc style in the same file.
```

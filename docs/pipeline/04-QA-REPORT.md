# Stage 5 QA Report — Phase 3: Production Patch Control Plane

## Analysis

Phase 3 (`patch-tuesday-phase3`) extends Arturo's governed Patch Tuesday foundation with four production control-plane capabilities: live monthly MSRC CVRF KB correlation (`proc-live-kev-fetch@2`), parameterized Microsoft Intune (Graph API) and Ansible AWX per-ring adapters (`patchEngineAdapters.ts`), direct machine-telemetry circuit breakers with automatic Ring 0 rollback (`evaluateFunctionOversightAfterTelemetry` + `proc-ring0-rollback@1`), and live `/task create --procedure` deterministic execution inside `taskExecutor.ts` with zero LLM calls.

### Verification Executed
- **TypeScript static verification:** `tsc -p cli/tsconfig.json --noEmit` — **0 errors**.
- **Automated Vitest suite (post-Stage-4 hardening):** `9/9` test files, `113/113` tests passed in `8.60s`:
  - `src/security/patchEngineAdapters.test.ts` (3 tests, including all 8 Stage 4 security regression assertions)
  - `src/scenarios/patchTuesdayScenario.test.ts` (3 tests)
  - `src/procedures/procedurePersistenceAndExecution.test.ts` (3 tests, including cold-boot subprocess persistence)
  - `src/runtime/taskExecutor.test.ts` (32 tests)
  - `src/runtime/oversightGovernance.test.ts` (5 tests)
  - `src/bot/botAutoSource.test.ts` (30 tests, verifying `< 6000` prompt ceiling)
  - `src/task/startPaths.test.ts` (7 tests, verifying zero `enqueueJob` bypasses)
  - `src/ui/uiScenarioDocsConformance.test.ts` (13 tests)
  - `src/ui/uiHelpEntries.test.ts` (17 tests)
- **Live Scenario 054 offline proof (`ts-node src/scenarios/runPatchTuesdayScenario.ts`):** Exited `0`; verified `proc-kev-msrc-intake@2` via `taskExecutor.ts` (0 LLM calls), Ansible AWX `ring-0-canary` dispatch, Intune `ring-2-prod` refusal prior to CISO sign-off and unlock after `Kahu Wiremu` sign-off, direct telemetry circuit breaker + automatic Ring 0 rollback with `0` Prod hosts touched, role-scoped `Liam Brooks` refusals, allowlist fail-closed block, and SQLite Procedure HMAC tamper detection.
- **Cold-boot persistence & UI probe (`NO_COLOR=1 ARTURO_DATA_DIRECTORY=.data/patch-tuesday`):** Fresh subprocess verified `8/8` SQLite-persisted HMAC Procedures (`VERIFIED`), `/procedure`, `/procedure inspect proc-live-kev-fetch@2`, `/governance`, `/overview`, `/human-tasks`, `0` ANSI escape characters under `NO_COLOR=1`, and live refusal of `Liam Brooks` on `--reset-circuit-breaker`.
- **Fail-closed live mode probe (`ARTURO_HTTP_ALLOWED_HOSTS= ts-node src/scenarios/runPatchTuesdayScenario.ts --live`):** Exited `1` immediately before any outbound network request with explicit host-allowlist remediation instructions.

### Risk & Gap Summary
- **Critical / High defects:** **0 open** (all 3 High security findings and 5 Medium findings from Stage 4 were remediated and locked with regression tests prior to QA sign-off).
- **Low UX/clarity defects:** **2 identified and resolved post-QA** (`evaluateFunctionOversightAfterTelemetry` now labels trips as `deterministic telemetry failures`, and `readProcedureInspectionEntry` now renders sanitized signed `step.params` in `/procedure inspect`).

---

## Test Cases

### Happy Path
1. **HP-1 — Live MSRC CVRF KB Correlation (`proc-live-kev-fetch@2`):** Given allowlisted `www.cisa.gov,api.msrc.microsoft.com`, select latest valid `YYYY-Mon` release ID from `/cvrf/v3.0/updates`, fetch `/cvrf/v3.0/cvrf/{releaseId}` with `Accept: application/json`, map `ProductTree` IDs and `Remediations` KBs, cross-reference with CISA KEV, filter non-KEV noise, and persist verified `artefact-<n>@1` evidence. *(Verified via unit/mocked HTTP test.)*
2. **HP-2 — Live `/task create --procedure` Deterministic Execution:** Create a queued Task referencing `proc-kev-msrc-intake@2` and run `executeWorkerJob`. Task completes with `0` LLM calls and output banner `VERIFIED EVIDENCE — Deterministic Procedure proc-kev-msrc-intake@2 (0 LLM calls)`. *(Verified via Scenario 054 + Vitest.)*
3. **HP-3 — Per-Ring Ansible AWX Canary & Intune Prod Dispatch:** Dispatch `ring-0-canary` via AWX using `awx-ring0-token`; record `Kahu Wiremu` `/task signoff` bound to `CVE-2026-21401 (KB5071101)` in the same Enterprise; dispatch `ring-2-prod` via Intune using `intune-ring2-prod-token` injected only into `Authorization: Bearer` with zero secret leakage in receipts. *(Verified via Scenario 054 + Vitest.)*
4. **HP-4 — Direct Telemetry Circuit Breaker + Automatic Ring 0 Rollback:** On Ring 0 canary probe failure (`HTTP 503`, `custom-erp-billing-connector` unhealthy), execute `proc-ring0-rollback@1` on `ring-0-canary`, trip `Ring Rollout & Watchdogs` directly via `evaluateFunctionOversightAfterTelemetry`, auto-pause the Function, touch `0` Prod hosts, and open an escalated Human Task assigned to `Meera Patel` containing the `[ROLLBACK]` receipt. *(Verified via Scenario 054 + cold-boot probe.)*
5. **HP-5 — Cold-Boot Persistence & Plain-Text Accessibility:** Open `cli/.data/patch-tuesday` in a fresh process with `NO_COLOR=1`; verify `8/8` Procedures report `VERIFIED`, `/overview` surfaces `1 circuit breaker TRIPPED`, `/governance` shows `Procedures: 8 verified (8 deterministic · 0 generative)`, and output contains `0` ANSI escape sequences. *(Verified via cold-boot probe.)*

### Negative Testing
6. **NEG-1 — Shared Canary/Prod Secret Alias:** Calling `dispatchPatchRing` with `ring0SecretName === ring2SecretName` fails closed before any HTTP request. *(Verified.)*
7. **NEG-2 — Unapproved `ring-2-prod` Deploy & Rollback:** Calling `dispatchPatchRing` on `ring-2-prod` without a verified human sign-off (or with AI `VERDICT: PASS` only) fails closed for both `deploy` and `rollback`. *(Verified.)*
8. **NEG-3 — Cross-CVE / Cross-KB / Cross-Enterprise Sign-Off Reuse:** Passing a valid human-signed Task ID for `CVE-2026-21401 (KB5071101)` to authorize `CVE-2026-99999 (KB5079999)` or a different Enterprise fails closed. *(Verified.)*
9. **NEG-4 — Non-`execution` Capability on Patch Engine Handler:** Invoking `patch-ring-dispatch` with signed `step.capability: "monitoring"` fails closed (`requires signed capability "execution"`). *(Verified.)*
10. **NEG-5 — Path-Traversal MSRC Release ID:** Supplying `releaseId: "../../secret"` or encountering `../etc/passwd` in `/updates` is rejected by `MSRC_RELEASE_ID_PATTERN` before any HTTP fetch. *(Verified.)*
11. **NEG-6 — Unlisted Outbound Host Fail-Closed:** Running `runPatchTuesdayScenario.ts --live` with empty `ARTURO_HTTP_ALLOWED_HOSTS` exits `1` with zero outbound network requests. *(Verified.)*
12. **NEG-7 — Role-Scoped Human Refusals:** `Liam Brooks` (`task` mode) is refused on `/task signoff`, `publishProcedure`, and `--reset-circuit-breaker`. *(Verified.)*
13. **NEG-8 — SQLite Procedure HMAC Tampering:** Modifying a persisted Procedure's JSON payload directly in SQLite causes `verifyProcedure` and `executeDeterministicProcedure` to fail closed with `0` steps executed. *(Verified.)*

### Edge Cases
14. **EDGE-1 — Deeply Nested Untrusted CVRF `ProductTree`:** A synthetic CVRF JSON payload nested 60 levels deep terminates safely at the 32-level / 50,000-node budget without throwing `RangeError`. *(Verified.)*
15. **EDGE-2 — Missing `ring1SecretName` for `ring-1-pilot`:** Dispatching to `ring-1-pilot` without an explicit distinct `ring1SecretName` fails closed rather than silently reusing `ring0SecretName`. *(Verified.)*
16. **EDGE-3 — Duplicate Failing Telemetry Probes on Already-Tripped Breaker:** Sending a second failing telemetry probe while the breaker is already tripped does not emit a duplicate `runtime.oversight.telemetry_breaker_tripped` event. *(Verified.)*
17. **EDGE-4 — Queued Deterministic Procedure Task After Breaker Trip:** Executing a previously queued deterministic Procedure Task via `executeWorkerJob` against a Business Function with a tripped circuit breaker fails closed before running any Procedure step. *(Verified.)*
18. **EDGE-5 — Dry-Run Safe Default:** Omitting `dryRun` in `dispatchPatchRing` defaults to `dryRun: true`, producing `[DRY-RUN]` receipts with zero outbound HTTP calls. *(Verified.)*

---

## Bug Reports

### Bug 1
- **Issue Title:** Telemetry-tripped circuit breaker reason string mislabels cause as `AI-gate rejections`
- **Steps to Reproduce:**
  1. Seed Scenario 054 via `NO_COLOR=1 ./node_modules/.bin/ts-node src/scenarios/runPatchTuesdayScenario.ts`.
  2. Open the persisted sandbox with `NO_COLOR=1 ARTURO_DATA_DIRECTORY=.data/patch-tuesday npm run ui`.
  3. Run `/governance` and `/human-tasks`.
- **Expected Behavior:** Because `Ring Rollout & Watchdogs` was tripped directly by `evaluateFunctionOversightAfterTelemetry` (zero AI verdicts), the trip reason and Human Task opening sentence should state a telemetry/oversight rejection rather than `AI-gate rejections`.
- **Actual Behavior:** Both `/governance` and `/human-tasks` display `1 consecutive AI-gate rejections (threshold: 1).`, immediately followed in `/human-tasks` by `checked by Deterministic Telemetry Probe`, which is slightly contradictory for operators auditing zero-LLM telemetry trips.
- **Severity/Priority:** Low

### Bug 2
- **Issue Title:** `/procedure inspect` omits signed deterministic step `params` (`engine`, `ring`, `dryRun`, `includeCvrf`)
- **Steps to Reproduce:**
  1. Seed Scenario 054 and launch `ARTURO_DATA_DIRECTORY=.data/patch-tuesday npm run ui`.
  2. Run `/procedure inspect proc-intune-ring-deploy@1` or `/procedure inspect proc-live-kev-fetch@2`.
- **Expected Behavior:** Operators reviewing an immutable signed deterministic Procedure before running it should be able to verify its signed security-relevant `params` (such as `engine: intune`, `ring: ring-2-prod`, `dryRun: false`, or `includeCvrf: true`) directly in `/procedure inspect`.
- **Actual Behavior:** `readProcedureInspectionEntry` prints each step's `action`, `[capability]`, and `instruction`, but omits `step.params`, requiring inspection of SQLite or source code to confirm whether a Procedure is configured for `dryRun: false` or `ring-2-prod`.
- **Severity/Priority:** Low

---

## Recommendations

1. **Ready for Release / PR #13:** Zero Critical, High, or Medium defects remain. Phase 3 is ready to commit on `patch-tuesday-phase3` and open as PR #13.
2. **Optional Follow-Up UX Polish (Low):**
   - Add an optional `sourceLabel` (e.g. `"telemetry probe failures"` vs. `"AI-gate rejections"`) parameter to `evaluateFunctionOversightAfterVerdict` so `evaluateFunctionOversightAfterTelemetry` produces 100% accurate trip prose in `/governance` and `/human-tasks`.
   - Render sanitized, non-secret `step.params` key-value pairs in `readProcedureInspectionEntry` so `/procedure inspect` makes `ring`, `engine`, `dryRun`, and `includeCvrf` immediately auditable in the terminal.
3. **Optional Live Network Smoke Test (Operator Terminal):** Because the automated sandbox blocks external DNS/HTTPS, run the one-line live CVRF smoke test from your local terminal to verify real-world MSRC monthly CVRF KB extraction against today's live Microsoft release:
   `ARTURO_HTTP_ALLOWED_HOSTS=www.cisa.gov,api.msrc.microsoft.com npm run scenario:patch-tuesday -- --live`

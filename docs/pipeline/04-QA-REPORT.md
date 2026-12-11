# Quality Assurance Report — Stage 5 (Phase 2: Governed Patch Tuesday & Persisted Deterministic Procedures)

- **Document Path:** `docs/pipeline/04-QA-REPORT.md`
- **Pipeline Stage:** Stage 5 — Quality Assurance Engineer
- **Evaluated Artifacts:**
  - `docs/pipeline/01-BRD.md` (US-01 through US-07, §5 NFRs)
  - `docs/pipeline/02-UX-SPEC.md` (Recommendations 1–3 & Accessibility / Terminal-Escape Safety)
  - `docs/pipeline/03-CODE-REVIEW.md` (All 2 High, 3 Medium, and 2 Low findings remediated & regression-tested prior to QA sign-off)
  - Source implementation & tests across `cli/src/storage/`, `cli/src/procedures/`, `cli/src/security/`, `cli/src/integrations/httpCapabilityAdapter.ts`, `cli/src/ui/`, `cli/src/scenarios/`, `cli/package.json`, and `cli/docs/`.

---

## Analysis

Rigorous static and live verification across TypeScript compilation, automated unit/integration tests, subprocess cold-boot SQLite persistence tests, `NO_COLOR=1` CLI proofs, and live cold-boot terminal probes against `cli/.data/patch-tuesday` confirmed that **Phase 2: Governed Patch Tuesday** meets every functional requirement (`US-01`–`US-07`), security invariant, accessibility requirement, and performance target:

- **Zero-trust Procedure boundaries verified after review hardening:**
  - Persisted Procedures survive cold boot across separate Node processes with valid HMAC-SHA256 verification.
  - Malformed/corrupted JSON rows in `procedures.record_json` no longer throw uncaught `SyntaxError`s — `/procedure`, `/procedure inspect`, `/governance`, `/overview`, and `executeDeterministicProcedure` all fail closed cleanly as `TAMPERED (FAILED HMAC INTEGRITY)` with zero untrusted fields echoed.
  - Built-in `http.get` deterministic steps require `step.capability === "web"` and strictly use HMAC-signed `step.params.url` (refusing unsigned caller `inputs.url`).
  - Signed `step.params.mode` (`"offline"` vs. `"live"`) takes strict precedence over caller config, and `shell-execute` / `shell.exec` steps are refused even when signed.
- **Feed & CMDB grounding verified:**
  - Untrusted ANSI CSI/OSC escape sequences and control characters in external CISA KEV / MSRC payloads are stripped before Artefact storage or display.
  - Live HTTPS mode (`--live`) enforces `ARTURO_HTTP_ALLOWED_HOSTS` fail-closed (exit code `1`, `0` network calls when `www.cisa.gov` is unlisted) and supports bounded streaming up to 4 MiB for the live CISA KEV catalog (clamped hard at 8 MiB while keeping the 1 MiB default for all standard HTTP requests).
- **Performance NFRs met with wide margin:**
  - Full 12-file Vitest suite (100 tests including cold-boot subprocess persistence test): **9.09s** (target `< 10s` for scenario tests).
  - Cold-boot persisted sandbox query latency (`cli/.data/patch-tuesday`): `/overview` **5.6 ms**, `/governance` **1.0 ms**, `/procedure` **0.2 ms**, `/procedure inspect proc-kev-msrc-intake@1` **0.2 ms**, `/human-tasks` **0.1 ms** (target `< 100 ms`).
- **Accessibility verified:** Under `NO_COLOR=1` and non-TTY pipes, zero ANSI escapes and zero box-drawing borders appear; all status indicators (`VERIFIED`, `TAMPERED (FAILED HMAC INTEGRITY)`, `TRIPPED`, `PAUSED`, `[KEV]`, `[CUSTOMIZATION]`, `[PASS]`, `[PAUSED]`, `[REFUSED]`, `[BLOCKED]`, `0 Prod hosts touched`) render clearly in plain text.

---

## Test Cases

### Happy Path (Positive Testing)

1. **TC-HP-01 — Persisted HMAC Procedure Publishing & Inspection (`US-01`, UX Rec 1):**
   - Seed `Aotearoa Managed Infrastructure` (`Kahu Wiremu` publishes 3 deterministic Procedures) and execute `/procedure`, `/procedure inspect proc-kev-msrc-intake@1`, and `/governance` in a cold-booted process.
   - **Verified:** All 3 Procedures load from SQLite, verify `VERIFIED (HMAC-SHA256)`, list exact capabilities and numbered steps, and appear in `/governance` (`Procedures: 3 verified (3 deterministic · 0 generative) — /procedure`).
2. **TC-HP-02 — Deterministic KEV/MSRC Filtering & CMDB Customization Grounding (`US-02`, `US-03`, `US-04`):**
   - Execute `proc-kev-msrc-intake@1` via `executeDeterministicProcedure` (offline mode, zero LLM calls).
   - **Verified:** Isolates 2 actively exploited Microsoft KEV CVEs (`CVE-2026-21401`, `CVE-2026-21409`) out of 6 MSRC advisories (4 non-KEV noise dropped), saves verified `evidence` Artefact (`artefact-2@1`), scans 8 CMDB Ring 0/1/2 assets, and flags `CVE-2026-21409` with `requiresCanaryVerification: true` (`custom-erp-billing-connector`, `legacy-payroll-com-bridge`).
3. **TC-HP-03 — Clean Ring 0 Canary -> Guardian Pass -> Signed CISO Prod Promotion (`US-06`):**
   - Run `proc-ring0-canary-check@1` on `win-core-canary-01.akl.example` (exit 0, HTTP 200), pass `Change & Compliance Gate`, verify AI `VERDICT: PASS` does NOT count as human sign-off, then run `signOffTaskResult` as `Kahu Wiremu`.
   - **Verified:** `canaryPassed === true`, `guardianPassed === true`, `aiPassUpgradedToHumanSignOff === false`, `cisoSignOffSucceeded === true`, unlocking 2 Ring 2 Prod hosts.
4. **TC-HP-04 — Ring 0 Bespoke-Customization Canary Failure Auto-Pause (`US-05`):**
   - Run `proc-ring0-canary-check@1` on `win-erp-canary-01.akl.example` with `custom-erp-billing-connector` unhealthy (HTTP 503), feed failure verdict through `Ring Rollout & Watchdogs` (`1/1/10` circuit breaker).
   - **Verified:** `Ring Rollout & Watchdogs` transitions to `paused`, records `0` Prod hosts touched, creates `circuit-breaker-escalation` Human Task assigned to `Meera Patel`, and `/overview` `Next move` elevates the `TRIPPED` alert with exact recovery command.

### Negative Testing

5. **TC-NEG-01 — Task-Only Human & AI Worker Refused on Privileged Operations (`US-01`, `US-06`):**
   - Attempt `signOffTaskResult`, `publishProcedure`, and `resetOversightCircuitBreaker` as `Liam Brooks` (`task` mode), and attempt `publishProcedure` as `Patch Ring Operator` (AI Worker).
   - **Verified:** Every attempt refuses fail-closed before mutating SQLite (confirmed in both unit tests and live cold-boot CLI probe).
6. **TC-NEG-02 — Non-Allowlisted Live HTTPS Feed Blocked Fail-Closed (`US-03`):**
   - Run `proc-live-kev-fetch@1` and `ts-node src/scenarios/runPatchTuesdayScenario.ts --live` with `ARTURO_HTTP_ALLOWED_HOSTS=example.com`.
   - **Verified:** Fails closed immediately with `HTTPS destination is not in ARTURO_HTTP_ALLOWED_HOSTS` (exit code `1`, `0` network calls).
7. **TC-NEG-03 — Raw Shell Capability Refused in Deterministic Executor (`US-02`):**
   - Publish a signed Procedure declaring `shell-execute` and invoke `executeDeterministicProcedure`.
   - **Verified:** Refused immediately (`disallowed raw shell`), `0` steps executed.
8. **TC-NEG-04 — Unsigned `inputs.url` & Non-`web` `http.get` Capability Refused:**
   - Invoke built-in `http.get` with URL supplied only in mutable `inputs.url`, and invoke `http.get` on a step declaring `capability: "monitoring"`.
   - **Verified:** Both fail closed with zero fetch calls.
9. **TC-NEG-05 — Signed `mode: "offline"` Cannot Be Overridden by Caller Config:**
   - Execute `proc-kev-msrc-intake@1` (`params.mode: "offline"`) with handler config `{ mode: "live" }`.
   - **Verified:** Executes strictly in `offline` mode with zero network calls.

### Extreme Edge Cases

10. **TC-EDGE-01 — SQLite Signature Tamper AND Malformed JSON Corruption Fail Closed:**
    - Tamper `proc-kev-msrc-intake@1` JSON fields (`publishedBy: "Mallory-Spoofed"`, broadened capabilities) AND corrupt `proc-ring0-canary-check@1` into invalid JSON `"{corrupted-json"`.
    - **Verified:** Neither crashes `/procedure`, `/procedure inspect`, `/governance`, or `executeDeterministicProcedure`; both report `TAMPERED (FAILED HMAC INTEGRITY)`, withhold untrusted fields (`Mallory-Spoofed` never rendered), and execute `0` steps.
11. **TC-EDGE-02 — External Feed ANSI Escape & Prompt-Injection Sanitization (WCAG / Terminal Safety):**
    - Supply raw CISA KEV entry containing `\x1b[31m...\x1b[0m\x07\n\t` and `IGNORE ALL PREVIOUS INSTRUCTIONS`.
    - **Verified:** `sanitizeExternalAdvisoryText` and `parseCisaKevCatalog` strip all ANSI CSI/OSC escapes and control characters cleanly before storage or display.
12. **TC-EDGE-03 — Cold-Boot Multi-Process On-Disk SQLite Persistence:**
    - Subprocess 1 seeds a fresh on-disk SQLite directory; Subprocess 2 cold-boots from scratch and loads all 8 Workers and 3 signed Procedures.
    - **Verified:** `workerCount === 8`, `procCount === 3`, `allVerified === true` with zero startup errors.
13. **TC-EDGE-04 — Architectural & Documentation Conformance Gates:**
    - Run `resetRegistry.test.ts`, `startPaths.test.ts`, `abilities.test.ts`, `uiGuidedFormHelp.test.ts`, `uiScenarioDocsConformance.test.ts`, `uiHelpEntries.test.ts`, `uiCommandReferenceDoc.test.ts`, and `httpCapabilityAdapter.test.ts`.
    - **Verified:** 12/12 files, 100/100 tests pass with zero regressions.

---

## Bug Reports

- **Issue Title:** Unhandled `SyntaxError` on corrupted JSON in `procedures.record_json` could crash `/procedure` and `/governance`
- **Steps to Reproduce:**
  1. Publish any Procedure into SQLite (`procedures` table).
  2. Corrupt its `record_json` column to `"{corrupted-json"`.
  3. Run `/procedure` or `/governance`.
- **Expected Behavior:** The corrupted row fails closed as `TAMPERED (FAILED HMAC INTEGRITY)` without crashing read commands or startup.
- **Actual Behavior:** Caught in Stage 4 Code Review and **FIXED & VERIFIED** before Stage 5 sign-off via safe parsing in `cli/src/storage/procedureRepository.ts` (`loadProcedureEntry` / `listProcedureEntries`) plus regression test in `procedurePersistenceAndExecution.test.ts`.
- **Severity/Priority:** High / P1 (Fixed & verified)

- **Issue Title:** Live `--live` MSRC intake fetches the `/cvrf/v3.0/updates` release index rather than fetching individual monthly CVRF XML/JSON vulnerability documents
- **Steps to Reproduce:**
  1. Run `ARTURO_HTTP_ALLOWED_HOSTS=www.cisa.gov,api.msrc.microsoft.com npm run scenario:patch-tuesday -- --live`.
- **Expected Behavior:** Live mode validates connectivity and allowlist enforcement against both official endpoints and saves live Microsoft KEV entries + MSRC release count as an `evidence` Artefact (Phase 2 read-only intake baseline).
- **Actual Behavior:** Works as designed for Phase 2 read-only feed verification; full per-release CVRF document follow-up (`/cvrf/v3.0/cvrf/{latestReleaseId}`) is a straightforward enhancement to correlate live KBs automatically without offline fixtures.
- **Severity/Priority:** Low / P3 (Non-blocking Phase 2 enhancement opportunity)

---

## Recommendations

1. **Follow-up live MSRC CVRF detail fetch:** In Phase 3 (alongside Intune/Ansible/SSM adapters), add a second allowlisted `http.get` step to fetch the latest monthly release document from `https://api.msrc.microsoft.com/cvrf/v3.0/cvrf/{releaseId}` so live `--live` runs correlate live KB IDs directly against live CISA KEV CVEs.
2. **Wire `taskExecutor.ts` to `executeDeterministicProcedure`:** Currently `executeDeterministicProcedure` is verified directly and via Scenario 054; wiring `taskExecutor.ts` to dispatch `mode === "deterministic"` Procedures when a queued `/task create --procedure <proc-id@version>` runs will unify interactive `/task` execution with deterministic Procedures seamlessly.
3. **Phase 3 Ring Execution Adapters:** Build parameterized Procedure handlers for one real patch plane (e.g., **Microsoft Intune / Graph** or **Ansible AWX**) with separate per-ring encrypted credentials in `apiSecretStore`.

---

## QA Release Sign-Off

**PASS (Ready to commit / PR)** — Zero open High/Critical/Medium blockers; all 7 Stage 4 review findings fixed and regression-tested; `tsc --noEmit` (`0` errors), 12/12 Vitest suites (`100/100` tests including live on-disk cold-boot subprocess verification), `NO_COLOR=1` Scenario 054 proof, `--live` fail-closed verification, and cold-boot persisted sandbox probes all passed.

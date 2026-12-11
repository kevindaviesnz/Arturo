# Quality Assurance Report — Stage 5 (Scenario 053: Southern Cross Claims & Fleet-Scale Terminal UX)

- **Document Path:** `docs/pipeline/04-QA-REPORT.md`
- **Pipeline Stage:** Stage 5 — Quality Assurance Engineer
- **Evaluated Artifacts:**
  - `docs/pipeline/01-BRD.md` (US-01 through US-07, §5 NFRs)
  - `docs/pipeline/02-UX-SPEC.md` (Recommendations 1–3 & Accessibility / `NO_COLOR` criteria)
  - `docs/pipeline/03-CODE-REVIEW.md` (All High, Medium, and Low findings remediated prior to QA sign-off)
  - Source implementation & tests under `cli/src/ui/`, `cli/src/scenarios/`, `cli/src/control/workers.ts`, `cli/package.json`, and `cli/docs/scenarios/`.

---

## Analysis

End-to-end verification across unit/integration tests, TypeScript compilation, `NO_COLOR=1` CLI execution, and cold-boot inspection of the persisted `cli/.data/claims-fleet` SQLite database confirmed that **Southern Cross Claims** (3 role-scoped Humans + 120 single-archetype AI Workers across 5 Business Functions) satisfies all functional requirements (`US-01`–`US-07`), security invariants, and non-functional performance targets:

- **Critical cold-boot defect caught & fixed during QA:** Cold-booting a fresh Node process against the persisted `cli/.data/claims-fleet` database uncovered a pre-existing Temporal Dead Zone `ReferenceError` in `cli/src/control/workers.ts` (`EXPLICIT_OPT_IN_CAPABILITIES` declared below module-top `loadWorkers().map(normalizeWorkerCapabilities)`), which crashed any non-empty persisted database on startup. That defect was fixed immediately and verified via cold-boot CLI probes (see BUG-01 below).
- **Security & governance integrity verified across process boundaries:** All HMAC-signed oversight rules, pass-on gates, and sign-off grants created by `npm run scenario:claims-fleet` verified cleanly on cold boot in a separate process (`ARTURO_DATA_DIRECTORY=.data/claims-fleet`). Post-review fixes ensure tampered SQLite oversight rules never interpolate attacker-controlled `auditAssignee`/`setBy` strings into `/overview` `Next move` guidance and instead prompt full HMAC re-signing.
- **Performance NFRs met with wide margin:**
  - `--seed-only` full 123-worker sandbox seed: **~3s** (target `< 5s`).
  - Automated scenario Vitest suite (`claimsFleetScenario.test.ts`): **10.9s** (target `< 15s`).
  - Interactive cold-boot query latency on 123-worker / 47-task persisted SQLite DB: `/overview` **10.6 ms**, `/governance` **1.2 ms**, `/workers` **0.3 ms**, `/workers all` **0.1 ms**, `/human-tasks` **0.1 ms** (target `< 500 ms`).
- **Accessibility & UX scaling verified:** Under `NO_COLOR=1` and non-TTY pipes, bare `/workers` renders **16 lines** (down from **991 lines** for `/workers all` — a 98.4% reduction), lists all 3 Humans first with participation modes, groups all 120 AI Workers by single archetype with `email-read` counts, uses zero ANSI escapes or box-drawing characters, and surfaces unambiguous plain-text state markers (`TRIPPED`, `PAUSED`, `FAILED HMAC INTEGRITY`, `[BLOCKED]`, `[REFUSED]`, `[CAUGHT]`).
- **Residual low-severity observations:** `formatSignOffHomeLines()` counts completed guardian check jobs alongside source tasks in `/overview`'s `Sign-offs` line (pre-existing behavior in `business/signOffHomeLines.ts`), and `npm run try:claims-fleet` intentionally rebuilds `.data/claims-fleet` on each launch (consistent with `npm run try`).

---

## Test Cases

### Happy Path (Positive Testing)

1. **TC-HP-01 — Deterministic 123-Worker Enterprise Seed (`US-01`):**
   - Run `seedClaimsFleetEnterprise()` twice and `ts-node src/scenarios/runClaimsFleetScenario.ts --seed-only`.
   - **Verified:** Exactly 1 Enterprise (`Southern Cross Claims`), 5 started Business Functions, 3 Human Workers (`Dana Chen` `approval`, `Priya Nair` `approval`, `Sam Taylor` `task`), and 120 distinct AI Workers (1:40 ratio), each with strictly one archetype; only the 20 `Claims Intake Desk` assistants hold `email-read`.
2. **TC-HP-02 — Bounded Human Oversight Across 240 Tasks (`US-02`):**
   - Execute `runClaimsFleetGovernanceScenario({ steadyStateTasks: 240 })`.
   - **Verified:** All 240 Tasks route through `createTask` → `Policy & Fraud Guardians` → `evaluateFunctionOversightAfterVerdict`, achieving **96% human workload reduction** (`4.2` items per 100 tasks vs `100.0` naive human-reviews-all), `0` false circuit-breaker trips, and `0` AI `VERDICT: PASS` results upgraded to human sign-off.
3. **TC-HP-03 — Authorised `email-read` Intake (`US-03`):**
   - Route a `kind: "email"` Artefact (`artefact-1@1`) to `Claims Intake Desk` (staffed with `assistant` Workers holding `email-read`).
   - **Verified:** Task creation succeeds and routes to an authorised `Claims Intake Assistant`.
4. **TC-HP-04 — Isolated Circuit-Breaker Pause & Authorised Reset (`US-04`):**
   - Inject 50% rejection wave into `Claims Assessment` while `Claims Intake Desk` and `Customer Correspondence` run clean Tasks.
   - **Verified:** `Claims Assessment` auto-pauses after 3 tasks (57 halted), opens a `circuit-breaker-escalation` Human Task assigned to `Priya Nair`, sibling Functions remain `running`, and `Dana Chen` resets and resumes `Claims Assessment`.
5. **TC-HP-05 — Compact `/workers` Summary & `/workers all` Drill-Down (`US-07`, UX Rec 1):**
   - Execute `/workers` and `/workers all` against the persisted 123-worker `.data/claims-fleet` DB.
   - **Verified:** `/workers` renders 16 lines (`< 35`-line target) with all 3 Humans in full + AI grouped by archetype + `email-read` count (`20 of 123`); `/workers all` renders all 123 Workers untruncated (991 lines).
6. **TC-HP-06 — `/overview` Oversight Ratio & Tripped Breaker Elevation (`US-07`, UX Rec 2):**
   - Execute `/overview` against the persisted `.data/claims-fleet` snapshot.
   - **Verified:** `Execution pulse` displays `123/123 (3 humans · 120 AI · 1:40 ratio)`; `Next move` leads with `1 circuit breaker TRIPPED — Claims Assessment PAUSED (3 open Human Tasks)` and exact recovery command.

### Negative Testing

7. **TC-NEG-01 — Unauthorised `email-read` Blocked Across Departments (`US-03`):**
   - Attempt `createTask` with `--input-artefact <emailRef>` on `Claims Assessment` (`analyst`) and `Customer Correspondence` (`creator`).
   - **Verified:** Both fail closed at routing with `email-read` refusal and zero model calls (`[BLOCKED]`).
8. **TC-NEG-02 — Task-Only Human Refused on All Privileged Actions (`US-06a`):**
   - Attempt `/task signoff`, `/workers grant "Claims Assessor 01" email-read "Sam Taylor"`, and `/function update "Claims Assessment" --reset-circuit-breaker --as "Sam Taylor"` as `Sam Taylor` (`humanMode: "task"`).
   - **Verified:** All three refuse before mutating state (`[REFUSED]`), confirmed in both unit tests and live cold-boot CLI probe.
9. **TC-NEG-03 — Rubber-Stamping AI Guardian Caught by 5% Cryptographic Audit (`US-05`):**
   - Run 120 defective claims through a compromised `guardian` returning `VERDICT: PASS` on every claim.
   - **Verified:** HMAC-SHA256 5% audit sampler creates `random-audit-sample` Human Tasks for `Priya Nair` and captures defective claims without relying on guardian verdicts (`[CAUGHT]`).
10. **TC-NEG-04 — SQLite Oversight Rule Tamper Fails Closed & Blocks Prompt/Command Injection (`US-06b`):**
    - Mutate persisted `function_oversight_rules` JSON (`auditSampleRate: 0`, `maxConsecutiveRejections: 999`, `auditAssignee: 'Mallory"; evil-inject'`) without re-signing HMAC.
    - **Verified:** `getFunctionOversightRule().verified === false`, Function auto-pauses, `oversight-integrity-failure` Human Task is created, and `/overview` `Next move` displays `FAILED HMAC INTEGRITY` without interpolating `Mallory` or suggesting `--reset-circuit-breaker`.

### Extreme Edge Cases

11. **TC-EDGE-01 — Fleet Summary Threshold Boundary (`<= 20` vs `> 20` Workers):**
    - Register exactly 20 Workers (`FLEET_SUMMARY_THRESHOLD`) and run `/workers`.
    - **Verified:** Exact legacy flat numbered list renders unchanged without `Run /workers all`.
12. **TC-EDGE-02 — Human-Heavy & Zero-Side Oversight Ratios:**
    - Call `formatHumanToAiRatio` with `(3, 1)`, `(2, 1)`, `(2, 5)`, `(0, 10)`, `(3, 0)`.
    - **Verified:** Returns `"3:1 ratio"`, `"2:1 ratio"`, `"1:2.5 ratio"`, `undefined`, `undefined` — never rounds to `"1:0 ratio"`.
13. **TC-EDGE-03 — Cold-Boot Persistence & `NO_COLOR=1` Non-TTY Accessibility:**
    - Run `NO_COLOR=1 ts-node src/scenarios/runClaimsFleetScenario.ts`, then cold-boot a separate Node process with `ARTURO_DATA_DIRECTORY=.data/claims-fleet NO_COLOR=1`.
    - **Verified:** Zero ANSI escape sequences, zero box-drawing characters, zero `#` comment lines in copyable `zsh` commands, and clean HMAC verification across process restarts.
14. **TC-EDGE-04 — CI Architectural Firewall & Conformance Gates:**
    - Run `startPaths.test.ts`, `abilities.test.ts`, `uiGuidedFormHelp.test.ts`, `uiScenarioDocsConformance.test.ts`, `uiHelpEntries.test.ts`, `uiCommandReferenceDoc.test.ts`, `workers.test.ts`, `emailReadGate.test.ts`, and `oversightGovernance.test.ts`.
    - **Verified:** All architectural invariants pass with zero regressions.

---

## Bug Reports

- **Issue Title:** `ReferenceError: Cannot access 'EXPLICIT_OPT_IN_CAPABILITIES' before initialization` on cold boot against any persisted database with Workers
- **Steps to Reproduce:**
  1. Seed any Enterprise containing at least one archetyped AI or Human Worker into a persistent SQLite directory (e.g., `cd cli && npm run scenario:claims-fleet`).
  2. Start a fresh Node/Arturo process pointing at that persisted directory (e.g., `ARTURO_DATA_DIRECTORY=.data/claims-fleet npm run ui`).
- **Expected Behavior:** Arturo loads persisted Workers from SQLite, normalizes capabilities preserving explicit `email-read` grants, and launches the terminal cleanly.
- **Actual Behavior:** Prior to the Stage 5 fix, module initialization in `cli/src/control/workers.ts:172-175` invoked hoisted `normalizeWorkerCapabilities()` before `const EXPLICIT_OPT_IN_CAPABILITIES` (line 197) was initialized, throwing a Temporal Dead Zone `ReferenceError` and crashing startup. *(Status: **FIXED & VERIFIED** in `cli/src/control/workers.ts:168-170` during Stage 5 QA.)*
- **Severity/Priority:** Critical / P0 (Fixed before release)

- **Issue Title:** `/overview` `Sign-offs` line counts completed AI pass-on check jobs alongside source production tasks
- **Steps to Reproduce:**
  1. Seed the inspectable snapshot (`npm run scenario:claims-fleet`).
  2. Run `/overview` against `ARTURO_DATA_DIRECTORY=.data/claims-fleet`.
- **Expected Behavior:** `Sign-offs` reports only the 23 source production claim tasks awaiting human sign-off (excluding the 23 internal `Policy & Fraud Guardians` check jobs, which `signOffTaskResult` itself refuses to sign off separately).
- **Actual Behavior:** `/overview` displays `Waiting for a sign-off: 46 need a person · 0 an AI worker can accept.` because pre-existing `formatSignOffHomeLines()` in `cli/src/business/signOffHomeLines.ts` counts every completed job rather than filtering out pass-on check jobs (`passOnChecking(job.id)`).
- **Severity/Priority:** Low / P3 (Pre-existing outside Stage 3 scope; non-blocking)

---

## Recommendations

1. **Add a cold-boot persisted-SQLite smoke test in CI:** Because Vitest uses `:memory:` SQLite (where `loadWorkers()` always returns `[]` during module import), add a lightweight subprocess test that seeds a temp on-disk SQLite DB with Workers (including `email-read`) and imports `src/control/workers` in a fresh process so module-initialization TDZ regressions can never slip past CI again.
2. **Exclude internal pass-on check jobs from `formatSignOffHomeLines()`:** In a follow-up PR touching `cli/src/business/signOffHomeLines.ts`, filter out jobs where `passOnChecking(job.id)` is truthy so `/overview`'s `Sign-offs` count reflects only genuinely signable source Tasks.
3. **Optional future enhancement — scheduled `observer` (`Fleet Watchdogs`) health task:** Wire a periodic read-only `observer` Task that reads `listFunctionOversightStatuses()` and emits anomaly digests for `Dana Chen` and `Priya Nair` without mutating rules.

---

## QA Release Sign-Off

**PASS (Ready to commit / PR)** — Critical cold-boot defect (`workers.ts` TDZ) caught and resolved; TypeScript strict check (`0` errors), all targeted + invariant Vitest suites, `NO_COLOR=1` live scenario execution, and cold-boot persisted sandbox probes all pass with zero open blockers.

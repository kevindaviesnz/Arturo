# Business Requirements Document (BRD)
## Project: Phase 3 — Production Patch Control Plane (Live MSRC CVRF KB Correlation, Intune & Ansible AWX Ring Adapters, Telemetry Circuit Breakers + Auto-Rollback, and Live `/task --procedure` Execution)

- **Document Path:** `docs/pipeline/01-BRD.md`
- **Pipeline Stage:** Stage 1 — Business Analyst
- **Status:** Draft for Stakeholder Approval
- **Target Product:** Arturo Open-Source CLI (`cli/`, `npm run ui`)
- **Branch:** `patch-tuesday-phase3`

---

## 1. Executive Summary & Project Objectives

### 1.1 Background & Problem Statement
Phase 2 delivered SQLite-persisted HMAC-signed Procedures, a deterministic multi-step executor, CISA KEV + MSRC feed intake (`395` live Microsoft KEV CVEs + `221` live MSRC release entries verified), and Scenario 054. However, four concrete gaps still separate Phase 2 from a real CISO-ready **Patch Tuesday execution control plane**:
1. **Live KB-Level Correlation:** Live `--live` intake currently reads MSRC's `/cvrf/v3.0/updates` release index rather than fetching the latest monthly CVRF document (`/cvrf/v3.0/cvrf/{releaseId}`) to extract **live Microsoft KB numbers** and correlate them against live CISA KEV CVEs and the CMDB.
2. **Enterprise Patch-Engine Execution:** Arturo has no parameterized Procedure adapters to dispatch governed patch rings to real enterprise automation engines (**Microsoft Intune / Graph API** and **Ansible AWX**) with strictly separated per-ring encrypted credentials (`ring-0-canary` vs. `ring-2-prod`).
3. **Direct Machine-Telemetry Circuit Breakers & Rollback:** Today's circuit breakers trip only via AI `guardian` `VERDICT: REJECT` verdicts; a production patch control plane must trip deterministically on **direct machine telemetry** (failed update exit code, HTTP 5xx health probe, or bespoke service crash) and execute a signed deterministic rollback step automatically without relying on LLM text verdicts.
4. **Live `/task create --procedure` Execution:** In `cli/src/runtime/taskExecutor.ts:817`, queued Tasks carrying a deterministic `--procedure` still stop with a placeholder follow-up message instead of executing the verified deterministic Procedure directly with zero LLM calls.

### 1.2 Project Objectives
Close all four gaps in Phase 3 while preserving Arturo’s zero-trust guarantees (no raw AI shells, fail-closed HMAC integrity, scoped secrets, and human authority over production):
1. **Live Monthly MSRC CVRF Document Fetch & KB Correlation (`proc-live-kev-fetch@2`):** Fetch the latest monthly MSRC CVRF JSON document over allowlisted HTTPS, parse real live KB IDs + CVSS scores + affected products, cross-reference against live CISA KEV CVEs, and correlate with `cmdb-assets.json`.
2. **Parameterized Intune (Graph API) & Ansible AWX Patch-Ring Adapters:** Build a unified `patch-ring-dispatch` deterministic Procedure adapter supporting both **Microsoft Intune / Graph** (`graph.microsoft.com`) and **Ansible AWX** (operator-allowlisted host) with strictly separated per-ring encrypted secret names in `apiSecretStore`, explicit dry-run default, and mandatory verified human sign-off before `ring-2-prod` dispatch.
3. **Direct Telemetry Circuit Breakers + Automatic Rollback (`evaluateFunctionOversightAfterTelemetry`):** Extend `oversightGovernance.ts` so failing deterministic Ring 0 canary probes immediately pause the Function, record a verifiable telemetry event, open an escalated Human Task, and trigger a signed rollback Procedure — bypassing LLM interpretation completely.
4. **Unified `/task create --procedure` Deterministic Execution (`taskExecutor.ts`):** Wire `taskExecutor.ts` to execute verified `mode: "deterministic"` Procedures directly via `executeDeterministicProcedure` with zero LLM calls, producing structured `VERIFIED EVIDENCE` receipts visible in `/task inspect` and `/timeline`.

---

## 2. Target Audience / User Personas

| Persona | Role in Aotearoa Managed Infrastructure | Authority & Responsibilities | Primary Arturo Interactions |
| --- | --- | --- | --- |
| **Kahu Wiremu** (CISO) | Enterprise Owner (`approval` mode) | Signs & publishes Procedures (`@2`), configures per-ring encrypted secrets (`ring-0` vs `ring-2`), approves Production ring promotion via `/task signoff`, and resets telemetry-tripped circuit breakers. | `/procedure`, `/task create --procedure`, `/task signoff`, `/overview`, `/governance` |
| **Meera Patel** (Change Manager) | Accountable Human Reviewer (`approval` mode) | Reviews live KEV-to-KB CMDB briefs, audits Ring 0 canary rollback receipts and escalated Human Tasks, and signs off verified staging-to-prod transitions. | `/human-tasks`, `/artefacts`, `/task inspect`, `/task signoff` |
| **Liam Brooks** (Ops Engineer) | Task-Only Human Worker (`task` mode) | Inspects Procedures and canary rollback receipts, remediates broken bespoke customizations in staging; **cannot** publish Procedures, sign off Prod ring dispatch, or reset telemetry breakers. | `/procedure`, `/human-tasks`, `/complete-human-task` |
| **Enterprise Security / Platform Engineer** *(Evaluator)* | Evaluating Arturo for real Windows / Linux fleet automation | Runs `npm run scenario:patch-tuesday` (offline deterministic proof of Intune + AWX dry-run/mock dispatch, telemetry breaker + auto-rollback, and live `/task --procedure`), or runs `--live` against real CISA KEV + latest MSRC CVRF release. | `npm run scenario:patch-tuesday`, `npm run scenario:patch-tuesday -- --live`, `npm run try:patch-tuesday` |

---

## 3. In-Scope vs. Out-of-Scope

### 3.1 In-Scope
- **Live Monthly MSRC CVRF Document Fetch & Correlation:**
  - Extend `cli/src/security/patchTuesdayFeeds.ts` to select the latest monthly release from `/cvrf/v3.0/updates`, fetch `/cvrf/v3.0/cvrf/{releaseId}` (bounded response streaming, HTTPS allowlist enforced, `Accept: application/json`), parse live CVE -> KB mappings, sanitize all strings, cross-reference against live CISA KEV, and correlate with `cmdb-assets.json`.
  - Publish `proc-live-kev-fetch@2` (immutable version bump; `@1` remains untouched).
- **Enterprise Patch-Engine Adapters (Microsoft Intune / Graph + Ansible AWX):**
  - New module `cli/src/security/patchEngineAdapters.ts` implementing parameterized, allowlisted HTTPS dispatchers for:
    - **Microsoft Intune / Graph API** (`POST https://graph.microsoft.com/v1.0/deviceManagement/windowsQualityUpdateProfiles` / assignment trigger) using `apiSecretStore` bearer token injection.
    - **Ansible AWX** (`POST https://<allowlisted-awx-host>/api/v2/job_templates/{templateId}/launch/`) using `apiSecretStore` bearer token injection with strictly allowlisted `extra_vars` (`cve_id`, `kb_id`, `ring`, `action`).
  - **Strict Per-Ring Secret Separation:** `ring-0-canary` secret name MUST differ from `ring-2-prod` secret name (fail-closed if reused or if `ring-2-prod` dispatch is attempted without a verified human sign-off record!).
  - **Rollback Action:** Parameterized `patch-ring-rollback` action dispatching deterministic rollback payload (e.g., Intune expedite revert / AWX rollback template) when Ring 0 telemetry fails.
- **Direct Telemetry Circuit Breaker (`evaluateFunctionOversightAfterTelemetry`):**
  - Extend `cli/src/runtime/oversightGovernance.ts` so structured machine telemetry failures (`passed: false`, exit code / HTTP status / service name) evaluate the Function's HMAC-signed oversight rule directly, trip the breaker, auto-pause the Function, emit `runtime.oversight.telemetry_breaker_tripped`, and open a `circuit-breaker-escalation` Human Task without requiring an AI text verdict.
- **Unified `/task create --procedure` Deterministic Dispatch (`taskExecutor.ts`):**
  - Wire `cli/src/runtime/taskExecutor.ts` (replacing the line 817 placeholder) so a queued Task referencing a verified `mode: "deterministic"` Procedure executes it via `executeDeterministicProcedure` using a clean built-in deterministic handler registry (zero LLM calls, zero raw shells, fails closed on tamper or missing capability), storing the formatted step-by-step receipt as the Task's completed output.
- **Scenario 054 & Tests Upgrade:**
  - Upgrade Scenario 054 (`patchTuesdaySeed.ts`, `patchTuesdayScenario.ts`, `runPatchTuesdayScenario.ts`, Scenario 054 doc) to prove: (a) live/mock MSRC CVRF document KB extraction, (b) Intune & Ansible AWX per-ring dispatch with separate encrypted secrets and refusal of `ring-2-prod` without human sign-off, (c) direct telemetry circuit-breaker auto-pause + deterministic Ring 0 rollback with `0` Prod hosts touched, and (d) queued `/task create --procedure` executing deterministically through `taskExecutor.ts`.

### 3.2 Out-of-Scope
- Running live mutating calls against a real production Microsoft Intune tenant or production Ansible AWX cluster during automated CI (CI uses injected mock HTTP fetchers through Arturo's real allowlist + secret-injection runtime).
- Raw SSH / WinRM / OS-level `shell-execute` remote patching.
- Adding a web GUI or multi-tenant cloud relay.

---

## 4. Functional Requirements (Agile User Stories)

### US-01: Fetch Latest Monthly MSRC CVRF Document & Correlate Live KB IDs with CISA KEV
**As a** CISO (`Kahu Wiremu`),
**I want** live Patch Tuesday intake (`proc-live-kev-fetch@2`) to fetch the latest monthly Microsoft MSRC CVRF JSON document and cross-reference its live KB IDs against the live CISA KEV catalog,
**So that** I get this month's exact actively exploited Microsoft CVEs and KB numbers automatically without manual portal scraping.

**Acceptance Criteria:**
- Selects the most recent MSRC release ID from `/cvrf/v3.0/updates`, fetches `/cvrf/v3.0/cvrf/{releaseId}` with `Accept: application/json` strictly via Arturo's allowlisted HTTPS runtime (`ARTURO_HTTP_ALLOWED_HOSTS` enforced, bounded response size).
- Parses CVRF `Vulnerability[]` entries (extracting sanitized `cveId`, `kbIds`, `cvssScore`, `severity`, `products`), cross-references against live Microsoft KEV entries, and saves a versioned `kind: "evidence"` Artefact.
- Fails closed cleanly when `api.msrc.microsoft.com` or `www.cisa.gov` is not allowlisted, or if a CVRF release ID fails strict format validation (`^\d{4}-[A-Za-z]{3}$`, preventing URL path-traversal injection).

### US-02: Dispatch Parameterized Patch Rings to Microsoft Intune & Ansible AWX with Scoped Per-Ring Secrets
**As a** CISO (`Kahu Wiremu`),
**I want** deterministic Procedure adapters for Microsoft Intune (Graph API) and Ansible AWX that use strictly separate encrypted secrets per ring and refuse `ring-2-prod` dispatch without verified human sign-off,
**So that** a test-ring workflow can never authenticate to or mutate production hosts.

**Acceptance Criteria:**
- Supports both `engine: "intune"` (`graph.microsoft.com`) and `engine: "ansible-awx"` (operator-allowlisted host, validated template ID) over Arturo's authenticated HTTP runtime (`apiSecretStore` bearer injection + `ARTURO_HTTP_ALLOWED_HOSTS` + SSRF checks).
- Enforces separate secret names per ring: `ring-0-canary` secret name cannot equal `ring-2-prod` secret name (fail-closed refusal if reused or missing).
- Any `ring-2-prod` dispatch requires a verified `signedOffTaskId` whose `readResultSignOffStanding(job).state === "signed"` (human person sign-off, NEVER AI-only acceptance); missing, unverified, or AI-only sign-off fails closed with zero HTTP calls.
- Supports `dryRun: true` (default-safe mode) returning the exact parameterized request plan without mutating remote systems unless explicitly signed `dryRun: false`.

### US-03: Trip Circuit Breakers Directly from Machine Telemetry & Trigger Auto-Rollback
**As a** CISO (`Kahu Wiremu`),
**I want** a failed Ring 0 canary health probe to trip the Function's HMAC-signed circuit breaker directly from deterministic telemetry and execute a signed rollback Procedure,
**So that** rollout containment and staging recovery happen automatically at machine speed with zero reliance on LLM text classification.

**Acceptance Criteria:**
- `evaluateFunctionOversightAfterTelemetry` verifies the Function's HMAC oversight rule (failing closed on tamper), records the telemetry outcome, trips the breaker when threshold is reached, auto-pauses the Function, emits a durable runtime event, and opens a `circuit-breaker-escalation` Human Task assigned to `Meera Patel` / `auditAssignee`.
- On Ring 0 canary failure, the rollback Procedure (`proc-ring0-rollback@1`) executes deterministically via the `ring-0-canary` scoped credential (never touching `ring-1-pilot` or `ring-2-prod`) and records a rollback receipt.
- `Liam Brooks` (`task` mode) remains refused on resetting the telemetry-tripped breaker; `Kahu Wiremu` or `Meera Patel` (`approval` mode) can reset and resume it.

### US-04: Execute Deterministic Procedures Live Through `/task create --procedure` (`taskExecutor.ts`)
**As an** operator or security lead,
**I want** queued Tasks created with `/task create "..." --procedure <proc-id@version>` to execute verified `mode: "deterministic"` Procedures directly in `taskExecutor.ts` with zero LLM calls,
**So that** deterministic Procedures work end-to-end across Arturo's native terminal Task runtime rather than only via direct library calls.

**Acceptance Criteria:**
- Replacing the placeholder in `cli/src/runtime/taskExecutor.ts:817`, a Task with `procedureRef` pointing to a verified `mode: "deterministic"` Procedure invokes `executeDeterministicProcedure` using registered built-in deterministic handlers (with zero LLM calls and zero raw shell calls).
- Task output records a clear deterministic receipt (`Procedure <ref> completed (<N> steps verified)` + per-step summaries) and marks the Task `completed`; failed or tampered Procedures fail the Task cleanly with the exact refusal/step error.
- Existing generative Procedure tests (`taskExecutor.test.ts`, `signOffBundle.test.ts`, `procedureResolution.test.ts`) continue to pass with zero regressions.

### US-05: End-to-End Phase 3 Verification & Updated Scenario 054 Sandbox
**As an** evaluator,
**I want** `npm run scenario:patch-tuesday` and `npm run try:patch-tuesday` to demonstrate the full Phase 3 loop (CVRF KB extraction, Intune + AWX per-ring dispatch, Prod-without-sign-off refusal, direct telemetry breaker + Ring 0 auto-rollback, and live `/task --procedure` execution),
**So that** I can verify the complete production-ready control plane locally in seconds.

**Acceptance Criteria:**
- Scenario 054 runner prints a crisp, borderless, `NO_COLOR`-safe proof covering all Phase 2 + Phase 3 guarantees and populates `cli/.data/patch-tuesday` cleanly.
- Automated Vitest tests cover CVRF parsing + release-ID path-traversal rejection, Intune & AWX adapter request construction + secret scoping + Prod sign-off gate, telemetry circuit breaker + auto-rollback, and live `taskExecutor.ts` deterministic Procedure execution.

---

## 5. Non-Functional Requirements

### 5.1 Performance
- Offline Scenario 054 proof and all new Phase 3 Vitest suites complete in **< 10 seconds** with zero external network calls.
- Live MSRC CVRF document fetch supports bounded streaming (up to 8 MiB hard cap) with explicit 15-second per-request timeout.

### 5.2 Security & Trust Boundaries
- Zero raw `shell-execute` / `shell.exec` capabilities; zero LLM calls inside deterministic Procedure execution.
- Strict regex validation on MSRC release IDs (`^\d{4}-[A-Za-z]{3}$`), CVE IDs, KB IDs, and AWX template IDs (`^[1-9]\d*$`) to prevent URL/path injection.
- Secret values from `apiSecretStore` are injected only into outbound HTTPS `Authorization` headers inside `httpAuthenticatedRequest` and are NEVER logged, printed in receipts, or stored in Artefacts/events.
- `ring-2-prod` patch dispatch ALWAYS fails closed without a cryptographically verified human `ResultSignOff` (`signerKind === "person"`).
- All Tasks created strictly through `createTask` (passing `startPaths.test.ts`).

### 5.3 Compliance & Conformance
- Full `cd cli && ./node_modules/.bin/tsc --noEmit` passes with 0 errors.
- All CI invariant suites (`startPaths`, `abilities`, `resetRegistry`, `uiGuidedFormHelp`, `uiScenarioDocsConformance`, `uiHelpEntries`, `uiCommandReferenceDoc`, `botAutoSource`, `taskExecutor`, `oversightGovernance`, `httpCapabilityAdapter`) pass with zero regressions.

---

## 6. Open Questions / Future Considerations

1. **Terminal UX for Telemetry Rollback & Patch Ring Receipts:** Stage 2 (UX Designer) should specify how `/task inspect`, `/overview`, and Scenario 054 display per-ring dispatch receipts (Intune / Ansible AWX), dry-run vs. live status, and automatic Ring 0 rollback outcomes clearly under `NO_COLOR=1`.
2. **Additional Patch Engines (Future):** AWS Systems Manager (SSM Patch Manager) and ServiceNow Change Management adapters can plug directly into the same `patchEngineAdapters.ts` contract without changing Procedure execution or Governance layers.
3. **Monthly Cron Schedule Integration (Future):** Pairing `/schedule add ... --procedure proc-live-kev-fetch@2` with Arturo's persistent Schedule runtime will let operators trigger Patch Tuesday intake automatically every month.

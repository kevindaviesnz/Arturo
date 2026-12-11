# Business Requirements Document (BRD)
## Project: Phase 2 — Governed Patch Tuesday (Persisted Deterministic Procedures, Live CISA KEV + Microsoft MSRC Feeds & Scenario 054)

- **Document Path:** `docs/pipeline/01-BRD.md`
- **Pipeline Stage:** Stage 1 — Business Analyst
- **Status:** Draft for Stakeholder Approval
- **Target Product:** Arturo Open-Source CLI (`cli/`, `npm run ui`)
- **Branch:** `patch-tuesday-phase2`

---

## 1. Executive Summary & Project Objectives

### 1.1 Background & Problem Statement
When Microsoft’s monthly Patch Tuesday security release lands, disciplined IT and security teams must rapidly filter hundreds of advisories down to the **top CVEs with known exploits** (CISA KEV and actively exploited zero-days), correlate them against real infrastructure assets and **bespoke business customizations**, validate changes in a canary/test ring, and roll out cleanly through the night before attackers (increasingly AI-assisted) weaponize the disclosed vulnerabilities.

Traditional manual Patch Tuesday operations consume hours of overnight human effort in advisory triage, CMDB cross-checking, change-ticket preparation, and ring supervision. Conversely, giving unconstrained AI agents direct shell or administrative credentials violates core CISO trust boundaries (risking prompt injection from external advisories, hallucinated compatibility checks, and uncontrolled production outages).

### 1.2 Project Objectives
Deliver **Phase 2 of Arturo’s Governed Patch Tuesday control plane** — uniting real vulnerability intelligence with repeatable, non-LLM deterministic execution under strict human authority:
1. **SQLite-Persisted, HMAC-Signed Procedure Registry:** Upgrade `cli/src/procedures/` from in-memory-only to persistent, version-immutable, HMAC-SHA256-verified SQLite storage with human-only publishing (`maySignOff`) and terminal inspection commands (`/procedure`).
2. **Deterministic Multi-Step Procedure Executor:** Execute `mode: "deterministic"` Procedure steps cleanly through Arturo’s governed capability boundary (allowlisted HTTPS, schema-validated parsing, Artefact capture, deterministic health-probe evaluation) with **zero LLM calls during execution steps** and **zero free-form shell execution**.
3. **Governed CISA KEV + Microsoft MSRC Read-Only Feed Intake:** Support both **live HTTPS fetching** (fail-closed unless explicitly allowlisted via `ARTURO_HTTP_ALLOWED_HOSTS`) and **deterministic offline snapshots** for CI and local demos, storing parsed CVEs strictly as verified `kind: "evidence"` Artefacts.
4. **Runnable Scenario 054 ("Aotearoa Managed Infrastructure"):** Seed and verify an end-to-end Patch Tuesday operating loop with a synthetic CMDB + bespoke-customization manifest (`cmdb-assets.json`), proving KEV prioritization, customization-risk flagging, Ring 0 canary health-probe circuit-breaker auto-pause (`0` Prod hosts touched on failure), and 5-minute signed human approval gating Prod promotion.

---

## 2. Target Audience / User Personas

| Persona | Role in Aotearoa Managed Infrastructure | Authority & Responsibilities | Primary Arturo Interactions |
| --- | --- | --- | --- |
| **Kahu Wiremu** (CISO) | Enterprise Owner (`approval` mode) | Signs Governance policies, publishes/signs deterministic Procedures, approves KEV priority & Production Ring promotion, and resets tripped circuit breakers after incident review. | `/overview`, `/governance`, `/procedure`, `/approvals`, `/task signoff`, `/function update` |
| **Meera Patel** (Change Manager) | Accountable Human Reviewer (`approval` mode) | Reviews customization-risk change packages, investigates Ring 0 canary circuit-breaker escalations and 5% audit spot-checks, and signs off verified change Artefacts. | `/human-tasks`, `/task inspect`, `/artefacts`, `/task signoff`, `/governance` |
| **Liam Brooks** (Ops Engineer) | Task-Only Human Worker (`task` mode, no sign-off grant) | Works assigned remediation Human Tasks (e.g., testing bespoke ERP plugin fixes in staging); **cannot** publish Procedures, sign off Prod promotion, or reset circuit breakers. | `/human-tasks`, `/complete-human-task`, `/procedure list`, `/overview` |
| **Security Lead / Arturo Evaluator** *(External Observer)* | CISO, Security Architect, or MSP Director evaluating Arturo | Runs `npm run scenario:patch-tuesday` (offline deterministic proof) or runs live KEV/MSRC intake against allowlisted feeds, then opens `npm run try:patch-tuesday` to inspect live records. | `npm run scenario:patch-tuesday`, `npm run try:patch-tuesday`, `/procedure`, `/overview` |

---

## 3. In-Scope vs. Out-of-Scope

### 3.1 In-Scope
- **SQLite-Persisted Procedure Registry & Terminal Surface:**
  - Persist signed, version-immutable Procedures (`proc-<id>@<version>`) in SQLite (`procedures` table in `database.ts` + `procedureRepository.ts`, wired into `resetRegistry.ts`).
  - Enforce fail-closed HMAC-SHA256 verification on every read/resolution and human-only publishing (`maySignOff`).
  - Expose read-only inspection & publishing commands under `/procedure` (`list`, `inspect <proc-id@version>`), aligned with existing help/conformance rules.
- **Deterministic Procedure Step Executor (`cli/src/procedures/procedureExecutor.ts`):**
  - Execute ordered `ProcedureStep` workflows deterministically via Arturo’s governed capability adapters (`http.get`, schema validation, Artefact capture, deterministic canary health-probe evaluation) with full runtime event receipts.
  - Refuse execution (fail-closed) on tampered HMAC, missing Worker capabilities, non-allowlisted hosts, or malformed step contracts — never falling back to an LLM or shell command.
- **Governed Vulnerability Feed Intake (CISA KEV + Microsoft MSRC):**
  - Read-only HTTPS client using Arturo’s existing `httpCapabilityAdapter` / `ARTURO_HTTP_ALLOWED_HOSTS` security boundary (`www.cisa.gov`, `api.msrc.microsoft.com`), disabled by default unless allowlisted.
  - Deterministic parser converting raw untrusted JSON into strict schema-validated CVE/KEV records (stripping arbitrary free-text prompt payloads) and persisting them as versioned `evidence` Artefacts.
  - Built-in deterministic offline fixture mode so CI and offline evaluators run without network access.
- **Synthetic CMDB + Bespoke-Customization Manifest & Scenario 054:**
  - Enterprise **Aotearoa Managed Infrastructure** (2 approval humans `Kahu Wiremu` & `Meera Patel`, 1 task-only human `Liam Brooks`) across **4 Business Functions** (`CVE & KEV Intake`, `Asset & Customization Impact`, `Change & Compliance Gate`, `Ring Rollout & Watchdogs`).
  - Synthetic `cmdb-assets.json` Artefact mapping Windows servers across Ring 0 (Test/Canary), Ring 1 (Pilot), and Ring 2 (Production) including bespoke line-of-business customizations (e.g., custom ERP billing connector, legacy payroll service).
  - Automated proof runner (`npm run scenario:patch-tuesday`) + isolated interactive sandbox (`cli/.data/patch-tuesday`, `npm run try:patch-tuesday`) + Scenario 054 guide under `cli/docs/scenarios/`.

### 3.2 Out-of-Scope (Reserved for Phase 3)
- Live write/mutation calls to production patch-management engines (Microsoft Intune / Graph API, WSUS/SCCM, Ansible Tower/AWX, AWS SSM, ServiceNow change execution).
- Executing raw OS-level shell commands (`shell-execute`) or installing patches directly onto the host machine.
- Paid third-party vulnerability scanner subscriptions (Tenable, Qualys, CrowdStrike) or real customer infrastructure credentials/IPs.
- Automatic unattended production ring promotion without an explicit signed human approval.

---

## 4. Functional Requirements (Agile User Stories)

### US-01: Persist & Verify HMAC-Signed Procedures in SQLite
**As a** CISO (`Kahu Wiremu`),
**I want** Procedures (`proc-<id>@<version>`) to be persisted in SQLite with immutable versions, HMAC-SHA256 integrity signatures, and human-only publishing,
**So that** approved patching procedures survive restarts, cannot be overwritten or tampered with silently, and cannot be authored or altered by AI Workers or task-only staff.

**Acceptance Criteria:**
- Publishing a Procedure via `publishProcedure` requires a registered approval-capable human (`maySignOff`); `Liam Brooks` (`task` mode) and AI Workers are refused before writing.
- Existing `proc-<id>@<version>` records are immutable (re-publishing the same version fails; updates require incrementing to `@<version+1>`).
- Modifying persisted Procedure JSON in SQLite causes `resolveProcedureForExecution` and `/procedure inspect` to fail closed with an integrity error.
- `clearProcedures()` is wired into `resetRegistry.ts` so `/reset` clears persisted Procedures cleanly.
- `/procedure` and `/procedure inspect <proc-id@version>` render registered Procedures, their mode (`deterministic`/`generative`), required capabilities, and verification status (`VERIFIED` / `TAMPERED`).

### US-02: Execute Deterministic Multi-Step Procedures Without LLM or Shell Fallback
**As a** Security Architect,
**I want** `mode: "deterministic"` Procedures to run step-by-step strictly through Arturo’s governed capability adapters and emit verifiable step receipts,
**So that** Patch Tuesday intake and canary checks run repeatably at machine speed without prompt-injection risk or free-form shell execution.

**Acceptance Criteria:**
- `executeDeterministicProcedure` resolves and verifies the Procedure via `resolveProcedureForExecution` first; any tamper, unknown version, or missing Worker capability fails closed with zero steps executed.
- Supported deterministic step capabilities execute in order, pass structured typed outputs to subsequent steps, record runtime events per step, and return a deterministic receipt (never invoking an LLM or `shell.exec`).
- Any failing step halts subsequent steps immediately and returns a structured failure receipt identifying the failing step index and reason.

### US-03: Ingest CISA KEV & Microsoft MSRC Advisories (Live Allowlisted HTTPS + Offline Mode)
**As a** CISO (`Kahu Wiremu`),
**I want** a deterministic intake connector that pulls Microsoft Patch Tuesday advisories and CISA Known Exploited Vulnerabilities (KEV) into schema-validated `evidence` Artefacts,
**So that** we immediately isolate actively exploited Windows/Microsoft CVEs without manual noise filtering or raw advisory prompt injection.

**Acceptance Criteria:**
- Live mode fetches CISA KEV (`www.cisa.gov`) and Microsoft MSRC (`api.msrc.microsoft.com`) strictly through Arturo’s `httpCapabilityAdapter` (HTTPS-only, SSRF/DNS checks, host allowlist enforcement).
- When `www.cisa.gov` or `api.msrc.microsoft.com` are NOT in `ARTURO_HTTP_ALLOWED_HOSTS`, live fetch fails closed with a clear allowlist refusal (zero outbound network requests).
- Deterministic parser cross-references MSRC advisories with CISA KEV entries, filters out non-KEV noise, validates required fields (`cveId`, `vendorProject`, `product`, `kbIds`, `knownRansomwareCampaignUse`, `dueDate`), strips untrusted free-text prompt injections, and saves a versioned `kind: "evidence"` Artefact.
- Offline mode runs the exact same deterministic parser against bundled synthetic Patch Tuesday fixtures so CI and offline runs execute in < 2 seconds with zero network calls.

### US-04: Correlate KEV CVEs Against CMDB Assets & Bespoke Customizations
**As a** Change Manager (`Meera Patel`),
**I want** KEV CVEs correlated deterministically against a versioned CMDB + customization manifest (`cmdb-assets.json`),
**So that** affected Windows servers across Ring 0/1/2 and high-risk bespoke line-of-business customizations are flagged before any rollout begins.

**Acceptance Criteria:**
- A deterministic CMDB correlation step matches parsed KEV CVEs against asset OS/product records in `cmdb-assets.json`, outputting affected hosts grouped by ring (`ring-0-canary`, `ring-1-pilot`, `ring-2-prod`) and listing every bespoke customization attached to affected hosts.
- Output clearly separates **verified evidence** (exact CVE-to-asset/KB match from KEV + CMDB Artefacts) from **unverified model synthesis** (any AI analyst commentary).
- Assets with bespoke customizations are explicitly marked `requires-canary-verification` so change gates enforce staging checks first.

### US-05: Halt Rollout Automatically on Ring 0 Canary Failure (Zero Prod Impact)
**As a** CISO (`Kahu Wiremu`),
**I want** a failing Ring 0 canary health probe (e.g., a Windows KB breaking a bespoke ERP customization) to trip the rollout Function’s circuit breaker automatically before Ring 1 or Ring 2 (Prod) is ever touched,
**So that** a bad patch or customization conflict cannot cascade into a production outage overnight.

**Acceptance Criteria:**
- Deterministic health-probe evaluation checks Ring 0 canary outcomes (HTTP health status / exit code / service availability) and feeds structured failure verdicts into Arturo’s real oversight/circuit-breaker path.
- On Ring 0 canary failure, `Ring Rollout & Watchdogs` automatically transitions to `paused`, records `0` Ring 1 / Ring 2 (Prod) hosts touched, and creates an escalated Human Task assigned to `Meera Patel` or `Kahu Wiremu`.
- `/overview` and `/governance` immediately surface `1 circuit breaker TRIPPED — Ring Rollout & Watchdogs PAUSED` with plain-text `NO_COLOR`-safe indicators.
- Only `Kahu Wiremu` or `Meera Patel` (`approval` mode) can reset the tripped breaker; `Liam Brooks` (`task` mode) is refused.

### US-06: Require Signed Human Approval for Production Ring Promotion
**As a** CISO (`Kahu Wiremu`),
**I want** clean, canary-verified patch packages to pause at a fast, evidence-backed human sign-off before Production Ring promotion,
**So that** overnight prep runs automatically at machine speed while final production authority stays cryptographically bound to an accountable human.

**Acceptance Criteria:**
- Clean CVEs passing Ring 0 canary verification and independent `Change & Compliance Gate` (`guardian` `VERDICT: PASS`) remain un-released until signed off by `Kahu Wiremu` or `Meera Patel`.
- AI `VERDICT: PASS` is never upgraded to human sign-off.
- `Liam Brooks` (`task` mode) is refused on `/task signoff`, `/procedure publish`, and `--reset-circuit-breaker`.

### US-07: Run Scenario 054 End-to-End & Inspect Live in Isolated Sandbox
**As an** evaluator or security lead,
**I want** one-command automated proof (`npm run scenario:patch-tuesday`) and interactive terminal inspection (`npm run try:patch-tuesday`) in an isolated sandbox (`cli/.data/patch-tuesday`),
**So that** I can verify the full Governed Patch Tuesday flow in seconds without touching my live Arturo database.

**Acceptance Criteria:**
- `npm run scenario:patch-tuesday` runs the complete deterministic offline proof (KEV/MSRC filtering, CMDB & customization correlation, clean canary → signed Prod promotion, broken-customization canary → auto-paused circuit breaker with `0` Prod hosts touched, `Liam Brooks` role refusals, and SQLite Procedure HMAC tamper detection) and leaves an inspectable snapshot in `cli/.data/patch-tuesday`.
- Optional `--live` flag executes live HTTPS fetch against `www.cisa.gov` / `api.msrc.microsoft.com` when allowlisted in `ARTURO_HTTP_ALLOWED_HOSTS` (and fails closed cleanly if not allowlisted).
- `npm run try:patch-tuesday` launches `npm run ui` against `cli/.data/patch-tuesday` cleanly on cold boot (never touching `cli/worker-runtime.db`).
- Scenario 054 documentation under `cli/docs/scenarios/` passes `uiScenarioDocsConformance.test.ts`.

---

## 5. Non-Functional Requirements

### 5.1 Performance
- Offline Patch Tuesday scenario proof (`npm run scenario:patch-tuesday` and its Vitest suite) completes in **< 10 seconds** with zero network calls.
- Persisted Procedure lookup, HMAC verification, and `/procedure` CLI queries respond in **< 100 ms**.
- Live HTTPS feed fetches enforce explicit timeouts (≤ 15s per request) and bounded response payload limits via `httpCapabilityAdapter`.

### 5.2 Security & Trust Boundaries
- Zero LLM calls inside deterministic Procedure execution steps; zero `shell-execute` capability granted to any Patch Tuesday AI Worker.
- Outbound HTTPS stays fail-closed unless explicitly allowlisted via `ARTURO_HTTP_ALLOWED_HOSTS`; SSRF/private-IP blocking in `httpCapabilityAdapter` remains enforced.
- All Procedures, oversight rules, pass-on gates, and human approvals remain HMAC-SHA256-signed with fail-closed verification on tamper.
- All Tasks created strictly via Arturo’s centralized `createTask` start gate (passing `src/task/startPaths.test.ts`).
- All synthetic CMDB assets, hostnames, and customer names remain placeholder-only (`*.example` domains, zero real enterprise IPs or credentials).

### 5.3 Compliance & Conformance
- Scenario 054 doc and any updated `/procedure` help entries pass `uiScenarioDocsConformance.test.ts`, `uiGuidedFormHelp.test.ts`, `uiHelpEntries.test.ts`, `uiCommandReferenceDoc.test.ts`, `abilities.test.ts`, `startPaths.test.ts`, and `resetRegistry.test.ts`.
- Cold-boot persistence test verifies a fresh Node process loads persisted Procedures and Workers from an on-disk SQLite DB with valid HMAC verification and zero TDZ/startup crashes.
- Full `cd cli && ./node_modules/.bin/tsc --noEmit` and Vitest suite pass with zero regressions.

---

## 6. Open Questions / Future Considerations

1. **Terminal UX for `/procedure` and Patch War-Room Triage:** Stage 2 (UX Designer) should specify concise, `NO_COLOR`-safe output formats for `/procedure list`, `/procedure inspect <proc-id@version>`, and the Scenario 054 proof report (keeping help text compliant with `uiGuidedFormHelp.test.ts`).
2. **Phase 3 Production Patch Engine Adapters:** Once Phase 2’s persisted deterministic Procedure executor and live KEV/MSRC intake are proven, Phase 3 will add parameterized Procedure adapters for real patch engines (Microsoft Intune / Graph API, Ansible AWX, AWS SSM, and ServiceNow) with separate per-ring encrypted credentials in `apiSecretStore`.
3. **Scheduled Patch Tuesday Automation:** In live deployments, operators can attach a monthly cron Schedule (`0 2 * * 3` — second Wednesday 02:00 local time after Microsoft Patch Tuesday) to `CVE & KEV Intake` so triage and Ring 0 verification finish automatically before the CISO’s morning 5-minute review.

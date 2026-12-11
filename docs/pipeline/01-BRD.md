# Business Requirements Document (BRD)
## Project: High-Scale Fleet Governance Scenario — "Southern Cross Claims" (3 Humans + 120+ AI Workers)

- **Document Path:** `docs/pipeline/01-BRD.md`
- **Pipeline Stage:** Stage 1 — Business Analyst
- **Status:** Draft for Stakeholder Approval
- **Target Product:** Arturo Open-Source CLI (`cli/`, `npm run ui`)

---

## 1. Executive Summary & Project Objectives

### 1.1 Background & Problem Statement
Modern AI agent narratives often envision a company operated by **a handful of humans overseeing hundreds or thousands of AI agents**. At that ratio (for example, **3 humans to 120+ AI workers**), traditional task-by-task "human-in-the-loop" oversight collapses:
- Reviewing hundreds of routine outputs per cycle causes **approval fatigue**, degrading human oversight into rubber-stamping theatre.
- Leaving hundreds of agents unchecked causes **compounding statistical failure** (even at 99% per-agent accuracy, $0.99^{100} \approx 36.6\%$ clean cycles means most cycles ship silent errors).
- Without strict least-privilege boundaries, sensitive inbound data (such as customer claim emails) leaks to downstream AI workers, and a single degraded department can poison company-wide operations before a human notices.

### 1.2 Project Objectives
Design, seed, and verify a realistic, non-publishing Arturo operating scenario (**Southern Cross Claims** — a commercial & warranty claims operations firm) that proves how Arturo governs **3 role-scoped human workers + 120+ distinct registered AI workers** across multiple Business Functions:
1. **Deterministic Seeded Sandbox:** Seed an isolated Arturo SQLite database with the full 120+-worker enterprise (without touching the operator's live Arturo database) so it can be both run as an automated governance stress test and inspected live in `npm run ui`.
2. **Bounded Human Workload:** Demonstrate that tiered oversight (deterministic code fences + independent `guardian` AI gates + read-only `observer` fleet monitoring + cryptographic random human audit sampling) reduces per-cycle human review load by > 85% compared to reviewing every output while preserving high error capture.
3. **Verifiable Security & Blast-Radius Containment:** Prove fail-closed enforcement across five concrete stress tests: `email-read` least-privilege isolation, single-department circuit-breaker auto-pause, cryptographic detection of a rubber-stamping `guardian`, human role-scope refusal, and HMAC tamper detection.

---

## 2. Target Audience / User Personas

| Persona | Role in Southern Cross Claims | Authority & Responsibilities | Primary Arturo Interactions |
| --- | --- | --- | --- |
| **Dana Chen** (Owner / Operations Director) | Enterprise Owner (`owner`) | Full governance authority: defines Business Functions, signs Governance policies, sets pass-on gates & circuit breakers, grants/revokes `email-read`, resets tripped breakers, and signs off external releases. | `/overview`, `/governance`, `/function update`, `/workers grant`, `/task signoff`, `/human-tasks` |
| **Priya Nair** (Compliance Officer) | Accountable Human Reviewer (sign-off granted, non-owner) | Reviews escalated circuit-breaker Human Tasks and cryptographic 5% random audit spot-checks; signs off eligible compliance work; **cannot** run owner-only actions (`/reset`, loosening sign-off rules). | `/sign-in`, `/human-tasks`, `/task inspect`, `/task signoff`, `/governance` |
| **Sam Taylor** (Claims Specialist) | Task-Only Human Worker (`task` mode, no sign-off grant) | Works assigned Human Tasks (e.g., contacting claimants or verifying physical damage receipts); **cannot** sign off results, modify policies, grant capabilities, or reset circuit breakers. | `/sign-in`, `/whoami`, `/human-tasks`, `/complete-human-task` |
| **Arturo Evaluator / Technical Decision-Maker** *(External Observer)* | CTO, Founder, Legal/Risk Lead evaluating Arturo | Runs the seeded scenario command to see measurable proof of 3-human-to-120+-AI governance, then optionally opens `npm run ui` against the seeded sandbox to inspect live records. | `npm run scenario:claims-fleet` (or equivalent seed/run command), `npm run ui` |

---

## 3. In-Scope vs. Out-of-Scope

### 3.1 In-Scope
- **Enterprise & Organisational Structure:** One realistic, non-publishing Enterprise (**Southern Cross Claims**) with **3 role-scoped Human Workers** and **120+ distinct registered AI Workers** distributed across **5 Business Functions**:
  1. **Claims Intake Desk** (`assistant` archetype, explicitly granted `email-read`) — the *only* Workers permitted to read raw inbound customer claim emails.
  2. **Claims Assessment** (`analyst` archetype, no `email-read`) — evaluates routine claims from sanitized intake outputs.
  3. **Customer Correspondence** (`creator` archetype, no `email-read`, no `email-send`) — drafts customer updates and settlement summaries for review.
  4. **Policy & Fraud Guardians** (`guardian` archetype) — independent AI gatekeepers vetting 100% of production outputs (`VERDICT: PASS` / `VERDICT: REJECT`) at machine speed.
  5. **Fleet Watchdogs** (`observer` archetype) — read-only oversight monitoring cross-department health and anomaly signals.
- **Deterministic Seeding & Isolation:** Seeding into a dedicated isolated sandbox directory (leaving the operator's default Arturo data folder untouched) with an option to launch `npm run ui` against the seeded company.
- **Centralised Governance Execution:** All Tasks created strictly via Arturo's centralised `createTask` start gate (never bypassing locks, work types, or first go-ahead).
- **Automated Governance Proof & 5 Stress Tests:**
  1. Steady-state multi-hundred-task workload comparing naive human-reviews-all vs. Arturo 3-layer governance.
  2. Fail-closed refusal when an AI Worker without `email-read` attempts to read an inbound `email` Artefact.
  3. Department-scoped circuit-breaker trip (when one Function's error rate collapses, **only** that Function auto-pauses and escalates a Human Task while sibling Functions keep running cleanly).
  4. Rubber-stamping AI `guardian` caught by Arturo's cryptographic 5% random human audit sample.
  5. Role-scoped human worker (`Sam Taylor`) refused on sign-off/governance overrides + fail-closed detection of an HMAC-tampered oversight rule.
- **Terminal UX Scaling Readiness:** Ensuring core inspection commands (`/overview`, `/governance`, `/workers`, `/functions`, `/human-tasks`) remain readable, scannable, and responsive when 120+ AI Workers are registered (detailed UX design deferred to Stage 2 UX Spec).
- **Documentation & Tests:** Scenario guide under `cli/docs/scenarios/`, automated Vitest verification, and full CI compliance.

### 3.2 Out-of-Scope
- Connecting live production email servers, real insurer APIs, or real claimant PII (all claim data and emails are strictly synthetic).
- Multi-tenant cloud deployment, remote IdP/SSO integration, or non-CLI web dashboards.
- Running 120+ live remote/paid LLM calls during automated CI (automated runs use deterministic synthetic model outputs so tests run fast and offline; optional live Ollama inspection remains supported interactively).
- Granting AI Workers direct external email-send, payment, or host-shell execution permissions.

---

## 4. Functional Requirements (Agile User Stories)

### US-01: Seed a 120+-AI-Worker Enterprise in an Isolated Sandbox
**As an** evaluator or operator,
**I want** a single deterministic command that seeds Southern Cross Claims (3 role-scoped humans, 5 Business Functions, 120+ single-archetype AI Workers, signed policies, pass-on gates, circuit breakers, and audit sampling) into an isolated data directory,
**So that** I can test high-scale governance without risking my live Arturo data.

**Acceptance Criteria:**
- Seeding creates exactly 1 Enterprise (`Southern Cross Claims`), 5 Business Functions, 3 distinct Human Workers (`Dana Chen`, `Priya Nair`, `Sam Taylor`), and ≥ 120 distinct registered AI Workers.
- Every AI Worker belongs to **one and only one** archetype (`assistant`, `analyst`, `creator`, `guardian`, or `observer`).
- Only `Claims Intake Desk` AI Workers hold `email-read`; zero `Claims Assessment`, `Customer Correspondence`, `Policy & Fraud Guardians`, or `Fleet Watchdogs` Workers hold `email-read`.
- Seeding writes only to an isolated sandbox directory (or disposable temp directory) and never modifies the user's default Arturo database.
- Re-running the seeder resets the isolated sandbox deterministically to the same clean baseline.

### US-02: Demonstrate Bounded Human Oversight Across Hundreds of Tasks
**As an** Operations Director (`Dana Chen`),
**I want** an automated steady-state run across hundreds of routine claims Tasks that compares naive human-reviews-all against Arturo's tiered governance,
**So that** I can see concrete metrics proving how 3 humans stay in control without approval fatigue.

**Acceptance Criteria:**
- The run executes ≥ 200 Tasks through Arturo's real `createTask` start gate, `deliverPassOn`, `recordPassOnGateVerdict`, and `evaluateFunctionOversightAfterVerdict` runtime paths.
- Report displays side-by-side metrics for: total tasks, actual defects injected (~1% baseline), defects caught by `guardian` gates, uncaught defects, random audit Human Tasks created (~5% HMAC-sampled), average human items per 100 tasks (demonstrating > 85% workload reduction vs. reviewing all 100), and zero false circuit-breaker trips during healthy operation.
- AI `VERDICT: PASS` results are never upgraded to human sign-off and never exported to `~/Arturo signed-off/`.

### US-03: Enforce Least-Privilege `email-read` Isolation Across Departments
**As a** Compliance Officer (`Priya Nair`),
**I want** inbound claim emails to be readable strictly by explicitly authorised `Claims Intake Desk` Workers and refused for all downstream AI Workers,
**So that** raw customer emails and sender PII cannot leak across departments.

**Acceptance Criteria:**
- Inbound synthetic claim email files are registered as `kind: "email"` Artefacts.
- Routing an `email` Artefact to `Claims Intake Desk` (holding `email-read`) succeeds.
- Attempting to route or execute an `email` Artefact on `Claims Assessment` or `Customer Correspondence` (lacking `email-read`) fails closed with a clear refusal and zero model calls.

### US-04: Isolate Blast Radius with Per-Function Circuit Breakers
**As an** Operations Director (`Dana Chen`),
**I want** a degraded AI department (e.g., `Claims Assessment` suffering a 50% error spike) to trip **only its own** circuit breaker while other departments remain operational,
**So that** a local model/prompt failure cannot cascade across the entire business.

**Acceptance Criteria:**
- Injecting a degraded wave into `Claims Assessment` trips its HMAC-signed circuit breaker (`3/4/20` or configured threshold) within the first fraction of the batch.
- `Claims Assessment` runtime automatically transitions to `paused`, halts remaining pass-ons, and creates an escalated Human Task assigned to `Priya Nair` or `Dana Chen`.
- Sibling Functions (`Claims Intake Desk`, `Customer Correspondence`) remain `running` and unaffected.
- `/governance` and `/overview` prominently surface `1 circuit breaker TRIPPED`.
- Only an eligible human signer (`Dana Chen` or `Priya Nair`) can reset the circuit breaker and resume the Function.

### US-05: Catch a Rubber-Stamping AI Guardian via Cryptographic Audit Sampling
**As a** Compliance Officer (`Priya Nair`),
**I want** Arturo's HMAC-SHA256 random audit sampling to pull a fraction of AI-passed results into Human Tasks,
**So that** even if an AI `guardian` silently drifts into rubber-stamping every output, humans catch it.

**Acceptance Criteria:**
- In the stress test where the `guardian` returns `VERDICT: PASS` on every defective claim, Arturo's cryptographic 5% audit sampler selects defective outputs into `random-audit-sample` Human Tasks without relying on the `guardian`'s judgment.
- Audit selection is deterministic per `(functionId, sourceTaskId)` using the local signing secret so AI Workers cannot predict or game which Tasks are sampled.

### US-06: Enforce Human Role Boundaries & Fail-Closed Tamper Detection
**As an** Operations Director (`Dana Chen`),
**I want** limited human staff (`Sam Taylor`) to be refused from signing off work, granting `email-read`, or resetting circuit breakers, and any tampered oversight rule in SQLite to fail closed,
**So that** neither internal privilege misuse nor storage tampering can silently disable fleet governance.

**Acceptance Criteria:**
- `Sam Taylor` (`task` mode, no sign-off grant) is refused when attempting `/task signoff`, `/workers grant ... email-read`, and `/function update ... --reset-circuit-breaker`.
- Modifying a persisted oversight rule in SQLite invalidates its HMAC, immediately pauses the affected Business Function on the next evaluation, and creates an integrity-failure escalation Human Task.

### US-07: Inspect the Seeded 120+-Worker Company Live in the Native Terminal
**As an** evaluator or operator,
**I want** to open `npm run ui` against the seeded Southern Cross Claims sandbox and inspect `/overview`, `/governance`, `/workers`, `/functions`, and `/human-tasks`,
**So that** I can verify that Arturo's real terminal UI stays legible and actionable at 120+-worker scale.

**Acceptance Criteria:**
- A single CLI command seeds and prints clear instructions (or launches directly) to open `npm run ui` against the isolated `.data/claims-fleet` sandbox.
- Live `/overview`, `/governance`, `/workers`, `/functions`, and `/human-tasks` render cleanly without truncating critical governance warnings or flooding the screen unreadably with 120+ raw worker entries (exact presentation specified in Stage 2 UX Spec).

---

## 5. Non-Functional Requirements

### 5.1 Performance
- Full sandbox seeding of 3 humans + 120+ AI Workers + 5 Business Functions completes in **< 5 seconds** locally.
- Automated Vitest verification suite for the scenario completes in **< 15 seconds** (no live LLM network calls required in CI).
- Interactive `/overview`, `/governance`, and `/workers` queries on a 120+-worker SQLite database respond in **< 500 ms**.

### 5.2 Security & Trust Boundaries
- All Tasks created strictly via `createTask` (satisfying `src/task/startPaths.test.ts`).
- Every AI Worker strictly enforces **one and only one** archetype (`normalizeWorkerCapabilities`).
- All oversight rules, pass-on gates, and approvals remain HMAC-signed with fail-closed verification.
- Zero real secrets, real email credentials, or real customer PII committed or stored; all synthetic fixtures stay placeholder-only.
- Sandbox seeding must never mutate or wipe the operator's default `cli/worker-runtime.db`.

### 5.3 Compliance & Conformance
- Scenario documentation under `cli/docs/scenarios/` passes `uiScenarioDocsConformance.test.ts` (uses only primary `/help` commands and documented flags, valid relative links, explicit verification steps, and safe completion condition).
- All newly introduced or modified capabilities/UI outputs pass `abilities.test.ts`, `uiGuidedFormHelp.test.ts`, `uiHelpEntries.test.ts`, and `resetRegistry.test.ts`.
- Full `cd cli && ./node_modules/.bin/tsc --noEmit` and `npm run test:run` pass with zero regressions.

---

## 6. Open Questions / Future Considerations

1. **Terminal UI pagination / grouping at 120+ Workers:** `/workers` currently lists every Worker flat so nothing is hidden; Stage 2 (UX Designer) should design how `/workers` and `/overview` stay scannable with 120+ Workers (e.g., grouping by Function/archetype with counts plus drill-down filtering) without violating existing `/workers` help/conformance tests.
2. **Cross-Function `observer` Automation (Future):** Today's `observer` Workers are registered and staffed for read-only oversight; a future phase could wire scheduled `observer` Tasks that automatically inspect cross-department rejection trends and propose breaker threshold adjustments for human approval.
3. **Interactive Live-Model Spot Check (Optional):** Evaluators with Ollama running locally can run live `/task` calls inside the seeded sandbox to observe real local-model outputs flowing through the same seeded `guardian` and circuit-breaker gates.

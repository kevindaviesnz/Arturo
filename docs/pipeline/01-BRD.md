# Business Requirements Document (BRD) — Arturo v0.7.0 (Cost Controls, UI Modularization & Roadmap Sync)

**Date:** 16 December 2026
**Author:** Senior IT Business Analyst (Team Lead Pipeline — Stage 1)
**Target Release:** `v0.7.0` (branch `v0.7-cost-controls-and-modularity`)
**Source Basis:** `ROADMAP.md` Sections 4 & 5, `cli/src/llm/llmUsage.ts`, `cli/src/llm/llmClient.ts`, `cli/src/llm/modelCatalog.ts`, and `.agents/rules/plain-language-ui.md`.
**Status:** Draft — Pending User Approval (Stage 1 Gate)

---

## 1. Executive Summary & Business Objectives

Arturo `v0.6.0` established deterministic governance, personal Ed25519 signing keys (`/my-key`), hash-chained audit logs, client-isolated signed memory, network pinning, and HMAC-signed online SQLite backups. As solo professionals and small practices begin enabling paid external AI models (Claude, GPT, Gemini) on approved businesses alongside local Ollama, two gaps remain before predictable day-to-day paid operation:

1. **Predictable Cloud Spend Governance (Roadmap Section 5):** Today, `cli/src/llm/llmUsage.ts` keeps only an in-memory session token counter that resets on restart, records no per-Task dollar estimates, and cannot enforce a monthly or daily monetary cap per business or hold an expensive cloud Task for human go-ahead.
2. **Sustainable UI Maintainability & Accurate Roadmap (Roadmap Section 4):** `cli/src/ui/uiCommandHandlers.ts` remains over 12,600 lines long, raising contributor friction and test-maintenance risk, and `ROADMAP.md` still references `v0.5.0` with completed `v0.6.0` items listed as planned.

### Primary Business Objectives
- **BO-1 (Spend Visibility):** Persist every model call's provider, model, input/output tokens, and estimated USD cost in SQLite, attributed to Enterprise and Task (`jobId`), surviving restarts.
- **BO-2 (Fail-Closed Budgets):** Allow business owners to configure HMAC-signed daily and monthly monetary budgets plus a per-Task approval threshold via `/budget`, enforced deterministically in code before any paid cloud request leaves the machine.
- **BO-3 (Plain-English Clarity):** Present spend, remaining budget, and cost blocks at ~12-year-old reading level with explicit `NO_COLOR=1`-safe prefixes (`[BLOCKED]`, `[ALERT]`, `Local only (free)`), staying quiet when a business runs local Ollama only.
- **BO-4 (Maintainability):** Extract at least three cohesive, high-traffic domain clusters out of `cli/src/ui/uiCommandHandlers.ts` into focused modules with co-located unit tests and zero export regressions, and bring `ROADMAP.md` up to date for `v0.6.0` / `v0.7.0`.

---

## 2. Scope

### In Scope
- **WS1 — Persistent Token & Cost Ledger (`cli/src/llm/costLedger.ts`, `cli/src/storage/costLedgerRepository.ts`, `cli/src/llm/modelPricing.ts`):**
  - SQLite table `llm_usage_ledger` (registered in `resetRegistry.ts`) recording `id`, `enterprise_id`, `job_id`, `provider`, `model`, `input_tokens`, `output_tokens`, `estimated_cost_usd`, `pricing_source`, `created_at`.
  - Transparent built-in USD-per-1M-token pricing table for `CLOUD_CATALOG` models (with `$0.00` for local Ollama and explicit conservative fallback estimate for custom/unknown cloud model names, always clearly labelled `"estimated"` — never presented as an official provider invoice).
  - Real token usage capture from Gemini, Anthropic, OpenAI, and Ollama responses (falling back to conservative character-based token estimation when a provider omits usage metadata).
- **WS2 — Signed Per-Business Budgets & Spend Threshold Gate (`cli/src/llm/budgetPolicy.ts`, `cli/src/storage/budgetPolicyRepository.ts`, `cli/src/llm/llmClient.ts`, `cli/src/runtime/jobGovernance.ts`):**
  - SQLite table `business_budgets` (registered in `resetRegistry.ts`) storing per-Enterprise daily cap (`dailyLimitUsd`), monthly cap (`monthlyLimitUsd`), and per-Task approval threshold (`taskApprovalThresholdUsd`), HMAC-signed (`purpose: "business-budget", version: 1`).
  - Tampered budget rows fail closed (`dailyLimitUsd = 0`, blocking paid cloud calls and raising `[ALERT]` in `/governance`).
  - Pre-call deterministic check in `generateWithConfiguredLlm`: blocks paid cloud calls fail-closed when the business's daily or monthly spend plus estimated call cost would exceed the configured cap, before any network call is made.
  - Task-creation / governance pre-check: when a Task targets a paid cloud model and its estimated cost meets or exceeds `taskApprovalThresholdUsd`, hold the Task for human go-ahead with a plain-English cost reason.
- **WS3 — Plain-English `/budget` Command & `/overview` / `/governance` / `/task inspect` Integration:**
  - `/budget` command (status + guided setup/update/clear; owner-only when business sign-in is enabled; read-only status in non-interactive shells) registered in `/help`, `/help full`, and `cli/docs/command-reference.md`.
  - `/task inspect <id>` displays recorded model spend when present (e.g., `Estimated cost  $0.02 (1,420 tokens via claude-sonnet-5 — estimate only)` or `Local model ($0.00)`).
  - `/governance` shows a compact `Cloud budget` line (`Local only (no cloud spend)` or `This month: $1.42 / $20.00 · Today: $0.18 / $5.00`, expanding to `[ALERT]` if tampered or capped).
  - `/overview` stays quiet when local-only and adds a compact spend warning only when >=80% of budget is used or a cap is hit.
- **WS4 — UI Command Handler Modularization (`cli/src/ui/`):**
  - Extract cohesive command helper/formatter modules out of `cli/src/ui/uiCommandHandlers.ts` (targeting `/files` & `/file` command helpers, `/governance` & `/procedure` command helpers, and `/function` command helpers) with co-located `.test.ts` files and 100% preserved exports.
- **WS5 — Documentation & Smoke Test Sync:**
  - Update `ROADMAP.md` (move completed `v0.6.0` items into "Supported now", add `v0.7.0` Cost Controls, update version references).
  - Extend `cli/src/scenarios/scenarioSmoke.test.ts` to cover persistent spend attribution, signed budget enforcement, and tampered-budget fail-closed refusal.

### Out of Scope (Deferred)
- Live billing API integrations with Anthropic/OpenAI/Google billing dashboards (estimates remain local, honest, and zero-network).
- Multi-currency FX conversion (USD estimates with clear `"estimated USD"` label for v0.7.0).
- OS/container Worker sandboxing (Roadmap Section 6) and MCP client/server integration (parked for a future release).

---

## 3. Stakeholders & Users

| Stakeholder | Role / Goal | Key Need |
|---|---|---|
| **Solo Professional (Owner)** | Lawyer, accountant, or consultant running Arturo locally | Never get a surprise \$200 AI bill; clear daily/monthly caps in plain English. |
| **Team Member (Invited Human Worker)** | Completes Human Tasks and inspects assigned work | Can view `/budget` read-only if permitted, but cannot raise or remove spend caps. |
| **Security / Technical Evaluator** | Audits fail-closed governance guarantees | Budget rows are HMAC-signed, enforced in deterministic code (not model prompts), and fail closed if tampered. |
| **Open-Source Contributor** | Navigates `cli/src/ui/` to add or fix commands | Smaller, domain-focused UI modules with fast co-located unit tests. |

---

## 4. Functional Requirements & User Stories

### US-1: Persistent Per-Task Token & Estimated Cost Ledger
> **As a** business owner, **I want** Arturo to save token usage and an honest estimated USD cost for every model call in SQLite, **so that** I can inspect what each Task cost even after restarting Arturo.

**Acceptance Criteria:**
- **Given** a Task completes using a cloud model (e.g., `gpt-4o-mini` or `claude-sonnet-5`), **When** I inspect it with `/task inspect <id>` (including after a restart), **Then** Arturo displays the recorded token total and estimated USD cost clearly labelled as an estimate.
- **Given** a Task completes using local Ollama, **When** I inspect it, **Then** Arturo records `$0.00` estimated cost (local model) and does not count it toward paid cloud budgets.
- **Given** a Task runs `/reset`, **When** the reset finishes, **Then** `llm_usage_ledger` and `business_budgets` are wiped cleanly via `resetRegistry.ts`.

### US-2: HMAC-Signed Per-Business Spend Budgets (`/budget`)
> **As a** business owner, **I want** to set a daily limit, monthly limit, and per-Task approval threshold with `/budget`, **so that** Arturo stops before overspending my AI budget.

**Acceptance Criteria:**
- **Given** I am signed in as the business owner (or sign-in is off in local mode), **When** I run `/budget set --daily 5 --monthly 25 --approval-over 1`, **Then** Arturo stores an HMAC-signed budget record (`purpose: "business-budget", version: 1`) and prints a plain-English summary.
- **Given** business sign-in is enabled and I am a non-owner team member, **When** I attempt `/budget set` or `/budget clear`, **Then** Arturo refuses before mutating any state.
- **Given** an attacker edits the `business_budgets` row in SQLite to raise `monthlyLimitUsd` from `$25` to `$9999`, **When** Arturo evaluates the budget or renders `/governance`, **Then** HMAC verification fails, paid cloud calls fail closed (`[BLOCKED]`), and `/governance` shows an `[ALERT]` tamper warning.

### US-3: Fail-Closed Pre-Call Budget Enforcement
> **As a** business owner, **I want** Arturo to block paid cloud calls before sending prompts if my daily or monthly cap would be exceeded, **so that** runaway loops or large documents cannot drain my API account.

**Acceptance Criteria:**
- **Given** a business has a `$5.00` daily cap and `$4.95` already spent today, **When** a paid cloud call with an estimated cost of `$0.10` is attempted, **Then** `generateWithConfiguredLlm` throws a plain-English `[BLOCKED]` refusal before making any HTTP call to the provider.
- **Given** a business runs local Ollama (`$0.00`), **When** a Task runs even if the cloud budget is exhausted, **Then** local Ollama execution continues uninterrupted.

### US-4: Per-Task Spend Approval Threshold
> **As a** business owner, **I want** Tasks estimated to cost more than my configured per-Task threshold to pause for my go-ahead, **so that** I explicitly approve expensive cloud jobs before they run.

**Acceptance Criteria:**
- **Given** a business has `taskApprovalThresholdUsd = 0.50` and an external cloud model enabled, **When** a new Task has an estimated prompt+output cost `>= $0.50`, **Then** deterministic governance holds the Task for human go-ahead citing the estimated cost and threshold.

### US-5: Plain-English Visibility in `/overview` and `/governance`
> **As a** solo professional, **I want** `/governance` and `/overview` to stay calm when I am on local AI and clearly warn me when cloud spend nears or hits my limit, **so that** I never miss a budget stop.

**Acceptance Criteria:**
- **Given** a business uses local Ollama only with no cloud spend, **When** I run `/overview`, **Then** no extra budget clutter appears; `/governance` shows a single quiet line (`Cloud budget:      Local only (no cloud spend)`).
- **Given** a business has spent >=80% of its monthly or daily cap, **When** I run `/overview` or `/governance`, **Then** a clear plain-text `[NOTE]` or `[ALERT]` line appears (`NO_COLOR=1` safe, no color-only signaling).

### US-6: UI Handler Modularization & Roadmap Sync
> **As a** maintainer/contributor, **I want** cohesive command groups extracted out of `cli/src/ui/uiCommandHandlers.ts` and `ROADMAP.md` updated for `v0.6.0`/`v0.7.0`, **so that** UI maintenance is clean and project documentation matches reality.

**Acceptance Criteria:**
- **Given** three cohesive helper/handler modules are extracted from `cli/src/ui/uiCommandHandlers.ts`, **When** the full Vitest suite and `tsc --noEmit` run, **Then** all existing exports remain intact, `uiCommandHandlers.ts` shrinks meaningfully, and every new module has co-located unit tests.
- **Given** `ROADMAP.md` is updated, **When** an evaluator reads it, **Then** all shipped `v0.6.0` and `v0.7.0` features appear under "Supported now" with honest limitations matching `THREAT_MODEL.md`.

---

## 5. Non-Functional Requirements

- **Security & Integrity:** Budget records use domain-separated HMAC-SHA256 (`purpose: "business-budget", version: 1`) verified with `crypto.timingSafeEqual`, failing closed on corruption or tampering; pricing estimates never trigger network calls.
- **Evidence Honesty:** Every displayed dollar figure is explicitly labelled as an **estimate** (based on local catalog rates, not an official provider bill), preserving Arturo's provenance honesty convention.
- **Plain-Language & Accessibility (`.agents/rules/plain-language-ui.md`):** ~12-year-old reading level, concise action-first messages, explicit plain-text prefixes (`[ALERT]`, `[BLOCKED]`, `[NOTE]`) with zero ANSI escapes in stored records (`NO_COLOR=1` compliant).
- **Zero New External Dependencies:** Pure Node/TypeScript + existing `better-sqlite3`.
- **Test & Build Discipline:** Co-located `.test.ts` files for every new module; `tsc --noEmit`, `tsc -p tsconfig.build.json` (`0` test files in `dist/`), `resetRegistry.test.ts`, `uiCommandReferenceDoc.test.ts`, and `scenarioSmoke.test.ts` all pass.

---

## 6. Risks & Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Provider pricing tables drift over time | Medium — estimates may diverge from provider bills | Label every figure `"estimated USD"`, allow optional `ARTURO_MODEL_PRICING_JSON` override, and use conservative fallback rates for unlisted cloud models. |
| Provider omits `usage` token metadata on an error or partial response | Medium — spend could be undercounted | Record conservative character-based token estimate (`Math.ceil(chars / 4)`) when provider usage metadata is absent, marked `pricing_source: "estimated-chars"`. |
| Refactoring `uiCommandHandlers.ts` breaks subtle stateful menu flows | High — regression in guided terminal menus | Extract cohesive pure/stateless helpers and self-contained command sub-handlers while preserving 100% re-exports from `uiCommandHandlers.ts` and running all UI tests. |
| New SQLite tables missed by `/reset` | High — `resetRegistry.test.ts` failure or leaked records | Register `llm_usage_ledger` and `business_budgets` + repositories in `cli/src/reset/resetRegistry.ts` immediately when creating the schema. |

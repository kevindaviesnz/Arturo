# Business Requirements Document (BRD) — Arturo Demo-Standard Release

## 1. Executive Summary & Project Objectives
Arturo is an open-source (Apache License 2.0), local-first, command-line-only operating system for AI-native companies. Following the removal of the legacy web interface and the addition of owner password recovery (`owner-recovery-code`), Arturo requires an end-to-end polish and hardening pass to reach **demo standard** with zero manual workarounds, zero dead web references, and airtight trust boundaries.

### Project Objectives
1. Deliver a clear, reliable, start-to-finish demonstration experience both from a blank installation (`/setup`) and from the instant sandbox (`npm run try`).
2. Eliminate all Critical, High, and Medium security, atomicity, and test-isolation defects identified on the `owner-recovery-code` branch.
3. Reduce CLI cognitive load and interaction friction through mode-aware prompts, Tab completion, progressive-disclosure `/help`, unambiguous approval vs. sign-off wording, and accessible terminal feedback.
4. Ensure 100% build, unit-test, and documentation-conformance readiness with no deadline-driven shortcuts.

---

## 2. Target Audience / User Personas
*Grounded in confirmed target segments (small startups, sole legal practices, sole accountants, and similar small professional-service firms):*

1. **Sole Legal Practitioner (e.g., Harbour Legal):** Runs a small commercial, property, or contracts practice. Needs AI workers to draft and review supplied `.docx`/text documents while strictly preserving professional supervision, separating pre-execution go-ahead from final result sign-off, locking sensitive matter types, and keeping tamper-evident audit trails.
2. **Sole Accountant / Bookkeeper:** Manages client records, reconciliations, and recurring advisory work. Needs predictable client intake, clarification loops (`/task reply`) when client data is incomplete, and clear refusal when an AI worker lacks external system authority.
3. **Small Startup Founder / Operator:** Builds and operates an early-stage AI-native company from the terminal. Needs fast local-first setup with Ollama (no mandatory paid API keys), clear onboarding from mission to running Functions, discoverable CLI commands, and safe owner credential recovery if locked out.

---

## 3. In-Scope vs. Out-of-Scope

### In-Scope
- **End-to-End Demo Journeys:**
  - Fresh start via `/setup` → Business Functions → staffing → governed Task → go-ahead (`/approve`) → AI execution → separate result sign-off (`/task signoff`) or set-aside (`/task setaside`) → audit inspection (`/timeline`, `/approval-status`, `/governance`).
  - Instant sandbox demo via `npm run try` (Harbour Legal in `.data/harbour`) running cleanly in the terminal with accurate model-readiness guidance and zero web-UI references.
- **Owner Security & Recovery Hardening (`owner-recovery-code`):**
  - Atomic writes and pre-flight outside-folder checks across `completeOwnerRecovery`, `rotateOwnerRecoveryCode`, `setOwnerPasswordAtTerminal`, and `recordSetupOwner`.
  - Fail-closed hook wiring (eliminating silent no-ops in `ownerRecoveryHooks.ts`).
  - Live clock evaluation in asynchronous `/owner-change` prompt callbacks (with optional injected test clock).
  - Bidirectional conflict check between owner change (`owner_changes`) and password recovery (`owner_recoveries`).
  - Path-traversal sanitization on outside audit record filenames and unbiased character generation (`crypto.randomInt`) for recovery and invite codes.
  - Propagating `writeRecoveryRecord` refusals on revocation and handling lockout record failures explicitly.
  - Mutual-exclusion prompt state resets in `uiOwnerSignIn.ts` and fixing stale forgotten-password copy.
  - Fixing order-dependent test leakage in `uiOwnerPassword.test.ts` and adding full regression coverage.
- **CLI Usability, Copy Integrity & Accessibility:**
  - Mode-aware terminal prompts (`setup`, `menu`, `chat`, `hidden: password`, `hidden: recovery`) and slash-command/subcommand Tab completion.
  - Predictable `ESC` and empty-`Enter` handling across guided, setup, and masked secret flows.
  - Strict separation of terminology between pre-execution go-ahead (`"Go-ahead approvals:"`) and finished-result sign-off (`/task signoff`).
  - Removal of all remaining `"company page"` references in CLI help, prompts, and `/web-search` output.
  - Progressive-disclosure `/help` (Core workflow tier + `/help full` + `/help all`) and unified first-run startup guidance.
  - Reduced-motion / screen-reader-safe activity indicator (`NO_COLOR`, `ARTURO_REDUCED_MOTION=1`, `TERM=dumb`).

### Out-of-Scope
- Re-introducing any browser UI, HTTP/WebSocket servers, or full-screen Blessed TUI.
- Multi-tenant cloud hosting, remote identity providers, or automated external email/accounting integrations.
- Requiring external paid LLM API keys for any core demo flow (local Ollama remains default; external escalation stays optional and fail-closed).

---

## 4. Functional Requirements

### US-1: Seamless First-Run & Sandbox Demo Experience
**As a** sole practitioner or startup founder trying Arturo for the first time,
**I want** both `npm run try` and a fresh `npm run ui` + `/setup` session to guide me smoothly from business creation to governed execution and human sign-off,
**So that** I can evaluate Arturo's full value proposition without hitting dead ends or broken instructions.

**Acceptance Criteria:**
- Launching `npm run ui` with zero Enterprises shows a single consistent starting recommendation aligned with `/overview`.
- Launching `npm run try` seeds Harbour Legal in `.data/harbour`, verifies local Ollama availability, opens the terminal directly, and displays accurate, immediately runnable CLI commands (`/overview`, `/approvals`, `/approve <id>`).
- No CLI output, error message, or `/help` entry instructs the operator to visit or sign in on a removed `"company page"`.

### US-2: Unambiguous Trust-Boundary Terminology (Go-Ahead vs. Sign-Off)
**As a** sole lawyer or accountant supervising AI work,
**I want** pre-execution approvals and post-execution result sign-offs to use strictly distinct labels across all terminal screens,
**So that** authorizing a Task to run is never confused with accepting its AI-generated output.

**Acceptance Criteria:**
- `/approvals` displays `"Go-ahead approvals: <n> of <m>"` rather than `"Signed off so far:"`.
- Finished AI results continue to display unverified synthesis warnings until a designated human runs `/task signoff` (or `/task setaside` with a reason).

### US-3: Mode-Aware Terminal Prompts, Tab Completion & Safe Modal Exits
**As a** CLI operator moving between top-level commands, `/setup`, guided menus, Worker `/chat`, and masked password/recovery prompts,
**I want** the prompt to show my active mode, support Tab completion for slash commands and subcommands, and handle `ESC` and empty `Enter` predictably,
**So that** I always know where my next keystroke will go and can recover or cancel without confusion.

**Acceptance Criteria:**
- The readline prompt displays a concise mode badge whenever a hidden secret prompt, `/setup`, guided menu, or active Worker `/chat` is open, returning to `arturo › ` at top level.
- Pressing `Tab` completes primary `/commands` and known first-level subcommands (including `/owner-change`, `/task`, `/function`, `/enterprise`, `/governance`, `/work`, `/help`).
- Starting any password or recovery secret prompt clears competing pending secret prompts so input is never misrouted.
- Pressing empty `Enter` on a masked secret prompt emits a clear non-echoing reprompt instead of silently swallowing the keypress.

### US-4: Progressive-Disclosure `/help` & Discoverable Owner Recovery
**As a** new or returning operator,
**I want** bare `/help` to present a concise everyday workflow first while keeping full command docs and owner password recovery easy to find,
**So that** I am not overwhelmed by 40+ commands on day one and can immediately discover how to recover a forgotten owner password.

**Acceptance Criteria:**
- Bare `/help` displays a focused **Core workflow** group (~10–12 everyday commands) with explicit pointers to `/help full` (complete primary catalog) and `/help all` (developer/kernel tools).
- `/owner-password` (when a password already exists) directs forgotten passwords to `/owner-change recover` (`THREAT_MODEL` item 36), removing the contradictory `"Arturo can't reset"` line.
- `/owner-change` summary copy explicitly mentions both handing over ownership and recovering a forgotten owner password.
- All CLI documentation conformance tests (`uiCommandReferenceDoc.test.ts`, `uiScenarioDocsConformance.test.ts`) pass with zero broken links or undocumented flags.

### US-5: Atomic, Fail-Closed Owner Recovery & Change Controls
**As a** business owner relying on Arturo's identity fences (`THREAT_MODEL` items 4 & 36),
**I want** owner password setup, recovery completion, code rotation, and ownership handover to execute atomically and fail closed on any audit, clock, or concurrency fault,
**So that** an error can never leave my business locked out, partially mutated, or missing an outside audit record.

**Acceptance Criteria:**
- `completeOwnerRecovery`, `rotateOwnerRecoveryCode`, `setOwnerPasswordAtTerminal`, and `recordSetupOwner` validate the outside record folder before mutating SQLite and execute DB writes atomically; a refusal never leaves partial password changes, sign-in toggles, or revoked codes behind.
- `revokeOwnerRecoveryCode` propagates `writeRecoveryRecord` refusals rather than ignoring them.
- Invoking `runOwnerRecoveryRevokeOnOwnerChange` or `runOwnerRecoveryIssueIfNeeded` without a registered handler fails closed instead of silently no-oping (or direct module wiring removes the fragile late-binding hook).
- `runOwnerChangeCommand` evaluates live `Date.now()` when asynchronous interactive prompt callbacks execute (while still supporting explicit `now` injection in tests).
- `requestOwnerChange` refuses if `getOwnerRecovery(enterpriseId)` is `waiting` or `unverified`.
- Outside audit filenames sanitize `enterpriseId` and verify resolved path containment within the target record directory.
- `newRecoveryCode()` and `newCode()` use unbiased random selection (`crypto.randomInt`).

### US-6: Accessible, Reduced-Motion Terminal Activity Feedback
**As an** operator using a terminal screen reader or preferring reduced motion during local LLM inference,
**I want** Arturo to replace rapid 90ms spinner redraws with a single static status line when accessibility/no-color preferences are set,
**So that** long-running commands remain usable without flooding assistive technology.

**Acceptance Criteria:**
- When `NO_COLOR` is non-empty, `ARTURO_REDUCED_MOTION` is `1`/`true`, or `TERM=dumb`, `startActivityIndicator` outputs a single static status line once instead of starting a 90ms `\r\x1b[2K` redraw timer.

---

## 5. Non-Functional Requirements
- **Security & Trust Boundaries:** Preserve all HMAC signatures on approvals, policies, result sign-offs, owner sign-in, and recovery records; preserve fail-closed host sandbox (`ARTURO_WORKER_SANDBOX_MODE=required`), outbound HTTP allowlist (`ARTURO_HTTP_ALLOWED_HOSTS`), and local-first model routing. Never log or persist plaintext passwords or recovery codes.
- **Reliability & Atomicity:** All multi-step SQLite identity mutations wrap in SQLite transactions (`runtimeDb.transaction`) paired with pre-flight outside-directory verification.
- **Performance:** Replace blocking `crypto.scryptSync` inside asynchronous recovery verification (`checkOwnerRecoveryCode`) with async `crypto.scrypt` where practical, or keep CLI responsiveness unimpaired during interactive checks.
- **Quality & Testability:** `npm run build` (`tsc --noEmit`) must exit `0`; `npm run test:run` must achieve 100% pass rate across all test suites; every test file (specifically including `uiOwnerPassword.test.ts` Test 3) must pass both in full-suite runs and when executed in isolation (`-t`).
- **Accessibility & Compliance:** Conform to WCAG 2.2.2 (Pause, Stop, Hide) and WCAG 4.1.3 (Status Messages) for terminal status indicators, and Apache License 2.0 hygiene across all tracked files (no secrets or `.env` committed).

---

## 6. Open Questions / Future Considerations
- Should `/owner-change recover` eventually be exposed under a dedicated top-level alias (e.g., `/owner-recover`) in addition to `/owner-change recover`, or is updating `/owner-password` + `/owner-change` summaries sufficient for the initial demo release?
- For live demonstrations where Ollama latency varies by machine, should a documented demo checklist specify a recommended local model (e.g., `qwen2.5:latest` / `llama3.2:latest`) and fallback verification steps?
- Post-demo future direction: scripted demo verification harness (`npm run ui:bot:isolated`) covering the new `/setup` + `/owner-change recover` flows end-to-end.

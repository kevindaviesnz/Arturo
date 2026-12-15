# Business Requirements Document (BRD) — Arturo v0.6 Depth & Trust Hardening (Days 61–90)

**Date:** 15 December 2026
**Author:** Business Analyst (Team Lead Pipeline — Stage 1)
**Source Basis:** Arturo Consolidated Briefing (15 December 2026), Items 9 & 12–17 (Days 61–90)
**Status:** Ready for User Approval (Stage 1 Gate)

---

## 1. Executive Summary & Project Objectives

Arturo `v0.5.0` established the core solo-practice positioning (*"Arturo takes the donkey work off a solo professional's desk — morning intake triage, first drafts of routine replies, and the Friday round-up — and nothing leaves in your name until you've signed it off"*) and closed the three immediate Days 0–30 trust gaps (H1 content-bound go-aheads, H3 cloud `/model` fencing, H4 MAC-verified email bridge exports).

This **v0.6 Depth & Trust Hardening** release completes the remaining architectural, cryptographic, network, backup, and maintainability items from the Consolidated Briefing (Days 61–90) so Arturo's strongest security and operational promises hold under scrutiny from security-conscious buyers and solo practitioners alike.

### Project Objectives
1. **Per-person cryptographic attribution (H2 / Item 12):** Introduce local Ed25519 asymmetric keypairs per person with owner-confirmed enrolment and key rotation that preserves verification of historical records, clearly separating shared-key tamper-evidence from per-person asymmetric signatures.
2. **Tamper-evident audit & matter-isolated memory (M7 / Item 13):** Hash-chain and sign the runtime event log, sign Operational Memory entries, enforce strict `clientId`/`workId` memory isolation so client/matter lessons never leak across matters, and include `purpose`/`version` domain separation on newly signed payloads.
3. **Defense-in-depth outbound network controls (M8 / Item 14):** Pin validated DNS IP addresses on outbound HTTP requests (preventing DNS rebinding), place loopback HTTP behind the same strict fail-closed refusals as `trusted-host-dev`, and enforce streaming byte caps on governed web search before buffering.
4. **Operational safety for solo practitioners (Item 9):** Ship a plain-English backup and recovery workflow (`docs/BACKUP_AND_RECOVERY.md` + verified backup/integrity check) so solo operators can safely back up, restore, and verify their SQLite database and signing keys.
5. **Engineering maintainability & test velocity (Items 15 & 17):** Begin modularizing the 12,918-line `uiCommandHandlers.ts` by domain without breaking existing behaviour, add a non-gating coverage baseline script, and add a fast fake-model scenario smoke check suitable for CI.

---

## 2. Target Audience / User Personas

1. **Solo Professional / Small-Practice Principal (Primary User — e.g., Principal Lawyer, Solo Accountant, Consultant):**
   - Needs confidentiality across clients and matters (memory must never cross clients), trustworthy proof of who signed off what, simple local backup/restore, and clear ~12-year-old-level terminal feedback.
2. **Security-Conscious Evaluator / Technical Reviewer (Secondary User — e.g., CISO, IT Manager, Compliance Auditor):**
   - Inspects cryptographic boundaries (Ed25519 per-person keys + rotation, hash-chained audit logs, DNS-pinning and streaming size limits) and verifies that claims in documentation match enforced runtime code.
3. **Open-Source Contributor / Maintainer:**
   - Needs modular command handlers, fast scenario smoke checks, and a baseline test-coverage signal to change code safely.

---

## 3. In-Scope vs. Out-of-Scope

### In-Scope
- **WS1 — Asymmetric Per-Person Signing Keys (H2):**
  - Local Ed25519 keypair generation per registered person, encrypted at rest using scrypt-derived AES-256-GCM tied to the person's sign-in password (zero new external dependencies).
  - Owner-confirmed enrolment and key rotation stored in a signed key-registry table (`person_signing_keys`) that retains retired/revoked public keys with validity windows so historical signatures keep verifying.
  - Co-signing of human result sign-offs and go-ahead decisions when an enrolled active Ed25519 key is unlocked in session, with honest provenance display (`signed with personal key <keyId>` vs. `integrity-checked with local key`).
- **WS2 — Memory & Audit Log Integrity (M7):**
  - Hash-chained, HMAC-signed runtime event log (`prevHash`, `eventHash`, `signature`) in `runtimeEventLog.ts` / `runtimeEventStore.ts` with a `verifyRuntimeEventLogIntegrity()` checker (backward-compatible for legacy pre-chain events while failing closed on tampering of chained entries).
  - Signed Operational Memory entries with explicit optional `clientId` and `workId` scoping fields (`operationalMemoryStore.ts` / `operationalMemory.ts`), plus deterministic filtering so memory belonging to Client A or Work A is **never** returned when building prompt context for Client B, Work B, or unscoped work.
  - Consistent `purpose` and `version` fields on all newly introduced signed payloads.
- **WS3 — Network Hardening (M8):**
  - DNS answer pinning in `httpCapabilityAdapter.ts`: resolve and validate non-private IPs first, then connect directly to the validated IP with the original `Host` header and TLS `servername` (SNI) so a second DNS lookup cannot rebind to a private/loopback address.
  - Loopback HTTP refusal policy: refuse `ARTURO_HTTP_ALLOW_LOOPBACK` under the exact same strict guards as `trusted-host-dev` (refused when `NODE_ENV=production`, when off-terminal sign-off is on, or when locked, no-AI, or law-practice work exists).
  - Streaming response-size cap in `webSearch.ts` (reading chunks via `response.body.getReader()` and aborting the moment accumulated bytes exceed the cap, instead of buffering `await response.text()` first).
- **WS4 — Backup & Recovery (Item 9):**
  - Plain-English `docs/BACKUP_AND_RECOVERY.md` explaining exact file locations (SQLite DB, local signing key, encrypted person keys, signed-off exports), step-by-step backup, restore, and post-restore verification.
  - Verified local backup helper (`backupArturoData` / CLI `/backup` or `npm run backup` verification) that uses SQLite's safe backup API (`runtimeDb.backup(...)`) rather than raw file copy mid-write, and verifies DB + audit-chain integrity.
- **WS5 — Maintainability & Test Velocity (Items 15 & 17):**
  - Extract cohesive command handler modules out of `cli/src/ui/uiCommandHandlers.ts` (starting with `/signoff` + `/resume` into `cli/src/ui/uiSignOffResumeHandlers.ts` and `/me` + account/session formatting into `cli/src/ui/uiAccountHandlers.ts`, re-exported from `uiCommandHandlers.ts` for 100% API compatibility).
  - Add a non-gating `test:coverage` script in `cli/package.json` and a fast fake-model scenario smoke test (`cli/src/scenarios/scenarioSmoke.test.ts`) exercising core end-to-end flows deterministically in <5 seconds.

### Out-of-Scope
- **OS Keychain / Hardware HSM / Cloud KMS integration** (deferred to post-v0.6; local password-encrypted Ed25519 establishes the exact key-registry & rotation architecture cleanly first).
- **Major dependency upgrades (Item 16 — Vitest, TypeScript, LLM SDK majors):** Handled individually via weekly Dependabot PRs rather than bundled into a security hardening release.
- **Multi-tenant cloud hosting or cross-Enterprise federation.**
- **Recruiting the first 10 external solo-practice users (Item 11):** Commercial/outreach activity handled by Kevin outside code.

---

## 4. Functional Requirements (User Stories & Acceptance Criteria)

### US-1: Personal Ed25519 Key Enrolment & Rotation (H2)
**As a** practice owner or signed-in team member,
**I want** my own personal Ed25519 signing key enrolled with owner confirmation and rotatable without breaking old proofs,
**So that** my approvals and sign-offs carry verifiable per-person cryptographic attribution rather than relying solely on a shared local secret.

**Acceptance Criteria:**
- AC-1.1: Enrolling a person generates an Ed25519 keypair (`node:crypto`), encrypts the private key at rest with scrypt + AES-256-GCM using the person's sign-in password, and stores the public key + `keyId` + owner-confirmed enrolment record signed with `purpose: "person-signing-key", version: 1`.
- AC-1.2: Rotating a person's key marks the prior key `retired` (recording `retiredAt`), issues a new active `keyId`, and preserves verification of all decisions previously signed by the retired key.
- AC-1.3: Revoking a compromised key marks it `revoked` and refuses new signatures from it while transparently flagging its status on inspection.
- AC-1.4: Decisions signed while the person's Ed25519 key is unlocked attach `personalKeyId` and `personalSignature` alongside the existing HMAC; verification validates both and fails closed if tampered.
- AC-1.5: UI summaries honestly distinguish `"Signed with personal key"` from `"Integrity-checked (shared local key)"`.

### US-2: Tamper-Evident Runtime Event Log (M7)
**As an** auditor or practice owner,
**I want** Arturo's runtime event log to be hash-chained and signed,
**So that** deleting, reordering, or editing past audit events is detectable.

**Acceptance Criteria:**
- AC-2.1: Every newly appended runtime event records `prevHash` (linking to the previous event's `eventHash`, or `"genesis"`), `eventHash` (canonical SHA-256 with `purpose: "runtime-event", version: 1`), and `signature` (HMAC-SHA256).
- AC-2.2: `verifyRuntimeEventLogIntegrity()` returns `{ ok: true }` for intact logs (including legacy pre-chain events preceding the first chained entry) and returns `{ ok: false, brokenAtSequence, reason }` if any chained event is edited, deleted, reordered, or forged.
- AC-2.3: `/governance` (or `/timeline` integrity check) surfaces a plain-English `[ALERT]` if the runtime event log fails verification.

### US-3: Signed, Client- and Work-Scoped Operational Memory (M7)
**As a** solo lawyer handling multiple clients and matters,
**I want** Operational Memory entries to be signed and strictly scoped to a specific client or piece of work when applicable,
**So that** lessons from Client A can never leak into prompts for Client B or be silently altered in SQLite.

**Acceptance Criteria:**
- AC-3.1: Operational Memory entries support optional `clientId` and `workId` scope fields and carry an HMAC signature (`purpose: "operational-memory", version: 1`).
- AC-3.2: Tampered memory entries (whose signature fails verification) are excluded fail-closed from Worker prompt injection and flagged in inspection views.
- AC-3.3: Querying eligible memory for a Task with `(enterpriseId, functionId, clientId, workId)` enforces strict isolation:
  - Entries tagged with `workId` are returned **only** for matching `workId`.
  - Entries tagged with `clientId` (and no `workId`) are returned **only** for matching `clientId`.
  - Unscoped enterprise/function entries never include client- or work-scoped entries.

### US-4: DNS-Pinned Outbound HTTP & Streaming Web Search Cap (M8)
**As a** security-conscious operator,
**I want** outbound HTTP connections to pin the validated IP address, loopback HTTP to follow strict safety refusals, and web search to cap bytes while streaming,
**So that** DNS rebinding, accidental production loopback access, and oversized search responses cannot bypass Arturo's network boundaries.

**Acceptance Criteria:**
- AC-4.1: `httpCapabilityAdapter.ts` resolves host DNS once, validates every returned IP against private/link-local/loopback/metadata ranges, and passes a custom `lookup` pinning the validated IP directly into `https.request`/`http.request` (preserving SNI `servername` and original `Host` header).
- AC-4.2: Loopback HTTP (`ARTURO_HTTP_ALLOW_LOOPBACK=true`) is refused fail-closed when `NODE_ENV=production`, when off-terminal sign-off is enabled, or when any locked, no-AI, or law-practice work exists (matching `workerSandboxPolicy.ts`).
- AC-4.3: `webSearch.ts` reads response bodies incrementally via streaming chunks and immediately aborts and rejects once bytes exceed `MAX_WEB_SEARCH_RESPONSE_BYTES` (never calling unbounded `response.text()` first).

### US-5: Safe Local Backup & Recovery (Item 9)
**As a** solo professional,
**I want** a clear, tested way to back up and verify my Arturo database and keys in plain English,
**So that** I can recover my signed records safely if my computer fails or I move machines.

**Acceptance Criteria:**
- AC-5.1: `docs/BACKUP_AND_RECOVERY.md` documents in plain (~12-year-old) English what to back up, how to back up safely without corrupting SQLite, how to restore, and how to verify integrity after restore.
- AC-5.2: A `createVerifiedBackup()` helper (exposed via `npm run backup` in `cli/`) creates a consistent SQLite snapshot using `better-sqlite3`'s `.backup()`, writes a SHA-256 manifest, and verifies audit-chain integrity before reporting success.

### US-6: Modular Command Handlers & Fast Scenario Smoke Test (Items 15 & 17)
**As a** contributor,
**I want** `uiCommandHandlers.ts` split into smaller cohesive modules and a fast deterministic scenario smoke test,
**So that** changes are easier to review and regressions are caught quickly without waiting 7 minutes.

**Acceptance Criteria:**
- AC-6.1: Extract `/signoff` + `/resume` handlers and `/me` account summary handler out of `uiCommandHandlers.ts` into dedicated modules (`uiSignOffResumeHandlers.ts`, `uiAccountHandlers.ts`) while re-exporting all existing public symbols from `uiCommandHandlers.ts`.
- AC-6.2: Add `cli/src/scenarios/scenarioSmoke.test.ts` verifying core solo-practice + safety-stop flows deterministically in under 5 seconds with zero live LLM calls.
- AC-6.3: Add a non-gating `test:coverage` script in `cli/package.json` for baseline visibility.

---

## 5. Non-Functional Requirements

- **Security & Cryptographic Hygiene:** All new signatures use domain-separated canonical JSON (`purpose` + `version`), `crypto.timingSafeEqual` for MAC comparison, `node:crypto` Ed25519 + scrypt + AES-256-GCM (zero new third-party crypto packages), and fail-closed behaviour on missing/invalid signatures.
- **Backward Compatibility:** Existing pre-v0.6 SQLite databases, legacy approval chains, legacy runtime events, and legacy memory entries must load cleanly without crashing; tampering with any newly signed/chained record must fail closed.
- **Usability (Plain-Language Rule):** Every user-facing status, alert, help line, and doc explanation adheres to ~12-year-old plain English, action-first layout, and `NO_COLOR=1` text-only alert markers (`[ALERT]`, `[NOTE]`).
- **Performance & Reliability:** Fast fake-model scenario smoke suite completes in <5 seconds; `tsc --noEmit`, `tsc -p tsconfig.build.json` (0 tests in `dist/`), and all 480+ Vitest files remain green.

---

## 6. Open Questions / Future Considerations

1. **OS Keychain / Hardware Passkey Signing (Post-v0.6):** Once local password-encrypted Ed25519 keys are proven in `v0.6`, a future release can optionally store private keys in macOS Keychain / Windows Credential Manager or bind WebAuthn assertions directly to approval payloads.
2. **Full `uiCommandHandlers.ts` Decomposition:** This release establishes the extraction pattern with 2 cohesive domains; remaining domains (e.g., `/task`, `/function`, `/work`, `/governance`) can be extracted incrementally in follow-up PRs without risking giant merge conflicts.
3. **Parallel Vitest Execution:** Isolating per-file SQLite temp directories across all 480 tests is a larger refactor best done incrementally after profiling the 4 slowest test files.

# Quality Assurance Report — Arturo v0.6 Depth & Trust Hardening (Days 61–90)

**Date:** 15 December 2026
**Author:** Senior QA Engineer (Team Lead Pipeline — Stage 5)
**Inputs Evaluated:** `docs/pipeline/01-BRD.md`, `docs/pipeline/02-UX-SPEC.md`, `docs/pipeline/03-CODE-REVIEW.md`, and all Stage 3 + Stage 4 remediation code on branch `v0.6-depth-hardening`.

---

## 1. Analysis

### Automated Verification Summary (Measured on `v0.6-depth-hardening`)
- **TypeScript typecheck (`tsc --noEmit`):** Passed (`0` errors).
- **Production build (`tsc -p tsconfig.build.json`):** Passed (`0` errors; `0` `*.test.*` files in `dist/`).
- **Package contents (`npm pack --dry-run`):** `626` files (`1.3 MB` tarball, `4.8 MB` unpacked), `dist/ui/lineInterface.js` entrypoint, zero test or secret files packaged.
- **Targeted Stage 3 & Stage 4 regression suites (Vitest, single-threaded forks):** **22/22 test files passed, 157/157 tests passed** in `13.29s` (including the deterministic end-to-end `scenarioSmoke.test.ts` running in `316 ms` with zero live LLM calls).
- **Email intake & outbound bridge tests (`npm run test:bridges`):** **7/7 passed** in `136.8 ms`.

### Residual Risks, Logical Gaps & Bottlenecks
1. **No interactive terminal slash command yet for personal key enrolment/rotation/unlock:** The core Ed25519 key lifecycle (`enrollPersonSigningKey`, `rotatePersonSigningKey`, `revokePersonSigningKey`, `unlockPersonSigningKey`), `/me` status rendering, `/sign-out` eviction, and approval-gate enforcement are all implemented and tested, but a solo operator at the terminal does not yet have a guided `/my-key` slash command to enrol or unlock their key interactively during a live session.
2. **Trailing-event truncation on local filesystem:** Hash chaining and HMAC signing detect any edit, deletion, reordering, or mid-chain stripping inside `runtime-events.json`, and `/governance` now raises `[ALERT]` if any unsigned events exist. However, an attacker with local filesystem write access who truncates the last *N* lines of `runtime-events.json` cleanly still leaves a valid prefix unless the latest event hash is anchored externally (consistent with the single-tenant host trust boundary in `THREAT_MODEL.md`).
3. **`npm run test:coverage` provider dependency:** Adding `--coverage` to `cli/package.json` wires the script cleanly, but Vitest requires `@vitest/coverage-v8` (or `@vitest/coverage-istanbul`) to be installed before running `npm run test:coverage` in an offline environment.
4. **Synchronous verification scaling on large logs:** `/governance` and `createVerifiedBackup` verify the entire runtime event log and Operational Memory store synchronously on the main thread; acceptable for local solo-practice workspaces, but worth incremental verification or caching if logs grow to tens of thousands of events.

---

## 2. Test Cases

### A. Happy Path (Positive Testing)
1. **HP-01 — Personal Ed25519 Enrolment, Co-Signing & Rotation (`personSigningKeys.test.ts`, `scenarioSmoke.test.ts`):**
   - Enrol a personal Ed25519 key with a strong password -> confirm `keyId` format `key-<12-hex>`, `scryptParams` (`N: 32768`), `aadBound: true`, and `/me` shows `Active (<keyId>, enrolled <YYYY-MM-DD>)`.
   - Approve a governed Task -> confirm decision carries `personalKeyId` + `personalSignature` and `resolveApprovalGate` returns `"approved"`.
   - Rotate the key -> confirm old key becomes `"retired"` and the earlier approval still resolves `"approved"`.
2. **HP-02 — Hash-Chained Runtime Event Log (`runtimeEventStore.test.ts`, `runtimeEventLog.test.ts`):**
   - Append 3 events -> confirm `e1.prevHash === "genesis"`, `e2.prevHash === e1.eventHash`, `e3.prevHash === e2.eventHash`, and `verifyRuntimeEventStoreIntegrity()` returns `{ ok: true, chainedCount: 3, legacyCount: 0 }`.
   - Confirm `/governance` displays `Audit log:         Verified (3 chained events)`.
3. **HP-03 — Signed, Client/Work-Scoped Operational Memory (`operationalMemoryStore.test.ts`, `uiMemoryEntries.test.ts`):**
   - Store practice-wide, Client A, and Work A1 entries -> confirm Client A / Work A1 receives all 3, Client A (other work) receives practice-wide + Client A only, and Client B / unscoped tasks receive practice-wide only.
4. **HP-04 — DNS Pinning & Governed HTTP / Web Search (`httpCapabilityAdapter.test.ts`, `webSearch.test.ts`):**
   - Resolve `https://example.com/api` returning public IP `93.184.216.34` (or public IPv4-mapped `::ffff:93.184.216.34`) -> confirm pinned address returned and allowed.
   - Allow `http://localhost` ONLY when `ARTURO_HTTP_ALLOW_LOOPBACK=true` and all dev-safety facts are clean.
5. **HP-05 — Online SQLite Backup & Manifest Verification (`verifiedBackup.test.ts`):**
   - Run `createVerifiedBackup()` -> confirm SQLite `PRAGMA quick_check` passes, `backup-manifest.json` carries a valid 64-hex HMAC signature, `verifyBackupManifest()` returns `{ ok: true }`, and `formatBackupReceipt()` prints the 3-line plain-English receipt.
6. **HP-06 — End-to-End Solo-Practice Smoke (`scenarioSmoke.test.ts`):**
   - Execute full H1 + H2 + H3 + H4 + M7 + backup flow deterministically in `<5s` with `0` live LLM calls.

### B. Negative Testing
7. **NEG-01 — Personal Key Wrong Password, Revocation & Non-Owner Refusal (`personSigningKeys.test.ts`):**
   - Unlock with wrong password -> returns `{ ok: false }`.
   - Revoke active key -> signing returns `undefined`, verification fails closed, `/me` displays `[ALERT]`.
   - Non-owner attempts enrolment or revocation when business sign-in is enabled -> refused fail-closed.
8. **NEG-02 — Personal Key Downgrade Stripping & Cross-Enterprise Reuse (`personSigningKeys.test.ts`):**
   - Lock an enrolled person's key and call `approveJobInChain` -> throws locked-key refusal.
   - Forge an HMAC-only approval decision using `APPROVAL_SIGNING_SECRET` with `personalKeyId`/`personalSignature` omitted after enrolment -> `resolveApprovalGate` returns `"rejected"`.
   - Verify an `enterprise-1` personal signature against `enterprise-2` -> returns `{ ok: false }`.
9. **NEG-03 — Operational Memory Tamper & Signature Stripping (`operationalMemoryStore.test.ts`):**
   - Alter `content` of a signed memory row -> excluded from prompts; `countTamperedOperationalMemoryEntries()` increments.
   - Strip `integritySignature` to `undefined` and alter `content` -> excluded fail-closed (no legacy downgrade bypass); counted as unverified/tampered.
   - Query matching `workId` with wrong `clientId` -> entry excluded fail-closed.
10. **NEG-04 — Runtime Event Log Tamper, Deletion, Reordering & Non-Monotonic Sequence (`runtimeEventStore.test.ts`):**
    - Modify an event's message, delete a middle event, swap two events, or duplicate a sequence number -> `verifyRuntimeEventLogIntegrity` fails closed with `brokenAtSequence`.
11. **NEG-05 — Network SSRF, DNS Rebinding & Streaming Oversize (`httpCapabilityAdapter.test.ts`, `webSearch.test.ts`):**
    - DNS returns `["93.184.216.34", "127.0.0.1"]`, `["::ffff:127.0.0.1"]`, `["::ffff:169.254.169.254"]`, or `["::ffff:7f00:0001"]` -> rejected fail-closed.
    - Loopback HTTP with `NODE_ENV=production`, `offTerminalOn`, `lawPractice`, `hasLockedWork`, or `hasNoAiWork` -> refused fail-closed.
    - Streaming web search response exceeding byte cap -> reader cancelled immediately without draining remaining chunks; oversized `Content-Length` rejected before reading body.
12. **NEG-06 — Backup Tampering, Forged Manifest & Symlink Attack (`verifiedBackup.test.ts`):**
    - Append bytes to backed-up `worker-runtime.db` -> fails SHA-256 check.
    - Modify BOTH `worker-runtime.db` AND its `sha256` inside `backup-manifest.json` -> fails manifest HMAC verification.
    - Replace `worker-runtime.db` with a symlink to an identical file outside the folder -> rejected fail-closed as a symlink.
    - Craft a manifest with `../outside.db` -> rejected fail-closed.

### C. Extreme Edge Cases
13. **EDGE-01 — Narrow Terminal & `NO_COLOR=1` Accessibility:**
    - Every integrity/safety warning leads with explicit plain-text prefixes (`[ALERT]`, `[BLOCKED]`, `Verified`); ANSI escape sequences are stripped from task previews (`uiSignOffResumeHelpers.test.ts`) and absent from stored entries and backup receipts.
14. **EDGE-02 — Nested Review Task Circular Reference (`uiSignOffResumeHelpers.ts`):**
    - `shortSignOffTaskTitle` tracks a `seen: ReadonlySet<string>` set so circular `Review the result of <id> against...` references cannot cause infinite recursion.
15. **EDGE-03 — SQLite Reset Registry Completeness (`resetRegistry.test.ts`):**
    - New `person_signing_keys` table and `personSigningKeyRepository.ts` are registered in `resetRegistry.ts`, ensuring `/reset` wipes keys cleanly without leaving orphaned signing keys.
16. **EDGE-04 — Payload Key Reordering in Runtime Events (`runtimeEventLog.ts`):**
    - `computeRuntimeEventHash` recursively sorts nested object keys in `payload`, so JSON re-serialization with different property ordering does not produce false-positive tamper alerts.

---

## 3. Bug Reports

- **Issue Title:** No interactive terminal command yet to enrol, rotate, or unlock a personal Ed25519 signing key
- **Steps to Reproduce:**
  1. Start Arturo with `npm run ui` and sign in as the business owner.
  2. Run `/me` — observe `Personal key  Not set up — approvals use the shared computer key (tamper-checked, not personal-key signed).`
  3. Run `/help full` to look for a command to enrol or unlock a personal signing key.
- **Expected Behavior:** A guided plain-English terminal command (e.g., `/my-key` or option inside `/me`) allows the signed-in person to enrol, rotate, or unlock their personal Ed25519 signing key interactively without using a programmatic API.
- **Actual Behavior:** Personal Ed25519 key lifecycle functions exist in `cli/src/identity/personSigningKeys.ts` and are wired into `/me`, `/sign-out`, `approvalRuntime.ts`, and `approvalGate.ts`, but no interactive terminal slash command exposes enrolment/unlock directly to end users yet.
- **Severity/Priority:** Medium (non-blocking for v0.6 runtime foundation; recommended next UX follow-up)

- **Issue Title:** `npm run test:coverage` requires `@vitest/coverage-v8` package to be installed
- **Steps to Reproduce:**
  1. From `cli/`, run `npm run test:coverage` in an environment where `@vitest/coverage-v8` is not installed.
- **Expected Behavior:** Vitest runs the suite and outputs a coverage report immediately without prompting to install a missing coverage provider.
- **Actual Behavior:** `cli/package.json` defines `test:coverage` with `--coverage`, while `devDependencies` does not yet include `@vitest/coverage-v8` (zero-new-dependency constraint was maintained during v0.6 implementation).
- **Severity/Priority:** Low

- **Issue Title:** Silent tail truncation of `runtime-events.json` cannot be detected without an external hash anchor
- **Steps to Reproduce:**
  1. Append 5 chained events to `runtime-events.json`.
  2. With local filesystem write access, delete the last 2 events from the end of the JSON array and decrement `nextSequence`.
  3. Run `verifyRuntimeEventStoreIntegrity()`.
- **Expected Behavior:** Ideally, deletion of trailing events would be detected.
- **Actual Behavior:** Because the remaining prefix `[1, 2, 3]` is internally consistent and signed, `verifyRuntimeEventStoreIntegrity()` returns `{ ok: true, chainedCount: 3, legacyCount: 0 }`. This is an inherent limitation of local-only files without an external/remote append-only anchor (documented in `THREAT_MODEL.md`).
- **Severity/Priority:** Low (architectural trust-boundary note)

---

## 4. Recommendations

1. **Add guided `/my-key` (or `/me key`) terminal menu in v0.6.1:** Wire `enrollPersonSigningKey`, `unlockPersonSigningKey`, `rotatePersonSigningKey`, and `revokePersonSigningKey` behind a guided 2-step hidden-password prompt so solo practitioners can enable personal Ed25519 co-signing from `/me` with zero crypto jargon, and automatically prompt to unlock on `/sign-in` when a personal key is enrolled.
2. **Add `@vitest/coverage-v8` in a dedicated dependency PR:** Once `v0.6-depth-hardening` is merged, add `@vitest/coverage-v8` matching Vitest `1.6.x` so `npm run test:coverage` runs out of the box locally and in CI.
3. **Continue modularizing `uiCommandHandlers.ts` incrementally:** Follow the pattern established by `uiSignOffResumeHelpers.ts` to extract the remaining large self-contained clusters (e.g., `/task`, `/function`, `/governance` menus) into focused modules with co-located unit tests.
4. **Update `THREAT_MODEL.md` on release:** Note the newly closed gaps (personal Ed25519 key co-signing + downgrade defense, hash-chained/signed runtime event log, signed client/work-isolated Operational Memory, IPv4-mapped IPv6 + DNS pinning, HMAC-signed SQLite backups) alongside the remaining documented local-host limits (tail truncation without external anchor, unsandboxed in-process workers).

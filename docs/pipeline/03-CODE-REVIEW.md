# Code & Security Review Report (`03-CODE-REVIEW`)

**Branch:** `owner-recovery-code`  
**Specs Audited Against:** `docs/pipeline/01-BRD.md`, `docs/pipeline/02-UX-SPEC.md`, `THREAT_MODEL.md` (items 4 & 36), `AGENTS.md`  
**Verdict:** **APPROVED WITH MINOR REVISIONS** (2 Major edge-case fixes + 3 Minor alignment fixes recommended before final QA sign-off; zero Critical vulnerabilities found).

---

## 1. Executive Summary

Stage 3 cleanly resolved all 8 original security/atomicity defects on `owner-recovery-code` and implemented the full CLI UX & WCAG accessibility specification (`uiPromptState.ts`, prompt badges, Tab completion, masked empty-Enter reprompts, progressive `/help`, `"Go-ahead approvals:"` wording, static reduced-motion activity indicator, and removal of stale `"company page"` copy).

An independent, line-by-line audit of the trust-boundary surfaces (`cli/src/identity/`, `cli/src/setup/`, `cli/src/reset/`, `cli/src/runtime/`, `cli/src/ui/`) found **0 Critical** issues, **2 Major** edge-case hardening items, and **3 Minor** spec-alignment improvements.

---

## 2. Findings by Severity

### Critical
*None.*

---

### Major

#### M-1: Owner handover does not fail closed if old recovery-code revocation's outside audit write fails
- **Location:** `cli/src/identity/ownerRecoveryCode.ts:434-437`, `cli/src/identity/ownerChange.ts:264-289`, `cli/src/identity/ownerRecoveryHooks.ts:11,33-40`
- **Issue:** `revokeOwnerRecoveryCode` now returns `Refusal | undefined` when `writeRecoveryRecord("revoked", ...)` refuses, preventing silent database mutation without an outside record. However, `revokeOwnerRecoveryOnOwnerChange` still returns `void` and discards that refusal. Inside `completeOwnerChange`, `applyOwnerChange` invokes `runOwnerRecoveryRevokeOnOwnerChange(...)`; if `ownerRecoveryRecordDirectory()` is unwritable (e.g., broken subdirectory permissions) while `ownerChangeRecordDirectory()` succeeds, the handover commits with the previous owner's recovery code still live in `owner_recovery_codes`.
- **Fix:** Return `Refusal | undefined` from `revokeOwnerRecoveryOnOwnerChange` / `runOwnerRecoveryRevokeOnOwnerChange`, check it inside `applyOwnerChange`, and throw `RefusalRollback` inside `completeOwnerChange`'s transaction so a handover can never commit with the prior owner's recovery code still live.

#### M-2: `ESC` does not cancel masked recovery/handover/decision prompts, and `"cancel"` is rejected on them
- **Location:** `cli/src/ui/uiOwnerSignIn.ts:69-72,140-200`, `cli/src/ui/lineInterface.ts:978`
- **Issue:** `lineInterface.ts:978` triggers `ESC` cancellation only when `isGuidedFlowOpen()` is `true`. `isGuidedFlowOpen()` calls `isResetFlowOpen()` → `isOwnerSignInOpen()`, which checks `pending` and `passwordPending` but omits `decisionPassword`, `handoverPassword`, `recoveryCodePending`, and `recoveryCompletePending`. Additionally, when `ESC` dispatches `routeUiLine("cancel")`, `answerDecisionOrHandoverPassword` checks only `/^q$/i` rather than `QUIT_WORDS` (`q`, `quit`, `cancel`), so `ESC` and typing `cancel` fail to exit those prompts.
- **Fix:** Include active decision/handover/recovery secret prompts in `isOwnerSignInOpen` (or `isGuidedFlowOpen`) and match `QUIT_WORDS` (`q`, `quit`, `cancel`) inside `answerDecisionOrHandoverPassword`.

---

### Minor

#### m-1: Lockout outside-audit record failure is silently ignored
- **Location:** `cli/src/identity/ownerRecoveryCode.ts:467`
- **Issue:** When 5 wrong recovery codes trigger the 24-hour lockout in `checkOwnerRecoveryCode`, `writeRecoveryRecord("locked", ...)` discards its return value. Per `01-BRD.md` Section 3, lockout record failures should be handled explicitly. (The lockout in SQLite must still remain enforced fail-closed — a disk failure must never disable brute-force lockout.)
- **Fix:** Capture `const lockedWritten = writeRecoveryRecord("locked", ...)` and, if refused, log an authority warning and emit a `broadcastEvent("identity.owner-recovery", "warn", ...)` noting that the outside lockout file could not be written while the lockout itself remains active.

#### m-2: Spec-alignment gaps in Tab completion (`/governance`) and `/overview` welcome text
- **Location:** `cli/src/ui/uiPromptState.ts:39-70`, `cli/src/ui/uiOverviewEntries.ts:46`
- **Issue:**
  1. `01-BRD.md` US-3 Acceptance Criterion 2 explicitly lists `/governance` among first-level subcommand completions, but `UI_SUBCOMMAND_COMPLETIONS` omits `"/governance": ["policy"]`.
  2. `01-BRD.md` US-1 requires the empty-state startup hint and `/overview` to align on one consistent starting recommendation. `lineInterface.ts:256` recommends `/setup (or /enterprise)`, while `uiOverviewEntries.ts:46` still lists only `/enterprise`.
- **Fix:** Add `"/governance": ["policy"]` to `UI_SUBCOMMAND_COMPLETIONS` (with test coverage in `uiPromptState.test.ts`), and align `uiOverviewEntries.ts:46` to `/setup` (mentioning `/enterprise` as alias if needed for existing tests).

#### m-3: Silent restart on blank confirmation in `/setup` password step
- **Location:** `cli/src/setup/setupFlow.ts:475-479`
- **Issue:** In `stage === "owner-password-again"`, pressing empty `Enter` falls into `trimmed !== state.password` and silently restarts `askOwnerPassword(...)` without telling the operator why.
- **Fix:** When `!trimmed` in `owner-password-again`, re-ask for the confirmation password with a brief note (`"Type the same password again to confirm, or type b to go back."`), and when passwords differ, note `"Those passwords did not match."` before re-asking.

---

## 3. Security & Trust-Boundary Checklist (Verified Passing)

| Control / Invariant | Status | Evidence |
|---|---|---|
| No plaintext recovery code or password in SQLite, authority log, Events, or outside audit records | **PASS** | Salted 64-byte `scrypt` hash in `ownerRecoveryCode.ts`; masked input & history scrub in `lineInterface.ts:859,998`; verified by `ownerRecoveryCode.test.ts` |
| Unbiased cryptographic random generation | **PASS** | `crypto.randomInt(0, ALPHABET.length)` in `ownerRecoveryCode.ts:160` and `companySignIn.ts:387` |
| Constant-time signature & hash comparisons | **PASS** | `crypto.timingSafeEqual` in `ownerAuditRecord.ts:39` and `ownerRecoveryCode.ts:224` |
| Non-blocking recovery verification | **PASS** | `hashCodeAsync` (`util.promisify(crypto.scrypt)`) used in `checkOwnerRecoveryCode` |
| Path-traversal defense on outside audit records | **PASS** | `sanitizedRecordSegment` strips `.` and separators; `resolvedFile.startsWith(resolvedDir + path.sep)` enforced before `writePrivateFileAtomic` + read-back check (`ownerAuditRecord.ts:54-113`) |
| Atomicity on recovery completion, code rotation, password setup, and `/setup` owner creation | **PASS** | Pre-flight outside folder checks + `runtimeDb.transaction` rollback sentinels across `ownerRecoveryCode.ts`, `companySignIn.ts`, `setupFlow.ts` (including in-memory `removeWorker` rollback) |
| Fail-closed late-binding hooks | **PASS** | `ownerRecoveryHooks.ts` lazy-loads `./ownerRecoveryCode` and throws if still unregistered |
| Bidirectional conflict check (`owner_changes` ↔ `owner_recoveries`) | **PASS** | `requestOwnerChange` (`ownerChange.ts:196-198`) and `requestOwnerRecovery` (`ownerRecoveryCode.ts:595-600`) both refuse on `"waiting"` or `"unverified"` |
| Live clock in interactive `/owner-change` callbacks | **PASS** | `runOwnerChangeCommand(args, now?: number)` forwards `now` only when explicitly injected (`ownerChangeCommand.ts:42-103`) |
| Fixed security constants (no env/flag bypass) | **PASS** | `OWNER_RECOVERY_MAX_GUESSES = 5`, `OWNER_RECOVERY_LOCKOUT_HOURS = 24`, `OWNER_CHANGE_LOOSENING_HOURS = 12` in `chainLimits.ts` |
| Bot-mode isolation on recovery | **PASS** | `botRefusal()` fails closed at entry of `requestOwnerRecovery` and `completeOwnerRecovery` |
| WCAG 2.2.2 / 4.1.3 static activity mode | **PASS** | `shouldUseStaticActivityMode` honors `NO_COLOR`, `ARTURO_REDUCED_MOTION=1|true`, `TERM=dumb` (`uiActivityIndicator.ts:124-137`) |
| Zero stale `"company page"` user-facing copy | **PASS** | Removed across `uiCommandHelp.ts`, `uiCommandLongHelp.ts`, `uiWebSearchEntries.ts`, `webSearchSwitch.ts`; guarded by `uiHelpEntries.test.ts` and `uiOwnerPassword.test.ts` |

---

## 4. Recommended Next Step

Apply the 5 small fixes above (**M-1**, **M-2**, **m-1**, **m-2**, **m-3**), re-run `tsc --noEmit` and affected tests, then advance to **Stage 5: QA Verification** (`docs/pipeline/04-QA-REPORT.md`).

```markdown
# Code Review Report — Stage 4 (Scenario 053: Southern Cross Claims & Fleet-Scale Terminal UX)

**Reviewed Files:**
- `cli/src/ui/uiWorkerEntries.ts`
- `cli/src/ui/uiOverviewEntries.ts`
- `cli/src/ui/uiCommandHandlers.ts`
- `cli/src/ui/uiCommandHelp.ts`
- `cli/src/ui/uiPromptState.ts`
- `cli/src/scenarios/claimsFleetSeed.ts`
- `cli/src/scenarios/claimsFleetScenario.ts`
- `cli/src/scenarios/runClaimsFleetScenario.ts`
- `cli/src/scenarios/tryClaimsFleet.ts`
- `cli/src/ui/uiWorkerFleetSummary.test.ts`
- `cli/src/scenarios/claimsFleetScenario.test.ts`
- `cli/package.json`

---

## Findings

- **Line/Function:** `cli/src/ui/uiOverviewEntries.ts:128-144` (`createUiOverviewEntries`)
- **Severity:** High
- **Category:** Security Vulnerabilities
- **Explanation:** `trippedOversight` includes both legitimately tripped breakers (`item.state.tripped`) and rules that failed HMAC verification (`!item.verified`). When `!item.verified`, the `Next move` block reads `rule.auditAssignee` and `rule.setBy` directly from the unverified/tampered SQLite JSON payload and interpolates it into a suggested CLI recovery command (`--as "${firstAssignee}"`). Worse, it labels a tampered rule identically to a normal tripped circuit breaker and suggests `--reset-circuit-breaker`, which does not re-sign a corrupted oversight rule and trusts untrusted tampered fields.

- **Line/Function:** `cli/src/ui/uiOverviewEntries.ts:40-43` (`createUiOverviewEntries`) and `cli/src/ui/uiWorkerEntries.ts:249-252` (`formatFleetWorkerSummary`)
- **Severity:** Medium
- **Category:** Maintainability
- **Explanation:** Both functions compute the human-to-AI oversight ratio via `1:${Math.round(aiWorkers / humanWorkers)}`. Whenever `aiWorkers < humanWorkers / 2` (for example, 3 humans and 1 AI worker), `Math.round(1 / 3)` evaluates to `0` and displays a misleading `1:0 ratio`. In addition, the human/AI counting and ratio formatting logic is duplicated across both files.

- **Line/Function:** `cli/src/scenarios/claimsFleetSeed.ts:197-209` (`resetClaimsFleetStores`)
- **Severity:** Medium
- **Category:** Maintainability
- **Explanation:** `resetClaimsFleetStores` clears 11 stores but does not clear `organisationIdentity`, `companySignIn`, `approvalChains`, or `runtimeEvents`. Because `runClaimsFleetGovernanceScenario` calls `seedClaimsFleetEnterprise` five times in one process, orphaned identity/sign-off rows and runtime events from previous iterations accumulate in SQLite across runs instead of resetting cleanly.

- **Line/Function:** `cli/src/scenarios/claimsFleetSeed.ts:56` (`CLAIMS_FLEET_DATA_DIRECTORY`), `cli/src/scenarios/runClaimsFleetScenario.ts:17-36` (`main`), and `cli/src/scenarios/tryClaimsFleet.ts:16-26` (`main`)
- **Severity:** Medium
- **Category:** Maintainability
- **Explanation:** `CLAIMS_FLEET_DATA_DIRECTORY` is exported from `claimsFleetSeed.ts` but never imported anywhere (dead export), while `runClaimsFleetScenario.ts` and `tryClaimsFleet.ts` duplicate `CLI_DIR`, `SANDBOX_DIR`, directory recreation, and the four `process.env` sandbox-isolation assignments verbatim.

- **Line/Function:** `cli/src/scenarios/claimsFleetScenario.ts:121-571` (`runClaimsFleetGovernanceScenario`)
- **Severity:** Medium
- **Category:** Testability
- **Explanation:** `runClaimsFleetGovernanceScenario` is a 450-line monolithic function that couples topology checks, steady-state simulation, and all five stress tests into a single body with repeated pass-on/verdict boilerplate and unexplained magic numbers (`0.05`, `0.01`, `0.99`, `0.5`, `30`, `424242`, `1_700_600_000_000`). Individual stress tests cannot be unit-tested or reused independently without running the full ~12-second sequence.

- **Line/Function:** `cli/src/scenarios/claimsFleetSeed.ts:464` (`seedInspectableClaimsFleetSnapshot` docblock)
- **Severity:** Medium
- **Category:** Documentation & Comments
- **Explanation:** The docblock states the function seeds "20 completed steady-state claim tasks across Intake, Assessment, Correspondence", which contradicts the implementation at lines 485-488 where the 20 steady-state tasks run only on `intake` and `correspondence` (with `assessment` running only the 3 rejected drift tasks at lines 517-539).

- **Line/Function:** `cli/src/ui/uiWorkerEntries.ts:193-201` (`formatChapterWorkerItem`), `cli/src/scenarios/claimsFleetSeed.ts:223-227, 385-391, 417-422, 470-474`, and `cli/src/scenarios/claimsFleetScenario.ts:121-124, 580-583`
- **Severity:** Medium
- **Category:** Documentation & Comments
- **Explanation:** `formatChapterWorkerItem`'s JSDoc omits the newly added `activeJobCount` parameter, making its doc header incomplete. Exported functions in `claimsFleetSeed.ts` and `claimsFleetScenario.ts` omit parameter, return, and `SIDE EFFECT` annotations (SQLite writes, temp file creation/deletion) despite the repository's JSDoc convention used across `uiWorkerEntries.ts` and `oversightGovernance.ts`.

- **Line/Function:** `cli/src/scenarios/claimsFleetScenario.ts:151-194, 325-353, 406-430` (`runClaimsFleetGovernanceScenario`)
- **Severity:** Low
- **Category:** Performance & Efficiency
- **Explanation:** Executing ~420 Tasks through `createClaimsFleetCompletedTask` → `createTask` against 123 registered Workers takes ~12 seconds in Vitest (still within the 15-second NFR, though close to the ceiling). The cost comes from repeatedly resolving staffed Workers across 120 AI records per Task creation.

- **Line/Function:** `cli/src/ui/uiWorkerEntries.ts:157-178` (`countUiCurrentWorkerJobs`)
- **Severity:** Low
- **Category:** Maintainability
- **Explanation:** `countUiCurrentWorkerJobs` retains a duplicated inline array literal of active job statuses instead of reusing the `ACTIVE_JOB_STATUSES` set introduced at line 30.

- **Line/Function:** `cli/src/ui/uiOverviewEntries.ts:1-5`
- **Severity:** Low
- **Category:** Coding Conventions
- **Explanation:** `isWorkerAvailableForNewTask` (line 1) and `listWorkers` (line 5) are imported in two separate statements from the same module (`../control/workers`), and the file lacks a module-level header comment.
```

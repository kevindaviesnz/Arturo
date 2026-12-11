```markdown
# Stage 4 Code Review — Phase 3: Production Patch Control Plane

- **Line/Function:** `cli/src/security/patchEngineAdapters.ts:234-258` (`dispatchPatchRing`)
- **Severity:** High
- **Category:** Security Vulnerabilities
- **Explanation:** For `ring-2-prod` deployments, `dispatchPatchRing` verifies that `signedOffTaskId` exists and has `readResultSignOffStanding(job).state === "signed"`, but it never checks that the signed-off Task corresponds to the requested `cveId`, `kbId`, or Enterprise. A caller can reuse any previously signed-off Task ID from an unrelated patch or Business Function to authorize a production deployment for an arbitrary CVE and KB.

- **Line/Function:** `cli/src/security/patchEngineAdapters.ts:234-258` (`dispatchPatchRing`)
- **Severity:** High
- **Category:** Security Vulnerabilities
- **Explanation:** The human sign-off gate only executes when `input.ring === "ring-2-prod" && input.action === "deploy"`. A `rollback` action targeting `ring-2-prod` bypasses human sign-off completely without requiring either a verified human sign-off or a verified active tripped circuit breaker, allowing unapproved production mutations.

- **Line/Function:** `cli/src/security/patchEngineAdapters.ts:347-420` (`createPatchEngineProcedureHandlers`)
- **Severity:** High
- **Category:** Security Vulnerabilities
- **Explanation:** Neither `patch-ring-dispatch` nor `patch-ring-rollback` verifies that `ctx.step.capability === "execution"`. Because `executeDeterministicProcedure` authorizes Workers against the capability declared on each step, a Procedure that declares a non-execution capability (such as `monitoring` or `research`) on a `patch-ring-dispatch` step would allow a non-execution Worker to invoke live patch-engine dispatches.

- **Line/Function:** `cli/src/security/patchTuesdayFeeds.ts:244-267` (`buildCvrfProductNameMap`)
- **Severity:** Medium
- **Category:** Security Vulnerabilities
- **Explanation:** The inner `collect(node)` helper recursively traverses nested `Branch` and `FullProductName` structures from external MSRC CVRF JSON with no recursion depth limit or visited-node cap. A deeply nested external JSON payload within the 8 MiB response ceiling can exhaust the JavaScript call stack and throw a `RangeError`.

- **Line/Function:** `cli/src/runtime/taskExecutor.ts:829-860` (`executeWorkerJob`)
- **Severity:** Medium
- **Category:** Security Vulnerabilities
- **Explanation:** When executing a queued Task referencing a `deterministic` Procedure, `executeWorkerJob` does not check whether `executionJob.businessFunctionId` currently has a tripped oversight circuit breaker (`isOversightCircuitBreakerTripped`) before running `executeDeterministicProcedure`. Assuming worst-case direct execution of a previously queued Task after a telemetry circuit breaker trips (runtime caller gating context varies across entrypoints), a deterministic Procedure could still execute on a paused Function.

- **Line/Function:** `cli/src/security/patchEngineAdapters.ts:110-119` (`resolveSecretAliasForRing`)
- **Severity:** Medium
- **Category:** Security Vulnerabilities
- **Explanation:** When `ring === "ring-1-pilot"` and `scope.ring1SecretName` is omitted, `resolveSecretAliasForRing` silently falls back to `r0` (`ring-0-canary` secret alias) instead of failing closed. This weakens strict per-ring credential isolation between Canary and Pilot rings.

- **Line/Function:** `cli/src/security/patchTuesdayFeeds.ts:547-698` (`fetchLiveKevAndMsrcFeeds` and `fetchLiveKevAndMsrcCvrf`)
- **Severity:** Medium
- **Category:** Maintainability
- **Explanation:** `fetchLiveKevAndMsrcCvrf` duplicates the CISA KEV and MSRC `/cvrf/v3.0/updates` allowlisted HTTP requests, timeout clamping, error formatting, and `msrcUpdatesCount` extraction already implemented in `fetchLiveKevAndMsrcFeeds`, creating two separate code paths that can drift over time.

- **Line/Function:** `cli/src/runtime/oversightGovernance.ts:655-700` (`evaluateFunctionOversightAfterTelemetry`)
- **Severity:** Medium
- **Category:** Maintainability
- **Explanation:** Line 686 uses an unexplained magic offset (`timestamp: now + 1`) to order the telemetry event after `evaluateFunctionOversightAfterVerdict`, and the guard `if (!input.passed && evaluation.circuitBreakerTripped)` emits a new `runtime.oversight.telemetry_breaker_tripped` event on every subsequent failing probe even when the circuit breaker was already tripped prior to the call.

- **Line/Function:** `cli/src/scenarios/patchTuesdaySeed.ts:324` (`seedPatchTuesdayEnterprise`)
- **Severity:** Low
- **Category:** Documentation & Comments
- **Explanation:** The inline comment states `Publish 3 HMAC-signed deterministic Procedures (signed by CISO Kahu Wiremu)`, which is stale and contradicts the implementation that now publishes 8 HMAC-signed deterministic Procedures across Phase 2 and Phase 3.

- **Line/Function:** `cli/src/security/patchTuesdayFeeds.ts:244` (`buildCvrfProductNameMap`) and `cli/src/security/patchEngineAdapters.ts:90, 122, 127` (`resolveSecretAliasForRing`, `redactSecretValue`, `buildEngineEndpointAndPayload`)
- **Severity:** Low
- **Category:** Documentation & Comments
- **Explanation:** These security-relevant internal helpers omit explanatory comments for non-obvious invariants, including the 4-character minimum redaction threshold in `redactSecretValue`, the `parsedBase.origin` stripping of path/query/credentials in `buildEngineEndpointAndPayload`, and the `ProductTree` recursive mapping behavior in `buildCvrfProductNameMap`.
```

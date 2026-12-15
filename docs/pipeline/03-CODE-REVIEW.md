```markdown
# Code Review & Security Audit — Arturo v0.6 Depth & Trust Hardening

- **Line/Function:** `cli/src/runtime/approvalGate.ts:103-116` (`verifyApprovalChainIntegrity`) & `cli/src/identity/personSigningKeys.ts:435-467` (`verifyPersonalKeySignature`)
- **Severity:** High
- **Category:** Security Vulnerabilities
- **Explanation:** Personal Ed25519 co-signature verification is conditional on `decision.personalKeyId !== undefined || decision.personalSignature !== undefined`. If a person has an active personal Ed25519 signing key enrolled, an attacker who obtains the shared local `APPROVAL_SIGNING_SECRET` can downgrade and forge an approval under that person's name simply by omitting both personal-signature fields. In addition, `verifyPersonalKeySignature` does not verify `expectedEnterpriseId`, allowing a key enrolled in one local Enterprise to verify against another Enterprise that shares a person's name.

- **Line/Function:** `cli/src/memory/operationalMemory.ts:50-64` (`verifyOperationalMemoryIntegrity`) & `cli/src/memory/operationalMemoryStore.ts:50-59` (`isOperationalMemoryEligibleForExecution`)
- **Severity:** High
- **Category:** Security Vulnerabilities
- **Explanation:** When `entry.integritySignature` is `undefined`, `verifyOperationalMemoryIntegrity` returns `"legacy"`, and `isOperationalMemoryEligibleForExecution` only rejects `"tampered"`. An attacker with write access to SQLite can strip `integrity_signature` (setting it to `NULL`) while modifying `content` on any `manual` or `verified:` entry, bypassing HMAC tamper detection and injecting altered instructions into AI prompts.

- **Line/Function:** `cli/src/memory/operationalMemory.ts:72-83` (`isOperationalMemoryScopedForContext`)
- **Severity:** High
- **Category:** Security Vulnerabilities
- **Explanation:** The `if (entry.workId !== undefined)` branch returns immediately after comparing `context.workId === entry.workId` without also checking `entry.clientId`. If a memory entry carries both `workId` and `clientId` and a caller supplies a matching `workId` under a different or absent `clientId`, the `clientId` boundary check is skipped.

- **Line/Function:** `cli/src/integrations/httpCapabilityAdapter.ts:216-226` (`isBlockedIpAddress`)
- **Severity:** High
- **Category:** Security Vulnerabilities
- **Explanation:** The IPv6 branch does not inspect IPv4-mapped IPv6 addresses (such as `::ffff:127.0.0.1`, `::ffff:169.254.169.254`, or `::ffff:10.0.0.1`). Because `net.isIP()` classifies those literals as IPv6 (`6`) and they do not match `::`, `::1`, `fc*`, `fd*`, `fe[89ab]*`, or `ff*`, `isBlockedIpAddress` returns `false`, enabling an SSRF bypass when a DNS resolver or dual-stack target returns an IPv4-mapped private IPv6 address.

- **Line/Function:** `cli/src/integrations/httpCapabilityAdapter.ts:368-371` (`createPinnedFetchFunction`)
- **Severity:** High
- **Category:** Security Vulnerabilities
- **Explanation:** Request headers are constructed as `{ host: parsed.host, ...(options.headers ?? {}) }`. Because `options.headers` is spread after `host`, any caller-supplied `host` or `Host` header overrides the validated `parsed.host`, weakening host-header pinning against virtual-host confusion.

- **Line/Function:** `cli/src/runtime/runtimeEventLog.ts:138-156` (`verifyRuntimeEventLogIntegrity`)
- **Severity:** High
- **Category:** Security Vulnerabilities
- **Explanation:** Leading events without `prevHash`, `eventHash`, and `signature` are unconditionally tolerated as legacy events. An attacker with write access to `runtime-events.json` can strip the chain fields from the entire file (or a leading prefix) and rewrite those events, and `verifyRuntimeEventLogIntegrity` will still return `{ ok: true }`. Additionally, the function does not validate strictly monotonic `sequence` numbers or detect silent truncation of trailing events (which requires an external anchor; severity classified under worst-case local-file tampering assumptions).

- **Line/Function:** `cli/src/storage/verifiedBackup.ts:173-290` (`createVerifiedBackup` & `verifyBackupManifest`)
- **Severity:** Medium
- **Category:** Security Vulnerabilities
- **Explanation:** `backup-manifest.json` records per-file SHA-256 hashes but is not itself HMAC-signed, so integrity verification protects against accidental file corruption rather than an attacker who modifies both the database file and `backup-manifest.json`. Furthermore, `verifyBackupManifest` uses `fs.existsSync` (which follows symlinks inside the backup folder) instead of rejecting symlinks via `lstatSync`, and returns `ok: true` even when the manifest itself recorded `integrity.auditChainOk === false` or `integrity.tamperedMemoryCount > 0`.

- **Line/Function:** `cli/src/identity/personSigningKeys.ts:148-187` (`deriveWrappingKey`, `encryptPrivateKeyPem`, `decryptPrivateKeyPem`)
- **Severity:** Medium
- **Category:** Security Vulnerabilities
- **Explanation:** Three cryptographic hygiene gaps exist in private-key wrapping: (1) `scryptSync` uses `N: 16384`, which is below current OWASP recommendations for password-based key wrapping; (2) KDF cost parameters (`N`, `r`, `p`) are hardcoded rather than stored in `EncryptedPrivateKeyEnvelope`, making future cost upgrades break decryption of existing keys; and (3) AES-256-GCM encryption does not set Additional Authenticated Data (AAD) binding the ciphertext to `keyId`, `enterpriseId`, and `personName`.

- **Line/Function:** `cli/src/identity/personSigningKeys.ts:284` (`enrollPersonSigningKey`) & `cli/src/storage/personSigningKeyRepository.ts:17` (`savePersonSigningKeyRow`)
- **Severity:** Medium
- **Category:** Security Vulnerabilities
- **Explanation:** `keyId` uses only 4 random bytes (32 bits of entropy) and `savePersonSigningKeyRow` executes `INSERT OR REPLACE`. On collision (or crafted reuse), an existing signing key row would be silently overwritten without checking uniqueness.

- **Line/Function:** `cli/src/integrations/httpCapabilityAdapter.ts:391-411` (`createPinnedFetchFunction`)
- **Severity:** Medium
- **Category:** Maintainability
- **Explanation:** `createPinnedFetchFunction` eagerly converts the Node `IncomingMessage` stream with `Readable.toWeb(res)` while also exposing a `text()` helper that iterates `for await (const chunk of res)`. Converting `res` to a Web `ReadableStream` puts the underlying Node stream into web-stream consumption mode, so any caller that invokes `response.text()` instead of consuming `response.body` risks stream-consumption conflicts or truncated reads.

- **Line/Function:** `cli/src/integrations/webSearch.ts:81-109` (`readBoundedWebSearchBody`)
- **Severity:** Low
- **Category:** Maintainability
- **Explanation:** The thrown error message hardcodes `"the 2 MiB limit"` even though `limitBytes` is a configurable parameter (`limitBytes: number = MAX_WEB_SEARCH_RESPONSE_BYTES`). When callers or tests supply a different byte limit, the reported error message contradicts the enforced limit.

- **Line/Function:** `cli/src/runtime/runtimeEventLog.ts:99-111` (`computeRuntimeEventHash`)
- **Severity:** Low
- **Category:** Maintainability
- **Explanation:** `JSON.stringify` is invoked directly on `record.payload` without recursively canonicalizing nested object key ordering. Any future re-serialization that alters key order inside `payload` will break hash-chain verification on legitimate events.

- **Line/Function:** `cli/src/memory/operationalMemoryStore.ts:43-47` (`countTamperedOperationalMemoryEntries`) & `cli/src/ui/uiGovernanceSummary.ts:241-249` (`formatLiveGovernancePostureLines`)
- **Severity:** Low
- **Category:** Performance & Efficiency
- **Explanation:** Every call to `/governance` recomputes HMAC-SHA256 across all Operational Memory entries and all runtime events synchronously on the main thread. While negligible for small local workspaces, large long-lived logs or memory stores will add linear latency to `/governance` and backup calls (worst-case severity assumed for multi-thousand-event workspaces).

- **Line/Function:** `cli/src/integrations/httpCapabilityAdapter.ts:421-430` (`validateHttpCapabilityRequest`)
- **Severity:** High
- **Category:** Documentation & Comments
- **Explanation:** The JSDoc header explicitly declares `PURE: No side effects.`, which directly contradicts the implementation: line 470 calls `refuseLoopbackHttp()` (which reads `process.env` and inspects SQLite/filesystem state via `liveTrustedHostDevFacts`) and line 491 calls `getAllowedHttpHosts()` (which reads `process.env`).

- **Line/Function:** `cli/src/runtime/runtimeEventLog.ts:92-119` (`computeRuntimeEventHash`, `signRuntimeEventHash`)
- **Severity:** Medium
- **Category:** Documentation & Comments
- **Explanation:** Both newly exported cryptographic functions lack JSDoc headers describing parameters, return values, and domain-separation format, breaking consistency with every other exported function in `runtimeEventLog.ts`.

- **Line/Function:** `cli/src/storage/verifiedBackup.ts:116-123` (`createVerifiedBackup`), `cli/src/storage/verifiedBackup.ts:201-206` (`verifyBackupManifest`), `cli/src/identity/personSigningKeys.ts:207-418` (multiple exported functions)
- **Severity:** Medium
- **Category:** Documentation & Comments
- **Explanation:** Several newly exported security-sensitive functions (`createVerifiedBackup`, `verifyBackupManifest`, `enrollPersonSigningKey`, `rotatePersonSigningKey`, `revokePersonSigningKey`, `unlockPersonSigningKey`, `signPayloadWithPersonalKey`) omit explicit parameter/return/side-effect annotations (`SIDE EFFECT: Reads/writes SQLite` or filesystem) that are standard across sibling modules in `cli/src/runtime/` and `cli/src/storage/`.

- **Line/Function:** `cli/src/scenarios/scenarioSmoke.test.ts:40-260` & `cli/src/identity/personSigningKeys.test.ts`
- **Severity:** Low
- **Category:** Testability
- **Explanation:** `personSigningKeys.test.ts` has only 2 tests covering the core enrolment/rotation/revocation path; it lacks dedicated unit tests for wrong-password unlock refusal, non-owner enrolment/revocation refusal when sign-in is enabled, cross-enterprise key verification refusal, and SQLite registry tampering detection.
```

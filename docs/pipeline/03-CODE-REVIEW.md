# Code Review & Security Audit — v0.9.0 (Governed MCP Phase 2 — Consequential Write Tools)

```markdown
- **Line/Function:** `cli/src/mcp/mcpHttpClient.ts` (`callPinnedMcpWriteTool`, lines 742–753 & 854–883)
- **Severity:** High
- **Category:** Security Vulnerabilities
- **Explanation:** Two binding gaps weaken single-use write enforcement: (1) line 742 checks `if (job.enterpriseId && job.enterpriseId !== enterpriseId)`, failing open when a Job omits `enterpriseId` instead of requiring exact `job.enterpriseId === enterpriseId`; and (2) `mcp_write_executions` enforces uniqueness only on `idempotency_key`, so a direct caller supplying a different custom `idempotencyKey` for the same approved `(jobId, stepIndex, serverName, toolName)` could execute an already-used Job step more than once.

- **Line/Function:** `cli/src/mcp/mcpHttpClient.ts` (`callPinnedMcpWriteTool`, lines 773–800)
- **Severity:** High
- **Category:** Security Vulnerabilities
- **Explanation:** `approvedDecision` selects any decision with `d.decision === "approved"` without filtering out `d.kind === "review"` decisions, weakening the strict separation between go-aheads (`release`) and post-result review decisions. In addition, when `requirePersonalKey === true` on a multi-approver chain (`requiredApprovals > 1`), checking only the latest single decision does not guarantee that the required number of approvals carried personal Ed25519 co-signatures.

- **Line/Function:** `cli/src/mcp/mcpHttpClient.ts` (`callPinnedMcpWriteTool`, line 748)
- **Severity:** Medium
- **Category:** Security Vulnerabilities
- **Explanation:** Line 748 checks `if (input.procedureRef && job.procedureRef !== input.procedureRef)`, which allows a direct call omitting `input.procedureRef` to reuse a Job whose human approval was specifically bound to a `job.procedureRef`. A Job bound to a Procedure should fail closed unless the matching `procedureRef` is explicitly supplied.

- **Line/Function:** `cli/src/ui/uiMcpCommand.ts` (`handleMcpCommand`, lines 496–520)
- **Severity:** Medium
- **Category:** Maintainability
- **Explanation:** Running bulk `/mcp pin "<server>"` sets `replaceExisting: true`, which safely clears previously pinned write tools during a read-only refresh, but the receipt omits any notice telling the owner that previously locked write tools were cleared.

- **Line/Function:** `cli/src/mcp/mcpHttpClient.ts` (`discoverRemoteMcpTools`, line 329)
- **Severity:** Low
- **Category:** Coding Conventions
- **Explanation:** `clientInfo.version` sent during MCP `initialize` is still `"0.8.1"` instead of `"0.9.0"`.
```

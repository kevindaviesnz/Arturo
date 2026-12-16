# Code Review & Security Audit — v0.8.1 (MCP & Budget Polish)

```markdown
- **Line/Function:** `cli/src/ui/uiBudgetCommand.ts` (`answerBudgetMenu`, lines 361–518)
- **Severity:** High
- **Category:** Security Vulnerabilities
- **Explanation:** `budgetMenuPending` caches `actorName` when bare `/budget` opens and passes that cached string directly into `removeBusinessBudget` (line 423) and `setBusinessBudget` (line 508) without re-verifying live session authority (`getActiveTerminalAccount()` + `isOwner`) at mutation time. If sign-in state changes, expires, or switches users while the menu is open, `answerBudgetMenu` could attribute a budget mutation to the stale cached owner name.

- **Line/Function:** `cli/src/storage/apiSecretRepository.ts` (`tryLoadDefaultApiSecretStore`, lines 245–280)
- **Severity:** Medium
- **Category:** Security Vulnerabilities
- **Explanation:** `tryLoadDefaultApiSecretStore` reads `filePath` via `fs.existsSync` / `loadApiSecrets` without rejecting symlinks via `fs.lstatSync(filePath).isSymbolicLink()`, and embeds the full local filesystem path (`filePath`) inside the `[BLOCKED]` error string returned to callers and runtime events.

- **Line/Function:** `cli/src/ui/uiOwnerSignIn.ts` (`clearOwnerSignIn`, lines 64–68) & `cli/src/ui/uiLineRouter.ts` (`endOpenQuestion`, lines 105–131)
- **Severity:** Low
- **Category:** Maintainability
- **Explanation:** `clearOwnerSignIn` clears `clearPersonalKeyPrompt()` on sign-out/session reset but does not clear open `/budget` or `/mcp` menus; additionally, `endOpenQuestion` clears both menus without adding them to the abandoned-flow summary (`open`).
```

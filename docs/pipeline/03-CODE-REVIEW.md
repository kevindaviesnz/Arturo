# Code Review & Security Audit — v0.8.0 (Governed MCP Integration)

```markdown
- **Line/Function:** `cli/src/mcp/mcpToolPinning.ts` (`isToolAllowedForReadOnlyPinning`, lines 122–145)
- **Severity:** High
- **Category:** Security Vulnerabilities
- **Explanation:** Under the Model Context Protocol specification, tool `annotations` are optional and `readOnlyHint` defaults to `false` when omitted. Checking only `tool.annotations?.readOnlyHint === false` fails open: any remote write or state-mutating tool that omits `annotations` or omits `readOnlyHint` is accepted as read-only during `/mcp pin` and `verifyPinnedMcpTool`, violating v0.8.0's fail-closed read-only boundary.

- **Line/Function:** `cli/src/mcp/mcpHttpClient.ts` (`parseMcpRpcResponseBody`, lines 88–138; `sendMcpJsonRpc`, lines 140–233)
- **Severity:** High
- **Category:** Security Vulnerabilities
- **Explanation:** `sendMcpJsonRpc` generates a unique JSON-RPC request `id` (`arturo-<uuid>`) for each call, but neither `parseMcpRpcResponseBody` nor `sendMcpJsonRpc` verifies that the response's `id` matches the request's `id`. In a Streamable HTTP `text/event-stream` response containing multiple frames, an unexpected or trailing JSON-RPC frame with a mismatched `id` silently overwrites `lastParsed` and can spoof `tools/list` or `tools/call` results.

- **Line/Function:** `cli/src/mcp/mcpStdioServer.ts` (`executeServerTool`, lines 240–274)
- **Severity:** Medium
- **Category:** Security Vulnerabilities
- **Explanation:** `arturo_submit_task` bounds raw stdio lines to 1 MB (`MAX_STDIO_LINE_BYTES`) but imposes no upper length cap on `instruction` or `functionName` before calling `createTask`, allowing an external MCP client to persist oversized prompt payloads into SQLite `jobs` and downstream LLM prompts.

- **Line/Function:** `cli/src/mcp/mcpRegistry.ts` (`verifyParsedServer`, line 117; `enrollMcpServer`, lines 271–314)
- **Severity:** Medium
- **Category:** Coding Conventions
- **Explanation:** `enrollMcpServer` validates `url.toLowerCase().startsWith("https://")` without normalizing the URL string, whereas `verifyParsedServer` checks `candidate.url.startsWith("https://")` case-sensitively. Enrolling a URL with an uppercase scheme such as `HTTPS://example.com/mcp` succeeds on write and immediately fails verification as `tampered` on read.

- **Line/Function:** `cli/src/mcp/mcpHttpClient.ts` (`parseRemoteToolsList`, lines 235–280)
- **Severity:** Medium
- **Category:** Performance & Efficiency
- **Explanation:** `parseRemoteToolsList` imposes no upper bound on the number of tools parsed from a remote `tools/list` response. An adversarial or misconfigured remote MCP server can return thousands of minimal tool entries within the 256 KB HTTP cap, inflating `mcp_servers` SQLite rows and `/mcp inspect` output.

- **Line/Function:** `cli/src/mcp/mcpRegistry.ts` (`listMcpServerStandings`, lines 191–219; `listAllMcpServerStandings`, lines 222–251)
- **Severity:** Medium
- **Category:** Maintainability
- **Explanation:** Both functions duplicate the exact same 25-line row-parsing, `verifyParsedServer`, and fallback `"tampered"` mapping logic instead of sharing a single private helper.

- **Line/Function:** `cli/src/mcp/mcpHttpClient.ts` (`sendMcpJsonRpc`, line 140), `cli/src/mcp/mcpStdioServer.ts` (`executeServerTool`, line 174), `cli/src/ui/uiMcpCommand.ts` (`handleMcpCommand`, lines 274–285)
- **Severity:** Low
- **Category:** Documentation & Comments
- **Explanation:** Security-critical internal functions `sendMcpJsonRpc` and `executeServerTool` lack doc headers describing their parameters, return shapes, and side effects; in addition, `handleMcpCommand` passes no `secretStore` into `discoverRemoteMcpTools` when a server was enrolled with `--secret`, without documenting this limitation in the `/mcp add --secret` path.
```

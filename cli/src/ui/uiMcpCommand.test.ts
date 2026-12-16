import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { setUpBusiness } from "../clients/clientCommands";
import { clearWorkers } from "../control/workers";
import { clearEnterprises, listEnterprises } from "../enterprise/enterpriseStore";
import { clearSignIn, redeemInvite, turnOnSignIn } from "../identity/companySignIn";
import type { HttpFetchFunction } from "../integrations/httpCapabilityAdapter";
import { clearMcpServers } from "../mcp/mcpRegistry";
import { runtimeDb } from "../storage/runtimeDatabase";
import {
  answerMcpMenu,
  clearMcpMenu,
  handleMcpCommand,
  isMcpMenuOpen,
} from "./uiMcpCommand";
import {
  activateTerminalSessionToken,
  clearTerminalUserSession,
} from "./uiUserSession";

const publicResolver = async () => ["93.184.216.34"];

function resetAll(): void {
  clearMcpMenu();
  clearTerminalUserSession();
  clearMcpServers();
  clearSignIn();
  clearWorkers();
  clearEnterprises();
  runtimeDb.prepare("DELETE FROM enterprise_worker_memberships").run();
  runtimeDb.prepare("DELETE FROM enterprise_user_memberships").run();
  runtimeDb.prepare("DELETE FROM identity_users").run();
  runtimeDb.prepare("DELETE FROM identity_sessions").run();
}

const stubFetch: HttpFetchFunction = async (_url, options) => {
  const req = JSON.parse(options.body ?? "{}") as { id?: string; method?: string };
  if (req.method === "initialize") {
    return { status: 200, text: async () => JSON.stringify({ jsonrpc: "2.0", id: req.id, result: {} }) };
  }
  return {
    status: 200,
    text: async () =>
      JSON.stringify({
        jsonrpc: "2.0",
        id: req.id,
        result: {
          tools: [
            {
              name: "lookup_cve",
              description: "Returns public advisory details for one CVE ID.",
              annotations: { readOnlyHint: true },
            },
            {
              name: "drop_table",
              description: "Destructive test tool.",
              annotations: { readOnlyHint: false, destructiveHint: true },
            },
          ],
        },
      }),
  };
};

describe("uiMcpCommand", () => {
  beforeEach(resetAll);
  afterEach(resetAll);

  it("lists empty state, adds, pins read-only tools, inspects fingerprints, rejects unknown flags, and removes servers", async () => {
    expect(
      setUpBusiness(["Harbour Legal", "--owner", "Principal Lawyer", "--about", "Commercial law."]).created
    ).toBe(true);

    const empty = await handleMcpCommand([]);
    expect(empty[0]?.label).toBe("External tool servers (MCP)");
    expect(empty[0]?.body).toContain("No external tool servers connected.");

    const typo = await handleMcpCommand(["add", "feed", "--uri", "https://example.com/mcp"]);
    expect(typo[0]?.body).toContain("Unknown option: --uri");

    const added = await handleMcpCommand(["add", "security-feed", "--url=https://example.com/mcp"]);
    expect(added[0]?.label).toBe("External tool server added");
    expect(added[0]?.body).toContain("Verified");

    const pinned = await handleMcpCommand(["pin", "security-feed"], {
      fetchFn: stubFetch,
      resolver: publicResolver,
    });
    expect(pinned[0]?.label).toBe("External tools locked");
    expect(pinned[0]?.body).toContain("locked 1 read-only tool");
    expect(pinned[0]?.body).toContain("Skipped 1 non-read-only tool: drop_table");

    const inspected = await handleMcpCommand(["inspect", "security-feed"]);
    expect(inspected[0]?.body).toContain("lookup_cve");
    expect(inspected[0]?.body).toContain("fingerprint:");

    const removed = await handleMcpCommand(["remove", "security-feed"]);
    expect(removed[0]?.label).toBe("External tool server removed");
  });

  it("refuses mutations from non-owners when sign-in is enabled while allowing read-only status", async () => {
    expect(
      setUpBusiness(["Harbour Legal", "--owner", "Principal Lawyer", "--about", "Commercial law."]).created
    ).toBe(true);
    const enterpriseId = listEnterprises()[0]!.id;
    const turned = turnOnSignIn({ enterpriseId, owner: "Principal Lawyer" });
    if ("refused" in turned) throw new Error(turned.refused);
    const ownerJoin = redeemInvite({ code: turned.code, password: "OwnerPassword-2026!" });
    if ("refused" in ownerJoin) throw new Error(ownerJoin.refused);
    activateTerminalSessionToken(ownerJoin.token);

    expect(
      (await handleMcpCommand(["add", "feed", "--url", "https://example.com/mcp"]))[0]?.label
    ).toBe("External tool server added");

    clearTerminalUserSession();
    expect((await handleMcpCommand([]))[0]?.body).toContain("Only the business owner");
    expect(
      (await handleMcpCommand(["add", "other", "--url", "https://example.com/mcp"]))[0]?.label
    ).toContain("[BLOCKED]");
    expect((await handleMcpCommand(["remove", "feed"]))[0]?.label).toContain("[BLOCKED]");
  });

  it("guides an eligible owner through the interactive numbered /mcp menu when TTY is active", async () => {
    expect(
      setUpBusiness(["Harbour Legal", "--owner", "Principal Lawyer", "--about", "Commercial law."]).created
    ).toBe(true);

    const origIn = process.stdin.isTTY;
    const origOut = process.stdout.isTTY;
    Object.defineProperty(process.stdin, "isTTY", { value: true, configurable: true });
    Object.defineProperty(process.stdout, "isTTY", { value: true, configurable: true });
    try {
      const opened = await handleMcpCommand([]);
      expect(isMcpMenuOpen()).toBe(true);
      expect(opened[0]?.body).toContain("1. Connect a new external tool server");

      expect((await answerMcpMenu("1"))?.[0]?.label).toContain("MCP · 1/3");
      expect((await answerMcpMenu("my-feed"))?.[0]?.label).toContain("MCP · 2/3");
      expect((await answerMcpMenu("https://example.com/mcp"))?.[0]?.label).toContain("MCP · 3/3");
      const added = await answerMcpMenu("");
      expect(added?.[0]?.label).toBe("External tool server added");
      expect(isMcpMenuOpen()).toBe(false);

      // Re-open menu with 1 server: option 2 locks tools, option 4 asks yes to remove
      const withServer = await handleMcpCommand([]);
      expect(withServer[0]?.body).toContain("2. Lock (pin) read-only tools for a server");
      const pinned = await answerMcpMenu("2", { fetchFn: stubFetch, resolver: publicResolver });
      expect(pinned?.[0]?.label).toBe("External tools locked");

      await handleMcpCommand([]);
      expect((await answerMcpMenu("4"))?.[0]?.label).toContain("Confirm remove");
      const removed = await answerMcpMenu("yes");
      expect(removed?.[0]?.label).toBe("External tool server removed");
      expect(isMcpMenuOpen()).toBe(false);
    } finally {
      clearMcpMenu();
      Object.defineProperty(process.stdin, "isTTY", { value: origIn, configurable: true });
      Object.defineProperty(process.stdout, "isTTY", { value: origOut, configurable: true });
    }
  });
});

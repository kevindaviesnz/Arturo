/**
 * Plain-English `/mcp` terminal command for enrolling, inspecting, locking
 * (SHA-256 pinning), and removing read-only remote HTTPS MCP tool servers.
 *
 * Matches `docs/pipeline/02-UX-SPEC.md` (~12-year-old reading level,
 * `NO_COLOR=1`-safe `[ALERT]` / `[BLOCKED]` / `Verified` markers, 8-char
 * fingerprints, single-line truncated tool descriptions).
 */

import { isInteractiveSession } from "../core/interactivity";
import {
  getEnterpriseByIdOrName,
  listEnterprises,
} from "../enterprise/enterpriseStore";
import { isOwner, signInOn } from "../identity/companySignIn";
import type { ApiSecretStore } from "../integrations/apiSecretStore";
import type {
  HttpFetchFunction,
  HttpHostnameResolver,
} from "../integrations/httpCapabilityAdapter";
import { discoverRemoteMcpTools } from "../mcp/mcpHttpClient";
import {
  enrollMcpServer,
  getMcpServerStanding,
  listMcpServerStandings,
  normalizeMcpServerName,
  pinMcpServerTools,
  removeMcpServer,
} from "../mcp/mcpRegistry";
import { effectivePinnedAccessMode, shortPinFingerprint } from "../mcp/mcpToolPinning";
import { RESET_CONFIRMATION_MINUTES } from "../runtime/chainLimits";
import {
  findUnknownUiFlags,
  getUiFlagValue,
  removeUiFlagPair,
} from "./uiFlagHelpers";
import type { WorkStreamEntry } from "./uiState";
import { getActiveTerminalAccount } from "./uiUserSession";

type McpMenuPending =
  | {
      readonly stage: "menu";
      readonly enterpriseId: string;
      readonly enterpriseName: string;
      readonly actorName: string;
      readonly serverNames: readonly string[];
      readonly askedAt: number;
    }
  | {
      readonly stage: "add-name" | "add-url" | "add-secret";
      readonly enterpriseId: string;
      readonly enterpriseName: string;
      readonly actorName: string;
      readonly serverName?: string;
      readonly url?: string;
      readonly askedAt: number;
    }
  | {
      readonly stage: "pick-pin" | "pick-inspect" | "pick-remove";
      readonly enterpriseId: string;
      readonly enterpriseName: string;
      readonly actorName: string;
      readonly serverNames: readonly string[];
      readonly askedAt: number;
    }
  | {
      readonly stage: "confirm-remove";
      readonly enterpriseId: string;
      readonly enterpriseName: string;
      readonly actorName: string;
      readonly serverName: string;
      readonly askedAt: number;
    };

const MCP_QUIT_WORDS = new Set(["q", "quit", "cancel"]);
let mcpMenuPending: McpMenuPending | undefined;

/** Clears any open interactive `/mcp` menu. SIDE EFFECT: Resets menu state. */
export function clearMcpMenu(): void {
  mcpMenuPending = undefined;
}

/** Whether an interactive `/mcp` menu is waiting for the operator's reply. */
export function isMcpMenuOpen(now = Date.now()): boolean {
  if (!mcpMenuPending) return false;
  if (now - mcpMenuPending.askedAt >= RESET_CONFIRMATION_MINUTES * 60_000) {
    mcpMenuPending = undefined;
    return false;
  }
  return true;
}

const entry = (label: string, body: string): WorkStreamEntry => ({
  actor: "Arturo",
  label,
  body,
});

export type McpCommandDeps = {
  readonly fetchFn?: HttpFetchFunction;
  readonly resolver?: HttpHostnameResolver;
  readonly secretStore?: ApiSecretStore;
};

function resolveTargetEnterprise(args: readonly string[]) {
  const explicit = getUiFlagValue(args, "--enterprise")?.trim();
  if (explicit) {
    return getEnterpriseByIdOrName(explicit);
  }
  const active = getActiveTerminalAccount();
  if (active) {
    const firstId = active.roles.keys().next().value;
    if (firstId) {
      const found = getEnterpriseByIdOrName(firstId);
      if (found) return found;
    }
  }
  const all = listEnterprises();
  return all.length === 1 ? all[0] : undefined;
}

function canEditMcp(enterpriseId: string): boolean {
  if (!signInOn(enterpriseId)) return true;
  const account = getActiveTerminalAccount();
  return Boolean(account && isOwner(enterpriseId, account.workerName));
}

function buildListBody(enterpriseId: string, enterpriseName: string): string {
  const standings = listMcpServerStandings(enterpriseId);
  const editable = canEditMcp(enterpriseId);

  if (standings.length === 0) {
    return [
      `Business          ${enterpriseName}`,
      "Status            No external tool servers connected.",
      "Safety rule       Read-only HTTPS servers only. Every tool must be locked by the owner before a checklist can use it.",
      "",
      ...(editable
        ? ['Add a server      /mcp add "<name>" --url https://example.com/mcp']
        : ["Only the business owner can add, lock, or remove external tool servers."]),
      "Connect an IDE    Run `npm run mcp:server` from cli/ (read-only + submit tasks only; never approves or signs off)",
    ].join("\n");
  }

  const lines = [`Business          ${enterpriseName}`];
  standings.forEach((standing, index) => {
    if (standing.state === "tampered") {
      lines.push(
        `${index + 1}. ${standing.serverName}  [ALERT] Failed tamper check — tools blocked (${standing.reason})`
      );
      return;
    }
    const { server } = standing;
    const readOnlyCount = server.pinnedTools.filter(
      (t) => effectivePinnedAccessMode(t) === "read-only"
    ).length;
    const writeCount = server.pinnedTools.length - readOnlyCount;
    const toolSummary =
      writeCount > 0
        ? `${readOnlyCount} read-only · ${writeCount} write tool${writeCount === 1 ? "" : "s"} (requires /approve)`
        : `${readOnlyCount} locked read-only tool${readOnlyCount === 1 ? "" : "s"}`;
    lines.push(
      `${index + 1}. ${server.name}  Verified · ${toolSummary} · ${server.url}`
    );
  });

  lines.push("");
  lines.push('Inspect tools     /mcp inspect "<name>"');
  if (editable) {
    lines.push('Lock tools        /mcp pin "<name>"');
    lines.push('Remove server     /mcp remove "<name>"');
  } else {
    lines.push("Only the business owner can add, lock, or remove external tool servers.");
  }
  return lines.join("\n");
}

function positionalArgsAfterSubcommand(
  args: readonly string[],
  flagsToStrip: readonly string[]
): readonly string[] {
  let rest: readonly string[] = args.slice(1);
  for (const flag of flagsToStrip) {
    rest = removeUiFlagPair(rest, flag);
  }
  return rest.filter((token) => !token.startsWith("--"));
}

/**
 * Handles `/mcp`, `/mcp list`, `/mcp add`, `/mcp inspect`, `/mcp pin`, and `/mcp remove`.
 *
 * SIDE EFFECT: Reads/writes SQLite `mcp_servers` and performs allowlisted HTTPS
 * discovery requests on `/mcp pin`.
 */
export async function handleMcpCommand(
  args: readonly string[],
  deps: McpCommandDeps = {}
): Promise<readonly WorkStreamEntry[]> {
  const enterprise = resolveTargetEnterprise(args);
  if (!enterprise) {
    const all = listEnterprises();
    return [
      entry(
        "Business needed",
        all.length === 0
          ? "Set up a business first with /setup before connecting external tool servers."
          : 'More than one business exists. Name which one with --enterprise "<business>".'
      ),
    ];
  }

  const sub = (args[0] ?? "").trim().toLowerCase();
  if (!sub || sub === "list" || sub === "status" || sub === "--enterprise" || sub.startsWith("--enterprise=")) {
    const unknown = findUnknownUiFlags(args, ["--enterprise"]);
    if (unknown.length > 0) {
      return [
        entry(
          "External tool servers not changed",
          `Unknown option: ${unknown.join(", ")}. Run /help mcp to see valid options.`
        ),
      ];
    }
    if (!sub && isInteractiveSession() && canEditMcp(enterprise.id)) {
      const standings = listMcpServerStandings(enterprise.id);
      const serverNames = standings.map((s) =>
        s.state === "verified" ? s.server.name : s.serverName
      );
      const account = getActiveTerminalAccount();
      const actorName = account?.workerName ?? (signInOn(enterprise.id) ? "" : "Owner");
      mcpMenuPending = {
        stage: "menu",
        enterpriseId: enterprise.id,
        enterpriseName: enterprise.name,
        actorName: actorName || "Owner",
        serverNames,
        askedAt: Date.now(),
      };
      const choices = serverNames.length > 0
        ? [
            "1. Connect a new external tool server",
            "2. Lock (pin) read-only tools for a server",
            "3. Inspect a server's locked tools",
            "4. Remove a server",
          ]
        : ["1. Connect a new external tool server"];
      return [
        entry(
          "External tool servers (MCP)",
          [
            buildListBody(enterprise.id, enterprise.name),
            "",
            ...choices,
            "",
            "Reply with a number, or ESC to go back.",
          ].join("\n")
        ),
      ];
    }
    return [entry("External tool servers (MCP)", buildListBody(enterprise.id, enterprise.name))];
  }

  if (sub === "inspect") {
    const unknown = findUnknownUiFlags(args, ["--enterprise"]);
    if (unknown.length > 0) {
      return [
        entry(
          "Usage",
          `Unknown option: ${unknown.join(", ")}. Use /mcp inspect "<name>".`
        ),
      ];
    }
    const name = positionalArgsAfterSubcommand(args, ["--enterprise"]).join(" ").trim();
    if (!name) {
      return [entry("Usage", 'Name a server to inspect: /mcp inspect "<name>"')];
    }
    const standing = getMcpServerStanding(enterprise.id, name);
    if (standing.state === "none") {
      return [entry("Not found", `External tool server "${name}" is not connected. Run /mcp to list servers.`)];
    }
    if (standing.state === "tampered") {
      return [
        entry(
          "[ALERT] External tool server blocked",
          [
            `Server            ${standing.serverName}`,
            `Status            [ALERT] Failed tamper check — all tools are blocked.`,
            `Detail            ${standing.reason}`,
            "",
            canEditMcp(enterprise.id)
              ? `Fix               Remove and re-add it with /mcp remove "${standing.serverName}" then /mcp add "${standing.serverName}" --url https://...`
              : "Ask your business owner to remove and re-add this server.",
          ].join("\n")
        ),
      ];
    }
    const { server } = standing;
    const readOnlyCount = server.pinnedTools.filter(
      (t) => effectivePinnedAccessMode(t) === "read-only"
    ).length;
    const writeCount = server.pinnedTools.length - readOnlyCount;
    const lines = [
      `Server            ${server.name}`,
      `Status            ${
        writeCount > 0
          ? "Verified (HTTPS · read-only + write tools behind /approve)"
          : "Verified (read-only HTTPS)"
      }`,
      `URL               ${server.url}`,
      `Auth secret       ${server.secretName ?? "(none)"}`,
      `Locked tools      ${
        writeCount > 0
          ? `${server.pinnedTools.length} (${readOnlyCount} read-only · ${writeCount} write)`
          : `${server.pinnedTools.length}`
      }`,
    ];
    if (server.pinnedTools.length === 0) {
      lines.push("");
      lines.push(
        canEditMcp(enterprise.id)
          ? `No tools locked yet. Run /mcp pin "${server.name}" to fetch and lock its read-only tools.`
          : "No tools locked yet. Ask your business owner to lock read-only tools with /mcp pin."
      );
    } else {
      lines.push("");
      server.pinnedTools.forEach((tool, idx) => {
        const mode = effectivePinnedAccessMode(tool);
        const tag =
          mode === "write"
            ? tool.destructive
              ? "[DESTRUCTIVE WRITE — requires /approve]"
              : "[WRITE — requires /approve]"
            : "[read-only]";
        lines.push(
          `${idx + 1}. ${tool.name} ${tag} (fingerprint: ${shortPinFingerprint(tool.sha256)})`
        );
        lines.push(`   ${tool.descriptionSummary}`);
      });
    }
    return [entry("External tool server", lines.join("\n"))];
  }

  const account = getActiveTerminalAccount();
  const actorName = account?.workerName ?? (signInOn(enterprise.id) ? "" : "Owner");

  if (sub === "add") {
    const unknown = findUnknownUiFlags(args, ["--url", "--secret", "--enterprise"]);
    if (unknown.length > 0) {
      return [
        entry(
          "External tool server not added",
          `Unknown option: ${unknown.join(", ")}. Use /mcp add "<name>" --url https://example.com/mcp [--secret "<secret-name>"].`
        ),
      ];
    }
    if (!canEditMcp(enterprise.id)) {
      return [
        entry(
          "[BLOCKED] External tool server not added",
          "Only the business owner can add, lock, or remove external tool servers."
        ),
      ];
    }
    const name = positionalArgsAfterSubcommand(args, ["--url", "--secret", "--enterprise"])
      .join(" ")
      .trim();
    const url = getUiFlagValue(args, "--url")?.trim() ?? "";
    const secretName = getUiFlagValue(args, "--secret")?.trim() || undefined;
    if (!name || !url) {
      return [
        entry(
          "Usage",
          'Use /mcp add "<name>" --url https://example.com/mcp [--secret "<secret-name>"]'
        ),
      ];
    }
    const saved = enrollMcpServer({
      enterpriseId: enterprise.id,
      name,
      url,
      secretName,
      updatedBy: actorName || "Owner",
    });
    if (!saved.ok) {
      return [entry("[BLOCKED] External tool server not added", saved.reason)];
    }
    return [
      entry(
        "External tool server added",
        [
          `Verified — "${saved.server.name}" is connected for ${enterprise.name} (${saved.server.url}).`,
          "No tools are locked yet, so checklists cannot call it until you lock its read-only tools.",
          ...(saved.server.secretName
            ? [
                `Auth note         Secret "${saved.server.secretName}" is loaded from Arturo's encrypted API secret store when calling this server.`,
              ]
            : []),
          "",
          `Next step         /mcp pin "${saved.server.name}"`,
        ].join("\n")
      ),
    ];
  }

  if (sub === "pin") {
    const unknown = findUnknownUiFlags(args, [
      "--tool",
      "--allow-write",
      "--allow-destructive",
      "--enterprise",
    ]);
    if (unknown.length > 0) {
      return [
        entry(
          "Tools not locked",
          `Unknown option: ${unknown.join(", ")}. Use /mcp pin "<name>" [--tool "<tool-name>" [--allow-write [--allow-destructive]]].`
        ),
      ];
    }
    if (!canEditMcp(enterprise.id)) {
      return [
        entry(
          "[BLOCKED] Tools not locked",
          "Only the business owner can add, lock, or remove external tool servers."
        ),
      ];
    }
    const allowWrite = args.includes("--allow-write");
    const allowDestructive = args.includes("--allow-destructive");
    const strippedBoolFlags = args.filter(
      (token) => token !== "--allow-write" && token !== "--allow-destructive"
    );
    const name = positionalArgsAfterSubcommand(strippedBoolFlags, ["--tool", "--enterprise"])
      .join(" ")
      .trim();
    const onlyTool = getUiFlagValue(strippedBoolFlags, "--tool")?.trim();
    if (!name) {
      return [
        entry(
          "Usage",
          'Name a server to lock tools for: /mcp pin "<name>" [--tool "<tool-name>" [--allow-write]]'
        ),
      ];
    }
    if (allowDestructive && !allowWrite) {
      return [
        entry(
          "[BLOCKED] Tools not locked",
          `--allow-destructive requires --allow-write and a single named tool: /mcp pin "${name}" --tool "<tool-name>" --allow-write --allow-destructive`
        ),
      ];
    }
    if (allowWrite && !onlyTool) {
      return [
        entry(
          "[BLOCKED] Tools not locked",
          [
            "Write tools must be locked one at a time.",
            `Name one specific tool: /mcp pin "${name}" --tool "<tool-name>" --allow-write`,
          ].join("\n")
        ),
      ];
    }
    const standing = getMcpServerStanding(enterprise.id, name);
    if (standing.state === "none") {
      return [entry("Not found", `External tool server "${name}" is not connected. Add it first with /mcp add.`)];
    }
    if (standing.state === "tampered") {
      return [
        entry(
          "[ALERT] Tools not locked",
          `External tool server "${standing.serverName}" failed tamper check (${standing.reason}). Remove and re-add it first.`
        ),
      ];
    }

    const discovered = await discoverRemoteMcpTools({
      url: standing.server.url,
      secretName: standing.server.secretName,
      secretStore: deps.secretStore,
      fetchFn: deps.fetchFn,
      resolver: deps.resolver,
    });
    if (!discovered.ok) {
      return [
        entry(
          "[BLOCKED] Could not reach external tool server",
          `Could not fetch tools from "${standing.server.name}": ${discovered.error}`
        ),
      ];
    }

    const selectedTools = onlyTool
      ? discovered.tools.filter((t) => t.name === onlyTool)
      : discovered.tools;
    if (selectedTools.length === 0) {
      return [
        entry(
          "No tools locked",
          onlyTool
            ? `Tool "${onlyTool}" was not found on "${standing.server.name}".`
            : `"${standing.server.name}" advertised no tools.`
        ),
      ];
    }

    const priorWriteCount = !onlyTool
      ? standing.server.pinnedTools.filter(
          (t) => effectivePinnedAccessMode(t) === "write"
        ).length
      : 0;

    const pinned = pinMcpServerTools({
      enterpriseId: enterprise.id,
      serverName: standing.server.name,
      tools: selectedTools,
      pinnedBy: actorName || "Owner",
      replaceExisting: !onlyTool,
      allowWrite,
      allowDestructive,
    });
    if (!pinned.ok) {
      return [entry("[BLOCKED] Tools not locked", pinned.reason)];
    }

    const lines: string[] = [];
    if (pinned.pinnedWriteCount > 0 && onlyTool) {
      lines.push(
        `Verified — locked 1 WRITE tool on "${pinned.server.name}": ${onlyTool} (requires human /approve before every run).`
      );
    } else {
      lines.push(
        `Verified — locked ${pinned.pinnedCount} read-only tool${pinned.pinnedCount === 1 ? "" : "s"} on "${pinned.server.name}".`
      );
      if (priorWriteCount > 0) {
        lines.push(
          `Note: cleared ${priorWriteCount} previously locked write tool${priorWriteCount === 1 ? "" : "s"} during this read-only refresh. Re-lock any write tool explicitly with --tool "<name>" --allow-write.`
        );
      }
    }
    if (pinned.skippedWriteTools.length > 0) {
      lines.push(
        `Skipped ${pinned.skippedWriteTools.length} non-read-only tool${pinned.skippedWriteTools.length === 1 ? "" : "s"}: ${pinned.skippedWriteTools.map((t) => t.name).join(", ")} (use --tool "<name>" --allow-write to unlock one write tool explicitly).`
      );
    }
    lines.push("");
    lines.push(`Inspect locked tools   /mcp inspect "${pinned.server.name}"`);
    return [entry("External tools locked", lines.join("\n"))];
  }

  if (sub === "remove") {
    const unknown = findUnknownUiFlags(args, ["--enterprise"]);
    if (unknown.length > 0) {
      return [
        entry(
          "External tool server not removed",
          `Unknown option: ${unknown.join(", ")}. Use /mcp remove "<name>".`
        ),
      ];
    }
    if (!canEditMcp(enterprise.id)) {
      return [
        entry(
          "[BLOCKED] External tool server not removed",
          "Only the business owner can add, lock, or remove external tool servers."
        ),
      ];
    }
    const name = positionalArgsAfterSubcommand(args, ["--enterprise"]).join(" ").trim();
    if (!name) {
      return [entry("Usage", 'Name a server to remove: /mcp remove "<name>"')];
    }
    const removed = removeMcpServer({
      enterpriseId: enterprise.id,
      serverName: name,
      removedBy: actorName || "Owner",
    });
    if (!removed.ok) {
      return [entry("[BLOCKED] External tool server not removed", removed.reason)];
    }
    const cleanName = normalizeMcpServerName(name);
    return [
      entry(
        "External tool server removed",
        removed.removed
          ? `Removed "${cleanName}" and its locked tool fingerprints from ${enterprise.name}.`
          : `External tool server "${cleanName}" was not connected.`
      ),
    ];
  }

  return [
    entry(
      "Usage",
      [
        "Use:",
        "  /mcp",
        '  /mcp add "<name>" --url https://example.com/mcp [--secret "<secret-name>"]',
        '  /mcp inspect "<name>"',
        '  /mcp pin "<name>" [--tool "<tool-name>"]',
        '  /mcp remove "<name>"',
      ].join("\n")
    ),
  ];
}

/**
 * Handles one plain-text reply while the interactive `/mcp` menu is open.
 *
 * SIDE EFFECT: Advances or closes interactive menu state and delegates mutations
 * to the canonical `/mcp` handlers.
 */
export async function answerMcpMenu(
  rawReply: string,
  deps: McpCommandDeps = {},
  now = Date.now()
): Promise<readonly WorkStreamEntry[] | undefined> {
  if (!isMcpMenuOpen(now) || !mcpMenuPending) return undefined;

  const state = mcpMenuPending;
  const reply = rawReply.trim();
  const lower = reply.toLowerCase();

  if (MCP_QUIT_WORDS.has(lower)) {
    clearMcpMenu();
    return [entry("Cancelled", "No problem — external tool servers were not changed.")];
  }

  if (state.stage === "menu") {
    if (reply === "1") {
      mcpMenuPending = {
        stage: "add-name",
        enterpriseId: state.enterpriseId,
        enterpriseName: state.enterpriseName,
        actorName: state.actorName,
        askedAt: now,
      };
      return [
        entry(
          "MCP · 1/3  Server name",
          "What short name should Arturo use for this external tool server (e.g. security-feed)?"
        ),
      ];
    }
    if (state.serverNames.length > 0 && (reply === "2" || reply === "3" || reply === "4")) {
      if (state.serverNames.length === 1) {
        const only = state.serverNames[0]!;
        if (reply === "2") {
          clearMcpMenu();
          return handleMcpCommand(["pin", only, "--enterprise", state.enterpriseId], deps);
        }
        if (reply === "3") {
          clearMcpMenu();
          return handleMcpCommand(["inspect", only, "--enterprise", state.enterpriseId], deps);
        }
        mcpMenuPending = {
          stage: "confirm-remove",
          enterpriseId: state.enterpriseId,
          enterpriseName: state.enterpriseName,
          actorName: state.actorName,
          serverName: only,
          askedAt: now,
        };
        return [
          entry(
            "MCP · Confirm remove",
            `Remove external tool server "${only}" and all its locked tools? Reply yes to remove, or ESC to cancel.`
          ),
        ];
      }

      const nextStage =
        reply === "2" ? "pick-pin" : reply === "3" ? "pick-inspect" : "pick-remove";
      const verb =
        reply === "2" ? "lock read-only tools for" : reply === "3" ? "inspect" : "remove";
      mcpMenuPending = {
        stage: nextStage,
        enterpriseId: state.enterpriseId,
        enterpriseName: state.enterpriseName,
        actorName: state.actorName,
        serverNames: state.serverNames,
        askedAt: now,
      };
      return [
        entry(
          "MCP · Pick server",
          [
            `Which server do you want to ${verb}?`,
            "",
            ...state.serverNames.map((n, i) => `${i + 1}. ${n}`),
            "",
            "Reply with a number, or ESC to cancel.",
          ].join("\n")
        ),
      ];
    }
    return [
      entry(
        "Choose a number",
        state.serverNames.length > 0
          ? "Reply 1, 2, 3, or 4 — or ESC to cancel."
          : "Reply 1 to connect a server, or ESC to cancel."
      ),
    ];
  }

  if (state.stage === "add-name") {
    if (!reply) {
      return [entry("Try again", "Enter a short server name (e.g. security-feed), or ESC to cancel.")];
    }
    mcpMenuPending = {
      ...state,
      stage: "add-url",
      serverName: reply,
      askedAt: now,
    };
    return [
      entry(
        "MCP · 2/3  HTTPS URL",
        `What is the https:// URL for "${reply}" (its host must be listed in ARTURO_HTTP_ALLOWED_HOSTS)?`
      ),
    ];
  }

  if (state.stage === "add-url") {
    if (!reply) {
      return [entry("Try again", "Enter an https:// URL (e.g. https://example.com/mcp), or ESC to cancel.")];
    }
    mcpMenuPending = {
      ...state,
      stage: "add-secret",
      url: reply,
      askedAt: now,
    };
    return [
      entry(
        "MCP · 3/3  Auth secret (optional)",
        "If this server needs a bearer token from Arturo's encrypted secret store, type the secret name — or press Enter / type skip for none."
      ),
    ];
  }

  if (state.stage === "add-secret") {
    const secretName = !reply || lower === "skip" ? undefined : reply;
    clearMcpMenu();
    return handleMcpCommand(
      [
        "add",
        state.serverName!,
        "--url",
        state.url!,
        ...(secretName ? ["--secret", secretName] : []),
        "--enterprise",
        state.enterpriseId,
      ],
      deps
    );
  }

  if (state.stage === "pick-pin" || state.stage === "pick-inspect" || state.stage === "pick-remove") {
    const idx = Number(reply);
    if (!Number.isInteger(idx) || idx < 1 || idx > state.serverNames.length) {
      return [
        entry(
          "Try again",
          `Reply with a number from 1 to ${state.serverNames.length}, or ESC to cancel.`
        ),
      ];
    }
    const chosen = state.serverNames[idx - 1]!;
    if (state.stage === "pick-pin") {
      clearMcpMenu();
      return handleMcpCommand(["pin", chosen, "--enterprise", state.enterpriseId], deps);
    }
    if (state.stage === "pick-inspect") {
      clearMcpMenu();
      return handleMcpCommand(["inspect", chosen, "--enterprise", state.enterpriseId], deps);
    }
    mcpMenuPending = {
      stage: "confirm-remove",
      enterpriseId: state.enterpriseId,
      enterpriseName: state.enterpriseName,
      actorName: state.actorName,
      serverName: chosen,
      askedAt: now,
    };
    return [
      entry(
        "MCP · Confirm remove",
        `Remove external tool server "${chosen}" and all its locked tools? Reply yes to remove, or ESC to cancel.`
      ),
    ];
  }

  if (state.stage !== "confirm-remove") return undefined;
  clearMcpMenu();
  if (lower !== "yes") {
    return [entry("Cancelled", "No problem — external tool servers were not changed.")];
  }
  return handleMcpCommand(["remove", state.serverName, "--enterprise", state.enterpriseId], deps);
}

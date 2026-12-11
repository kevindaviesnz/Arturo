/**
 * Pure presentation helpers for the Arturo terminal prompt:
 * - context-aware prompt badges (hidden secret prompts, setup, guided flows, active chat),
 * - Tab auto-completion for primary slash commands and first-level subcommands.
 *
 * PURE: No side effects.
 */

export type OwnerPromptKind = "password" | "recovery-code" | "invite-code" | "owner-name";

/** Semantic visual mode for the terminal prompt and active-module output cards. */
export type PromptMode = "idle" | "module" | "chat" | "security";

export type PromptStepProgress = {
  readonly current: number;
  readonly total: number;
};

export type PromptPresentation = {
  readonly mode: PromptMode;
  readonly badge?: string;
  /** Non-colour structural signifier paired with the mode colour (WCAG 1.4.1). */
  readonly glyph?: string;
  /** Deterministic step counter inside linear multi-step guided flows. */
  readonly step?: PromptStepProgress;
  readonly hint?: string;
};

export type PromptContext = {
  readonly ownerPromptKind?: OwnerPromptKind;
  readonly setupActive?: boolean;
  readonly guidedFlowOpen?: boolean;
  /** Specific active guided module label (e.g. "task", "watch", "staff", "model"). */
  readonly guidedModule?: string;
  /** Deterministic step progress for the active guided module, when known. */
  readonly guidedStep?: PromptStepProgress;
  readonly resetPending?: boolean;
  readonly activeChatWorker?: string;
  readonly signedInUser?: string;
};

/**
 * Resolves the short context badge displayed inside the terminal prompt
 * (`arturo [<badge>] › `), or undefined for the default prompt (`arturo › `).
 *
 * Secret prompts take highest priority so the operator always knows input
 * echoing is masked.
 *
 * PURE: No side effects.
 */
export function resolvePromptBadge(context: PromptContext): string | undefined {
  if (context.ownerPromptKind === "recovery-code") return "recovery code (hidden)";
  if (context.ownerPromptKind === "invite-code") return "invite code (hidden)";
  if (context.ownerPromptKind === "password") return "password (hidden)";
  if (context.ownerPromptKind === "owner-name") return "sign-in";
  if (context.resetPending) return "reset";
  if (context.setupActive) return "setup";
  if (context.activeChatWorker?.trim()) return `chat:${context.activeChatWorker.trim()}`;
  if (context.guidedModule?.trim()) return context.guidedModule.trim();
  if (context.guidedFlowOpen) return "guided";
  if (context.signedInUser?.trim()) return context.signedInUser.trim();
  return undefined;
}

/**
 * Resolves the full visual presentation (semantic mode, non-colour glyph,
 * badge label, step counter, and exit hint) so entering any guided module,
 * Worker Chat, or security prompt gives unmistakable visual feedback.
 *
 * PURE: No side effects.
 */
export function resolvePromptPresentation(context: PromptContext): PromptPresentation {
  if (context.ownerPromptKind === "recovery-code") {
    return { mode: "security", glyph: "⚿", badge: "recovery code (hidden)", hint: "Esc to cancel" };
  }
  if (context.ownerPromptKind === "invite-code") {
    return { mode: "security", glyph: "⚿", badge: "invite code (hidden)", hint: "Esc to cancel" };
  }
  if (context.ownerPromptKind === "password") {
    return { mode: "security", glyph: "⚿", badge: "password (hidden)", hint: "Esc to cancel" };
  }
  if (context.ownerPromptKind === "owner-name") {
    return { mode: "security", glyph: "⚿", badge: "sign-in", hint: "Esc to cancel" };
  }
  if (context.resetPending) {
    return { mode: "security", glyph: "!", badge: "reset", hint: "Esc to cancel" };
  }
  if (context.setupActive) {
    return { mode: "module", glyph: "▸", badge: "setup", hint: "Esc to pause" };
  }
  if (context.activeChatWorker?.trim()) {
    return {
      mode: "chat",
      glyph: "◌",
      badge: `chat: ${context.activeChatWorker.trim()}`,
      hint: "/chat end to leave",
    };
  }
  const moduleLabel = context.guidedModule?.trim();
  if (moduleLabel) {
    return {
      mode: "module",
      glyph: "▸",
      badge: moduleLabel,
      ...(context.guidedStep ? { step: context.guidedStep } : {}),
      hint: "Esc to exit",
    };
  }
  if (context.guidedFlowOpen) {
    return {
      mode: "module",
      glyph: "▸",
      badge: "guided",
      ...(context.guidedStep ? { step: context.guidedStep } : {}),
      hint: "Esc to exit",
    };
  }
  if (context.signedInUser?.trim()) {
    return { mode: "idle", badge: context.signedInUser.trim() };
  }
  return { mode: "idle" };
}

/** First-level subcommands offered by Tab completion after a multi-action slash command. */
export const UI_SUBCOMMAND_COMPLETIONS: Readonly<Record<string, readonly string[]>> = {
  "/owner-change": [
    "status",
    "request",
    "cancel",
    "complete",
    "recover",
    "recover-cancel",
    "recover-complete",
    "rotate-recovery",
    "email",
  ],
  "/function": ["create", "update", "inspect", "list", "start"],
  "/task": ["create", "inspect", "signoff", "setaside", "reply", "retry", "bundle", "stop-route"],
  "/client": ["add", "inspect", "update", "list"],
  "/work": ["open", "list", "inspect", "no-ai", "allow-ai", "cancel"],
  "/file": ["read", "open", "inspect", "verify", "add", "submit", "review", "watch"],
  "/artefact": ["read", "open", "record", "inspect", "review", "list", "watch"],
  "/memory": ["add", "list", "inspect"],
  "/event": ["publish", "rule"],
  "/schedule": ["create", "list", "pause", "resume", "remove"],
  "/workers": ["list", "all", "inspect", "grant", "revoke", "remove"],
  "/chat": ["with", "status", "end", "history", "clear"],
  "/help": ["full", "all"],
  "/sign-off-rule": [
    "status",
    "person",
    "allow-ai",
    "cancel",
    "grant",
    "remove-grant",
    "terminal-only",
    "remove-terminal-only",
  ],
  "/keep-signed-records": ["status", "on", "hold", "off", "lift-hold", "cancel"],
  "/off-terminal": ["status", "instructions", "on", "off", "cancel", "verify-email", "confirm", "record-test", "relay-on"],
  "/web-search": ["off"],
  "/enterprise": ["create", "inspect", "list", "update"],
  "/governance": ["policy"],
  "/procedure": ["list", "inspect"],
  "/assistant": ["create", "assign"],
};

/**
 * Builds a readline-compatible Tab completer for primary slash commands and
 * their first-level subcommands. Never completes non-slash lines so plain
 * prose, passwords, and recovery codes are untouched.
 *
 * PURE: No side effects.
 */
export function createSlashCommandCompleter(
  commands: readonly string[],
  subcommands: Readonly<Record<string, readonly string[]>> = UI_SUBCOMMAND_COMPLETIONS
): (line: string) => [string[], string] {
  const uniqueCommands = [...new Set(commands)].sort();

  return (line: string): [string[], string] => {
    if (!line.startsWith("/")) {
      return [[], line];
    }

    const spaceIndex = line.indexOf(" ");
    if (spaceIndex === -1) {
      const needle = line.toLowerCase();
      const hits = uniqueCommands.filter((command) => command.toLowerCase().startsWith(needle));
      return [hits, line];
    }

    const command = line.slice(0, spaceIndex).toLowerCase();
    const rest = line.slice(spaceIndex + 1);
    if (rest.includes(" ")) {
      return [[], line];
    }

    const choices = subcommands[command];
    if (!choices || choices.length === 0) {
      return [[], line];
    }

    const subNeedle = rest.toLowerCase();
    const hits = choices
      .filter((sub) => sub.toLowerCase().startsWith(subNeedle))
      .map((sub) => `${command} ${sub}`);
    return [hits, line];
  };
}

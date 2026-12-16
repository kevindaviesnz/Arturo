import fs from "node:fs";
import path from "node:path";

import {
  resolveRuntimeDataDirectory,
} from "../storage/runtimeStoragePaths";

export const MAX_COMMAND_HISTORY_ENTRIES =
  500;

const COMMAND_HISTORY_PATH =
  path.join(
    resolveRuntimeDataDirectory(),
    "command-history.json"
  );

/** Parses persisted command history defensively. */
export function parseCommandHistory(
  value: string
): readonly string[] {
  try {
    const parsed: unknown =
      JSON.parse(
        value
      );

    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed
      .filter(
        (entry): entry is string =>
          typeof entry === "string" &&
          entry.trim().length > 0
      )
      .slice(
        -MAX_COMMAND_HISTORY_ENTRIES
      );
  } catch {
    return [];
  }
}

/** Loads history from disk, returning an empty list when none exists. */
export function loadCommandHistory(
  filePath: string =
    COMMAND_HISTORY_PATH
): readonly string[] {
  if (!fs.existsSync(filePath)) {
    return [];
  }

  return parseCommandHistory(
    fs.readFileSync(
      filePath,
      "utf8"
    )
  );
}

/**
 * Returns true when a submitted line looks like an API key, token, or
 * accidentally typed password that should never be saved to command history.
 *
 * PURE: No side effects.
 */
export function isLikelySecretHistoryLine(
  command: string,
  previousCommand?: string
): boolean {
  const trimmed = command.trim();
  if (!trimmed) return false;
  // Common provider API key / bearer token prefixes.
  if (
    /^(?:sk-[A-Za-z0-9_-]{12,}|AIza[0-9A-Za-z_-]{20,}|ghp_[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9-]{10,})$/.test(
      trimmed
    )
  ) {
    return true;
  }
  // Single non-slash token with mixed character classes typed right after a
  // command that prompts for a password (e.g. a user typing their password at
  // the wrong prompt or after a refusal).
  if (
    previousCommand &&
    /^\/(?:approve|reject|sign-in|signoff|owner-password|my-key|reset|task\s+(?:signoff|setaside))\b/i.test(
      previousCommand.trim()
    ) &&
    !trimmed.startsWith("/") &&
    !/\s/.test(trimmed) &&
    trimmed.length >= 8 &&
    /[A-Za-z]/.test(trimmed) &&
    /[\d!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(trimmed)
  ) {
    return true;
  }
  return false;
}

/** Appends one submitted command using an atomic file replacement. */
export function appendCommandHistory(
  command: string,
  filePath: string =
    COMMAND_HISTORY_PATH
): readonly string[] {
  const normalized =
    command.trim();

  if (normalized.length === 0) {
    return loadCommandHistory(
      filePath
    );
  }

  const existing = loadCommandHistory(filePath);
  const previousCommand = existing[existing.length - 1];
  if (isLikelySecretHistoryLine(normalized, previousCommand)) {
    return existing;
  }

  const history = [
    ...existing,
    normalized,
  ].slice(
    -MAX_COMMAND_HISTORY_ENTRIES
  );

  fs.mkdirSync(
    path.dirname(filePath),
    {
      recursive: true,
    }
  );

  const temporaryPath =
    `${filePath}.tmp-${process.pid}`;

  fs.writeFileSync(
    temporaryPath,
    JSON.stringify(
      history,
      null,
      2
    ),
    "utf8"
  );

  fs.renameSync(
    temporaryPath,
    filePath
  );

  return history;
}

/** Maintains shell-style Up/Down navigation, including draft restoration. */
export class CommandHistoryNavigator {
  private history: string[];
  private cursor: number;
  private draft = "";

  constructor(
    history: readonly string[]
  ) {
    this.history = [
      ...history,
    ];
    this.cursor =
      this.history.length;
  }

  record(
    command: string
  ): void {
    const normalized =
      command.trim();

    if (normalized.length > 0) {
      this.history = [
        ...this.history,
        normalized,
      ].slice(
        -MAX_COMMAND_HISTORY_ENTRIES
      );
    }

    this.cursor =
      this.history.length;
    this.draft = "";
  }

  previous(
    currentValue: string
  ): string {
    if (this.history.length === 0) {
      return currentValue;
    }

    if (
      this.cursor ===
      this.history.length
    ) {
      this.draft =
        currentValue;
    }

    this.cursor =
      Math.max(
        0,
        this.cursor - 1
      );

    return this.history[
      this.cursor
    ];
  }

  next(
    currentValue: string
  ): string {
    if (
      this.history.length === 0 ||
      this.cursor === this.history.length
    ) {
      return currentValue;
    }

    this.cursor += 1;

    return this.cursor ===
      this.history.length
      ? this.draft
      : this.history[
          this.cursor
        ];
  }
}

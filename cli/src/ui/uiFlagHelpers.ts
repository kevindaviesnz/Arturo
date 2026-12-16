/**
 * Pure CLI flag-parsing and command-typo suggestion helpers extracted from
 * `uiCommandHandlers.ts`.
 */

import { UI_PRIMARY_COMMANDS } from "./uiCommandHelp";
import type { WorkStreamEntry } from "./uiState";

/** Strips repeated `/staff` next-action lines from entry bodies. PURE. */
export function stripRepeatedNextAction(
  entries: readonly WorkStreamEntry[]
): readonly WorkStreamEntry[] {
  return entries.map((entry) => ({
    ...entry,
    body: entry.body.replace(/\n*\s*Run \/staff[^\n]*\n?/, "").trimEnd(),
  }));
}

/** Formats an optional enterprise description for UI output. PURE. */
export function formatUiEnterpriseDescription(
  description: string | undefined
): string {
  return description && description.trim().length > 0 ? description : "(none)";
}

/**
 * Lists flag-shaped tokens in UI command args that are not in the command's
 * recognised set, so a handler can refuse rather than absorb an unknown flag
 * into a positional field. PURE.
 */
export function findUnknownUiFlags(
  args: readonly string[],
  knownFlags: readonly string[]
): readonly string[] {
  const known = new Set(knownFlags);
  const unknown: string[] = [];

  for (const arg of args) {
    if (!arg.startsWith("--")) continue;
    const flagName = arg.split("=", 1)[0];
    if (known.has(flagName) || unknown.includes(flagName)) continue;
    unknown.push(flagName);
  }

  return unknown;
}

/** Finds a flag value in UI command args (`--flag value` or `--flag=value`). PURE. */
export function getUiFlagValue(
  args: readonly string[],
  flag: string
): string | undefined {
  const equalsPrefix = `${flag}=`;
  const equalsIndex = args.findIndex((arg) => arg.startsWith(equalsPrefix));

  if (equalsIndex !== -1) {
    const nextFlagOffset = args
      .slice(equalsIndex + 1)
      .findIndex((arg) => arg.startsWith("--"));
    const end =
      nextFlagOffset === -1 ? args.length : equalsIndex + 1 + nextFlagOffset;
    return (
      [
        args[equalsIndex]!.slice(equalsPrefix.length),
        ...args.slice(equalsIndex + 1, end),
      ]
        .filter(Boolean)
        .join(" ") || undefined
    );
  }

  const flagIndex = args.indexOf(flag);
  if (flagIndex === -1) return undefined;

  const nextFlagOffset = args
    .slice(flagIndex + 1)
    .findIndex((arg) => arg.startsWith("--"));
  const end =
    nextFlagOffset === -1 ? args.length : flagIndex + 1 + nextFlagOffset;
  return args.slice(flagIndex + 1, end).join(" ") || undefined;
}

/** Removes a flag and its value from UI command args. PURE. */
export function removeUiFlagPair(
  args: readonly string[],
  flag: string
): readonly string[] {
  const equalsPrefix = `${flag}=`;
  const flagIndex = args.findIndex(
    (arg) => arg === flag || arg.startsWith(equalsPrefix)
  );
  if (flagIndex === -1) return args;

  const nextFlagOffset = args
    .slice(flagIndex + 1)
    .findIndex((arg) => arg.startsWith("--"));
  const end =
    nextFlagOffset === -1 ? args.length : flagIndex + 1 + nextFlagOffset;

  return [...args.slice(0, flagIndex), ...args.slice(end)];
}

/** Whether two strings are within `budget` single-character edits. PURE. */
function editDistanceWithin(
  left: string,
  right: string,
  budget: number
): boolean {
  if (Math.abs(left.length - right.length) > budget) return false;

  let previous = Array.from({ length: right.length + 1 }, (_unused, index) => index);
  for (let row = 1; row <= left.length; row += 1) {
    const current = [row];
    for (let column = 1; column <= right.length; column += 1) {
      current[column] =
        left[row - 1] === right[column - 1]
          ? previous[column - 1]!
          : 1 + Math.min(previous[column - 1]!, previous[column]!, current[column - 1]!);
    }
    if (Math.min(...current) > budget) return false;
    previous = current;
  }
  return previous[right.length]! <= budget;
}

/** Finds primary commands close enough to a mistyped one to suggest. PURE. */
export function findSimilarUiCommands(command: string): readonly string[] {
  const typed = command.replace(/^\//, "").toLowerCase();
  if (!typed) return [];

  return UI_PRIMARY_COMMANDS.filter((candidate) => {
    const name = candidate.replace(/^\//, "").toLowerCase();
    if (name === typed) return false;
    if (name.startsWith(typed) || typed.startsWith(name)) return true;
    const budget = typed.length >= 5 ? 2 : 1;
    return editDistanceWithin(name, typed, budget);
  }).slice(0, 4);
}

/** Creates a fallback entry with typo suggestions for unknown UI commands. PURE. */
export function createUnsupportedUiCommandEntry(command: string): WorkStreamEntry {
  const suggestions = findSimilarUiCommands(command);
  return {
    actor: "Arturo",
    label: "Unknown command",
    body: [
      `There is no ${command} command.`,
      ...(suggestions.length
        ? [
            "",
            suggestions.length === 1 ? "Did you mean:" : "Did you mean one of:",
            ...suggestions.map((name) => `  ${name}`),
          ]
        : []),
      "",
      "Run /help for the full list.",
    ].join("\n"),
  };
}

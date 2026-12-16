/**
 * Business Function formatting helpers extracted from `uiCommandHandlers.ts`.
 */

import type { BusinessFunctionDefinition } from "../business/businessFunctionDefinition";
import { getBusinessFunction } from "../business/businessFunctionRuntimeStore";
import { formatFunctionSignOffLine } from "../business/signOffRules";
import {
  formatBusinessFunctionCreatedNextAction,
  formatBusinessFunctionStaffLines,
} from "../repl/businessFunctionCommands";
import { formatDisplayDate } from "./uiDate";

/** Creates usage text for the `/function` command. PURE. */
export function createFunctionUsageText(): string {
  return [
    "Usage:",
    '  /function create "<name>" --enterprise "<enterprise-name-or-id>" [--objective "<objective>"] [--description "<description>"]',
    '  /function update "<name-or-id>" [--objective "<objective>"] [--description "<description>"] [--enterprise "<enterprise-name-or-id>"]',
    '  /function inspect "<name-or-id>" [--enterprise "<enterprise-name-or-id>"]',
    '  /function list [--enterprise "<enterprise-name-or-id>"]',
    '  /function start "<name-or-id>" [--enterprise "<enterprise-name-or-id>"]',
    '  /function remove "<name-or-id>" [--enterprise "<enterprise-name-or-id>"]',
  ].join("\n");
}

/** Formats an optional business function description for UI output. PURE. */
export function formatUiBusinessFunctionDescription(
  description: string | undefined
): string {
  return description && description.trim().length > 0 ? description : "(none)";
}

/** Formats a Unix millisecond timestamp for UI output. PURE. */
export function formatUiTimestamp(timestamp: number): string {
  return formatDisplayDate(timestamp);
}

/** Formats the runtime attachment state for a business function. PURE. */
export function formatUiBusinessFunctionRuntime(
  definition: BusinessFunctionDefinition
): string {
  return definition.runtimeId ?? "(none)";
}

/** Warns that a Function without an Objective cannot be reasoned about cleanly. PURE. */
export function formatMissingObjectiveWarning(
  definition: BusinessFunctionDefinition
): readonly string[] {
  return definition.objective?.trim()
    ? []
    : [
        "This Function has no Objective, so Arturo has only its name to work",
        "from. Suggested work and Runtime decisions will be vague until it has",
        "one:",
        `  /function update "${definition.label}" --objective "<what must keep being true>"`,
        "",
      ];
}

/** Formats a business function creation receipt. PURE. */
export function formatUiBusinessFunctionCreated(
  definition: BusinessFunctionDefinition,
  _enterpriseName: string,
  _enterpriseId: string
): string {
  return [
    "Function created.",
    "",
    `To inspect enter /function inspect "${definition.label}"`,
    "",
    ...formatMissingObjectiveWarning(definition),
    formatBusinessFunctionCreatedNextAction(),
  ].join("\n");
}

/** Formats a business function update receipt. PURE. */
export function formatUiBusinessFunctionUpdated(
  definition: BusinessFunctionDefinition
): string {
  return [
    "Function updated.",
    "",
    `  ID:            ${definition.id}`,
    `  Name:          ${definition.label}`,
    `  Objective:     ${definition.objective || "(none)"}`,
    `  Description:   ${formatUiBusinessFunctionDescription(definition.description)}`,
    `  Status:        ${definition.status}`,
    `  Updated:       ${formatUiTimestamp(definition.updatedAt)}`,
  ].join("\n");
}

/**
 * Formats a business function inspection view.
 * SIDE EFFECT: Reads runtime store, staffing, and sign-off rules.
 */
export function formatUiBusinessFunctionDetail(
  definition: BusinessFunctionDefinition,
  enterpriseName: string,
  enterpriseId: string
): string {
  const runtime = definition.runtimeId
    ? getBusinessFunction(definition.runtimeId)
    : undefined;

  if (definition.runtimeId && runtime) {
    return [
      `Function: ${definition.label}`,
      `  ID:            ${definition.id}`,
      `  Objective:     ${definition.objective || "(none)"}`,
      `  Status:        ${definition.status}`,
      `  Operating state: ${runtime.state}`,
      ...formatBusinessFunctionStaffLines(definition.id),
      formatFunctionSignOffLine(definition.id),
    ].join("\n");
  }

  return [
    `Function: ${definition.label}`,
    `  ID:            ${definition.id}`,
    `  Enterprise:    ${enterpriseName} (${enterpriseId})`,
    `  Objective:     ${definition.objective || "(none)"}`,
    `  Description:   ${formatUiBusinessFunctionDescription(definition.description)}`,
    `  Status:        ${definition.status}`,
    ...formatBusinessFunctionStaffLines(definition.id),
    formatFunctionSignOffLine(definition.id),
    `  Created:       ${formatUiTimestamp(definition.createdAt)}`,
    `  Updated:       ${formatUiTimestamp(definition.updatedAt)}`,
    "",
    "  Operating state:",
    `    Not started — run /function start "${definition.label}" to start it.`,
    "",
    "  Governance:",
    "    (none defined)",
  ].join("\n");
}

/** Formats a numbered list of business function definitions. PURE. */
export function formatUiBusinessFunctionDefinitionList(
  definitions: readonly BusinessFunctionDefinition[]
): string {
  if (definitions.length === 0) return "No functions found.";
  return definitions
    .map((definition, index) => `${index + 1}. ${definition.label}`)
    .join("\n");
}

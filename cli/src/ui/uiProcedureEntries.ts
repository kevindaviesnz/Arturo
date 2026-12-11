/**
 * Native terminal entry builders for `/procedure` (`list` and `inspect`).
 *
 * Surfaces SQLite-persisted, HMAC-signed Procedures (`proc-<id>@<version>`)
 * with plain-text `VERIFIED` / `TAMPERED (FAILED HMAC INTEGRITY)` badges that
 * remain unambiguous under `NO_COLOR=1` and screen readers.
 */

import { parseProcedureReference } from "../procedures/procedure";
import { getProcedureStatus, listProcedureStatuses } from "../procedures/procedureStore";
import type { WorkStreamEntry } from "./uiState";

/**
 * Formats a concise list of all persisted Procedures with instant integrity
 * badges and capability summaries.
 *
 * Returns:
 * - Work stream entries listing every persisted Procedure or an empty-state note.
 *
 * SIDE EFFECT: Reads persisted Procedures from SQLite and verifies HMAC signatures.
 */
export function readProcedureListEntries(): readonly WorkStreamEntry[] {
  const statuses = listProcedureStatuses();
  if (statuses.length === 0) {
    return [
      {
        actor: "Arturo",
        label: "Procedures",
        body: "No persisted Procedures found.",
      },
    ];
  }

  const verifiedCount = statuses.filter((item) => item.verified).length;
  const tamperedCount = statuses.length - verifiedCount;
  const headerStatus =
    tamperedCount > 0
      ? `${verifiedCount} verified · ${tamperedCount} TAMPERED`
      : `${verifiedCount} verified`;

  const lines: string[] = [
    `Procedures — ${statuses.length} total (${headerStatus})`,
    "",
  ];

  for (const item of statuses) {
    const statusBadge = item.verified
      ? "VERIFIED"
      : "TAMPERED (FAILED HMAC INTEGRITY)";
    if (!item.verified || !item.signed) {
      // Never echo untrusted capabilities or publisher fields from a tampered/corrupted row.
      lines.push(`  ${item.reference} · ${statusBadge}`);
      continue;
    }
    const doc = item.signed.document;
    const caps =
      doc.requiredCapabilities.length > 0
        ? doc.requiredCapabilities.join(", ")
        : "none";
    const publisher = doc.publishedBy ? ` · published by ${doc.publishedBy}` : "";
    lines.push(
      `  ${item.reference} · ${doc.mode} · ${statusBadge} · caps: ${caps}${publisher}`
    );
  }

  lines.push("");
  lines.push("Run /procedure inspect <proc-id@version> to inspect exact steps.");

  return [
    {
      actor: "Arturo",
      label: "Procedures",
      body: lines.join("\n"),
    },
  ];
}

/**
 * Inspects one exact-version Procedure (`proc-<id>@<version>`), showing mode,
 * publisher, required capabilities, HMAC verification status, and numbered
 * deterministic steps (or failing closed when tampered).
 *
 * Params:
 * - args: Arguments following `/procedure inspect`.
 *
 * Returns:
 * - One work stream entry containing the Procedure inspection, usage, or refusal.
 *
 * SIDE EFFECT: Reads one persisted Procedure from SQLite and verifies its HMAC signature.
 */
export function readProcedureInspectionEntry(
  args: readonly string[]
): WorkStreamEntry {
  const rawRef = args[0]?.trim();
  if (!rawRef) {
    return {
      actor: "Arturo",
      label: "Usage",
      body: "Use /procedure inspect <proc-id@version>",
    };
  }

  let parsedRef;
  try {
    parsedRef = parseProcedureReference(rawRef);
  } catch (error: unknown) {
    return {
      actor: "Arturo",
      label: "Invalid Procedure reference",
      body: error instanceof Error ? error.message : String(error),
    };
  }

  const normalizedRef = `${parsedRef.procedureId}@${parsedRef.version}`;
  const found = getProcedureStatus(parsedRef);
  if (!found) {
    return {
      actor: "Arturo",
      label: "Procedure not found",
      body: `Procedure not found: ${normalizedRef}`,
    };
  }

  if (!found.verified || !found.signed) {
    return {
      actor: "Arturo",
      label: "Procedure integrity failure",
      body: [
        `Procedure: ${found.reference}`,
        "Status:    TAMPERED (FAILED HMAC INTEGRITY)",
        "",
        "Execution is refused fail-closed. Untrusted fields from this tampered record are withheld.",
        "Publish a fresh signed version (incrementing the @version suffix) with an authorised human.",
      ].join("\n"),
    };
  }

  const doc = found.signed.document;
  const lines: string[] = [
    `Procedure:    ${found.reference}`,
    `Mode:         ${doc.mode}`,
    "Integrity:    VERIFIED (HMAC-SHA256)",
    `Capabilities: ${doc.requiredCapabilities.join(", ") || "none"}`,
    ...(doc.publishedBy ? [`Published by: ${doc.publishedBy}`] : []),
  ];

  if (doc.mode === "deterministic" && doc.workflow?.length) {
    lines.push("", `Deterministic steps (${doc.workflow.length}):`);
    doc.workflow.forEach((step, index) => {
      const actionLabel = step.action ? `${step.action} [${step.capability}]` : step.capability;
      lines.push(`  ${index + 1}. ${actionLabel} — ${step.instruction}`);
      if (step.params && typeof step.params === "object") {
        const paramPairs = Object.entries(step.params)
          .filter(
            ([key, val]) =>
              !/secret|token|password|apikey|api_key/i.test(key) &&
              (typeof val === "string" || typeof val === "number" || typeof val === "boolean")
          )
          .map(([key, val]) => `${key}=${String(val)}`);
        if (paramPairs.length > 0) {
          lines.push(`     params: ${paramPairs.join(" · ")}`);
        }
      }
    });
  } else if (doc.mode === "generative" && doc.prompt) {
    lines.push("", "Generative prompt:", `  ${doc.prompt}`);
  }

  return {
    actor: "Arturo",
    label: "Procedure detail",
    body: lines.join("\n"),
  };
}

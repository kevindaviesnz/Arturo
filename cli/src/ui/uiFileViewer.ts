/**
 * Safe, plain-English `/file read <id>` and `/file open <id>` handlers for
 * Arturo's terminal interface.
 *
 * Security invariants:
 *   - Verifies local SHA-256 integrity (`verifyArtefactVersionIntegrity`) before
 *     reading or opening any file — tampered, missing, or remote files fail closed.
 *   - `/file read` strips ANSI escape sequences and non-printable control
 *     characters (preserving newlines/tabs) and bounds output to 16 KB.
 *   - `/file open` refuses executable/script extensions, refuses non-interactive
 *     sessions, and invokes the OS opener with `shell: false` (zero shell parsing).
 */

import { spawn } from "node:child_process";
import path from "node:path";

import {
  formatArtefactReference,
  parseArtefactReference,
  type Artefact,
  type ArtefactVersion,
} from "../artefacts/artefact";
import {
  getArtefact,
  getArtefactVersion,
  readTextOfVerifiedArtefactVersion,
  verifyArtefactVersionIntegrity,
} from "../artefacts/artefactStore";
import { isInteractiveSession } from "../core/interactivity";
import type { WorkStreamEntry } from "./uiState";

export const DEFAULT_FILE_READ_MAX_BYTES = 16 * 1024;

// Extensions that an OS "open" command might execute instead of merely displaying.
const BLOCKED_EXECUTABLE_EXTENSIONS = new Set([
  ".sh",
  ".bash",
  ".zsh",
  ".csh",
  ".ksh",
  ".command",
  ".app",
  ".exe",
  ".bat",
  ".cmd",
  ".com",
  ".msi",
  ".ps1",
  ".vbs",
  ".vbe",
  ".js",
  ".jse",
  ".mjs",
  ".cjs",
  ".jar",
  ".dmg",
  ".pkg",
  ".scr",
  ".pif",
  ".workflow",
  ".scpt",
  ".applescript",
]);

const ANSI_ESCAPE_PATTERN =
  /\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)|[@-Z\\-_])/g;
// Strip C0/C1 control characters except \t (0x09), \n (0x0a), and \r (0x0d).
const UNSAFE_CONTROL_PATTERN = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/g;

type ResolvedFileTarget =
  | {
      readonly ok: true;
      readonly artefact: Artefact;
      readonly version: ArtefactVersion;
      readonly reference: string;
    }
  | { readonly ok: false; readonly error: string };

function sanitizeTerminalFileText(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .replace(ANSI_ESCAPE_PATTERN, "")
    .replace(UNSAFE_CONTROL_PATTERN, "");
}

function resolveFileTarget(rawRef: string | undefined): ResolvedFileTarget {
  const trimmed = rawRef?.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: "Tell Arturo which file ID to use (for example: /file read artefact-2).",
    };
  }

  if (trimmed.includes("@")) {
    let parsed;
    try {
      parsed = parseArtefactReference(trimmed);
    } catch {
      return {
        ok: false,
        error: `Could not understand file reference "${trimmed}". Try an ID like artefact-2 or artefact-2@1.`,
      };
    }
    const artefact = getArtefact(parsed.artefactId);
    const version = getArtefactVersion(parsed);
    if (!artefact || !version) {
      return {
        ok: false,
        error: `File not found: ${trimmed}. Run /files to see your saved files.`,
      };
    }
    return {
      ok: true,
      artefact,
      version,
      reference: formatArtefactReference(version),
    };
  }

  const artefact = getArtefact(trimmed);
  if (!artefact || artefact.versions.length === 0) {
    return {
      ok: false,
      error: `File not found: ${trimmed}. Run /files to see your saved files.`,
    };
  }
  const latest = artefact.versions[artefact.versions.length - 1]!;
  return {
    ok: true,
    artefact,
    version: latest,
    reference: formatArtefactReference(latest),
  };
}

function checkLocalVerifiedFile(
  version: ArtefactVersion,
  reference: string,
  verb: "read" | "open"
): { readonly ok: true; readonly localPath: string } | { readonly ok: false; readonly error: string } {
  const integrity = verifyArtefactVersionIntegrity(version);
  if (integrity.status === "unverified_external" || !version.localPath) {
    return {
      ok: false,
      error: `Cannot ${verb} ${reference}: this is a web link, not a file on your computer. Arturo does not download or launch web links.`,
    };
  }
  if (integrity.status === "missing") {
    return {
      ok: false,
      error: `Cannot ${verb} ${reference}: the file is no longer on your computer at ${version.localPath}.`,
    };
  }
  if (integrity.status === "mismatch") {
    return {
      ok: false,
      error: `Stopped for safety: ${reference} changed on disk after Arturo recorded it (SHA-256 fingerprint mismatch). Run /file verify ${reference} to inspect.`,
    };
  }
  return { ok: true, localPath: version.localPath };
}

/**
 * Handles `/file read <id>[@version]`, safely printing bounded, ANSI-stripped
 * text content of a verified local file right inside the terminal.
 *
 * SIDE EFFECT: Reads and SHA-256-verifies the recorded local file.
 */
export function readFileContentEntry(
  args: readonly string[],
  options: { readonly maxBytes?: number } = {}
): WorkStreamEntry {
  const resolved = resolveFileTarget(args[0]);
  if (!resolved.ok) {
    return { actor: "Arturo", label: "File", body: resolved.error };
  }

  const verified = checkLocalVerifiedFile(resolved.version, resolved.reference, "read");
  if (!verified.ok) {
    return { actor: "Arturo", label: "File", body: verified.error };
  }

  const maxBytes = options.maxBytes ?? DEFAULT_FILE_READ_MAX_BYTES;
  let content: { readonly text: string; readonly truncated: boolean } | undefined;
  try {
    content = readTextOfVerifiedArtefactVersion(resolved.version, maxBytes);
  } catch (error: unknown) {
    return {
      actor: "Arturo",
      label: "File",
      body: error instanceof Error ? error.message : String(error),
    };
  }

  if (!content) {
    return {
      actor: "Arturo",
      label: "File",
      body: [
        `${resolved.artefact.name} (${resolved.reference}) is not a text file (${resolved.version.mediaType}), so it cannot be printed here.`,
        `Run /file open ${resolved.reference} to open it in your computer's app.`,
      ].join("\n"),
    };
  }

  const cleanText = sanitizeTerminalFileText(content.text);
  const limitKb = Math.round(maxBytes / 1024);
  const lines: string[] = [
    `File: ${resolved.artefact.name} (${resolved.reference}) · verified on disk`,
    "",
    cleanText,
  ];
  if (content.truncated) {
    lines.push(
      "",
      `Showing the first ${limitKb} KB. Run /file open ${resolved.reference} to view the full file.`
    );
  }

  return {
    actor: "Arturo",
    label: "File",
    body: lines.join("\n"),
  };
}

function defaultLaunchDesktopApp(cmd: string, cmdArgs: readonly string[]): void {
  const child = spawn(cmd, cmdArgs, {
    detached: true,
    stdio: "ignore",
    shell: false,
  });
  child.unref();
}

/**
 * Handles `/file open <id>[@version]`, opening a verified, non-executable local
 * file in the computer's default desktop app without shell interpolation.
 *
 * SIDE EFFECT: Verifies the local file and spawns the OS desktop opener.
 */
export function openFileInDesktopAppEntry(
  args: readonly string[],
  options: {
    readonly platform?: NodeJS.Platform;
    readonly interactive?: boolean;
    readonly launch?: (cmd: string, cmdArgs: readonly string[]) => void;
  } = {}
): WorkStreamEntry {
  const resolved = resolveFileTarget(args[0]);
  if (!resolved.ok) {
    return { actor: "Arturo", label: "File", body: resolved.error };
  }

  const verified = checkLocalVerifiedFile(resolved.version, resolved.reference, "open");
  if (!verified.ok) {
    return { actor: "Arturo", label: "File", body: verified.error };
  }

  const ext = path.extname(verified.localPath).toLowerCase();
  if (ext && BLOCKED_EXECUTABLE_EXTENSIONS.has(ext)) {
    return {
      actor: "Arturo",
      label: "File",
      body: [
        `Stopped for safety: Arturo will not launch executable or script files (${ext}).`,
        `Run /file read ${resolved.reference} to read it safely as text instead.`,
      ].join("\n"),
    };
  }

  const interactive = options.interactive ?? isInteractiveSession();
  if (!interactive) {
    return {
      actor: "Arturo",
      label: "File",
      body: [
        "Cannot open a desktop app in a non-interactive terminal.",
        `Run /file read ${resolved.reference} to view it right here instead.`,
      ].join("\n"),
    };
  }

  const platform = options.platform ?? process.platform;
  const launch = options.launch ?? defaultLaunchDesktopApp;
  const [cmd, cmdArgs]: [string, readonly string[]] =
    platform === "darwin"
      ? ["open", [verified.localPath]]
      : platform === "win32"
        ? ["cmd", ["/c", "start", "", verified.localPath]]
        : ["xdg-open", [verified.localPath]];

  try {
    launch(cmd, cmdArgs);
  } catch (error: unknown) {
    return {
      actor: "Arturo",
      label: "File",
      body: `Could not open ${resolved.reference} in your default app: ${error instanceof Error ? error.message : String(error)}`,
    };
  }

  return {
    actor: "Arturo",
    label: "File",
    body: [
      `Opened ${resolved.artefact.name} (${resolved.reference}) in your computer's default app.`,
      `Path: ${verified.localPath}`,
    ].join("\n"),
  };
}

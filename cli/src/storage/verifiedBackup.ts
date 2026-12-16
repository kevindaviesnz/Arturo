/**
 * Safe online SQLite backup, SHA-256 + HMAC-signed manifest creation, and
 * fail-closed backup verification for Arturo's local workspace state.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

import type { RuntimeDatabase } from "./database";
import { runtimeDb } from "./runtimeDatabase";
import { resolveRuntimeDataDirectory } from "./runtimeStoragePaths";
import { writePrivateFileAtomic } from "./atomicFile";
import {
  listRuntimeEventStore,
  verifyRuntimeEventStoreIntegrity,
} from "../runtime/runtimeEventStore";
import { getLocalApprovalSigningSecret } from "../runtime/runtimeSecrets";
import { countTamperedOperationalMemoryEntries } from "../memory/operationalMemoryStore";

export const BACKUP_MANIFEST_PURPOSE = "arturo-backup-manifest" as const;
export const BACKUP_MANIFEST_VERSION = 1 as const;
export const BACKUP_MANIFEST_FILENAME = "backup-manifest.json";
export const BACKUP_DB_FILENAME = "worker-runtime.db";
export const BACKUP_EVENTS_FILENAME = "runtime-events.json";

export interface BackupManifestFileEntry {
  readonly name: string;
  readonly sizeBytes: number;
  readonly sha256: string;
}

export interface BackupIntegritySummary {
  readonly sqliteQuickCheckOk: boolean;
  readonly auditChainOk: boolean;
  readonly auditEventCount: number;
  readonly legacyEventCount: number;
  readonly auditFailureDetail?: string;
  readonly tamperedMemoryCount: number;
}

export interface BackupSourceSummary {
  readonly dataDirectory: string;
  readonly enterprises: readonly string[];
  readonly taskCount: number;
  readonly workerCount: number;
  readonly isEmpty: boolean;
}

export interface BackupManifest {
  readonly purpose: typeof BACKUP_MANIFEST_PURPOSE;
  readonly version: typeof BACKUP_MANIFEST_VERSION;
  readonly createdAt: string;
  readonly source?: BackupSourceSummary;
  readonly integrity: BackupIntegritySummary;
  readonly files: readonly BackupManifestFileEntry[];
  readonly manifestSignature: string;
}

export interface CreateVerifiedBackupOptions {
  readonly targetDir?: string;
  readonly dataDirectory?: string;
  readonly database?: RuntimeDatabase;
  readonly now?: Date;
  /** When true, refuses to create a backup if the database has no businesses, tasks, or workers. */
  readonly rejectEmpty?: boolean;
}

export interface CreateVerifiedBackupResult {
  readonly backupDir: string;
  readonly manifestPath: string;
  readonly manifest: BackupManifest;
  readonly source: BackupSourceSummary;
  readonly allIntegrityChecksPassed: boolean;
}

export interface VerifyBackupManifestResult {
  readonly ok: boolean;
  readonly backupDir: string;
  readonly checkedFiles: number;
  readonly manifest?: BackupManifest;
  readonly reason?: string;
}

function sha256File(filePath: string): { sha256: string; sizeBytes: number } {
  const bytes = fs.readFileSync(filePath);
  const sha256 = crypto.createHash("sha256").update(bytes).digest("hex");
  return { sha256, sizeBytes: bytes.byteLength };
}

function isSafeBackupFilename(name: string): boolean {
  if (!name || name.includes("/") || name.includes("\\") || name.includes("..")) {
    return false;
  }
  return path.basename(name) === name;
}

function isRegularNonSymlinkFile(filePath: string): boolean {
  try {
    const stat = fs.lstatSync(filePath);
    return stat.isFile() && !stat.isSymbolicLink();
  } catch {
    return false;
  }
}

function inspectDatabaseSourceSummary(
  db: RuntimeDatabase,
  dataDirectory: string
): BackupSourceSummary {
  const safeCount = (table: string): number => {
    try {
      const row = db.prepare(`SELECT count(*) AS n FROM "${table}"`).get() as
        | { readonly n?: unknown }
        | undefined;
      return Number(row?.n ?? 0);
    } catch {
      return 0;
    }
  };

  let enterprises: string[] = [];
  try {
    const rows = db
      .prepare("SELECT name FROM enterprises ORDER BY name ASC")
      .all() as Array<{ readonly name?: unknown }>;
    enterprises = rows
      .map((row) => String(row.name ?? "").trim())
      .filter((name) => name.length > 0);
  } catch {
    enterprises = [];
  }

  const taskCount = safeCount("jobs");
  const workerCount = safeCount("workers");
  const isEmpty = enterprises.length === 0 && taskCount === 0 && workerCount === 0;

  return {
    dataDirectory: path.resolve(dataDirectory),
    enterprises,
    taskCount,
    workerCount,
    isEmpty,
  };
}

function signBackupManifest(
  unsigned: Omit<BackupManifest, "manifestSignature">,
  secret: string
): string {
  const canonical = JSON.stringify({
    purpose: unsigned.purpose,
    version: unsigned.version,
    createdAt: unsigned.createdAt,
    ...(unsigned.source
      ? {
          source: {
            dataDirectory: unsigned.source.dataDirectory,
            enterprises: [...unsigned.source.enterprises],
            taskCount: unsigned.source.taskCount,
            workerCount: unsigned.source.workerCount,
            isEmpty: unsigned.source.isEmpty,
          },
        }
      : {}),
    integrity: {
      sqliteQuickCheckOk: unsigned.integrity.sqliteQuickCheckOk,
      auditChainOk: unsigned.integrity.auditChainOk,
      auditEventCount: unsigned.integrity.auditEventCount,
      legacyEventCount: unsigned.integrity.legacyEventCount,
      auditFailureDetail: unsigned.integrity.auditFailureDetail ?? null,
      tamperedMemoryCount: unsigned.integrity.tamperedMemoryCount,
    },
    files: unsigned.files.map((f) => ({
      name: f.name,
      sizeBytes: f.sizeBytes,
      sha256: f.sha256,
    })),
  });
  return crypto.createHmac("sha256", secret).update(canonical, "utf8").digest("hex");
}

function runSqliteQuickCheck(sqliteFilePath: string): boolean {
  let checkDb: Database.Database | undefined;
  try {
    checkDb = new Database(sqliteFilePath, { readonly: true, fileMustExist: true });
    const rows = checkDb.pragma("quick_check") as Array<{ quick_check?: string }>;
    return (
      Array.isArray(rows) &&
      rows.length === 1 &&
      String(rows[0]?.quick_check ?? "").toLowerCase() === "ok"
    );
  } catch {
    return false;
  } finally {
    try {
      checkDb?.close();
    } catch {
      // Ignore close failures on a read-only check handle.
    }
  }
}

function defaultBackupDirectoryName(now: Date): string {
  const isoStamp = now
    .toISOString()
    .replace(/[:.]/g, "-")
    .replace(/Z$/, "Z");
  return `arturo-backup-${isoStamp}`;
}

/**
 * Creates a consistent, verified local backup of Arturo's SQLite database and
 * runtime event log using SQLite's online backup API (never a raw file copy
 * mid-write), plus an HMAC-signed SHA-256 manifest.
 *
 * @param options Optional target folder, data directory, database handle, and clock.
 * @returns Backup paths, signed manifest, and overall integrity verdict.
 *
 * SIDE EFFECT: Reads SQLite, runtime event log, Operational Memory, and
 * APPROVAL_SIGNING_SECRET; writes backup files and manifest to disk.
 */
export async function createVerifiedBackup(
  options: CreateVerifiedBackupOptions = {}
): Promise<CreateVerifiedBackupResult> {
  const now = options.now ?? new Date();
  const dataDir = options.dataDirectory ?? resolveRuntimeDataDirectory();
  const db = options.database ?? runtimeDb;
  const source = inspectDatabaseSourceSummary(db, dataDir);

  if (options.rejectEmpty && source.isEmpty) {
    throw new Error(
      [
        `Refused to back up an empty Arturo database at ${source.dataDirectory} (0 businesses, 0 tasks, 0 workers).`,
        "If your data lives in another folder (such as the Harbour Legal sandbox), set ARTURO_DATA_DIRECTORY first:",
        "  ARTURO_DATA_DIRECTORY=.data/harbour npm run backup",
        "Or pass --allow-empty if you intentionally want a snapshot of an empty database.",
      ].join("\n")
    );
  }

  const backupDir = options.targetDir
    ? path.resolve(options.targetDir)
    : path.join(dataDir, "backups", defaultBackupDirectoryName(now));

  fs.mkdirSync(backupDir, { recursive: true, mode: 0o700 });

  const destDbPath = path.join(backupDir, BACKUP_DB_FILENAME);
  await db.backup(destDbPath);
  try {
    fs.chmodSync(destDbPath, 0o600);
  } catch {
    // Non-POSIX filesystems may ignore chmod.
  }

  const sqliteQuickCheckOk = runSqliteQuickCheck(destDbPath);

  const files: BackupManifestFileEntry[] = [];
  const dbStats = sha256File(destDbPath);
  files.push({
    name: BACKUP_DB_FILENAME,
    sizeBytes: dbStats.sizeBytes,
    sha256: dbStats.sha256,
  });

  const sourceEventsPath = path.join(dataDir, BACKUP_EVENTS_FILENAME);
  if (isRegularNonSymlinkFile(sourceEventsPath)) {
    const destEventsPath = path.join(backupDir, BACKUP_EVENTS_FILENAME);
    fs.copyFileSync(sourceEventsPath, destEventsPath);
    try {
      fs.chmodSync(destEventsPath, 0o600);
    } catch {
      // Non-POSIX filesystems may ignore chmod.
    }
    const eventStats = sha256File(destEventsPath);
    files.push({
      name: BACKUP_EVENTS_FILENAME,
      sizeBytes: eventStats.sizeBytes,
      sha256: eventStats.sha256,
    });
  }

  const auditCheck = verifyRuntimeEventStoreIntegrity();
  const auditEventCount = auditCheck.ok
    ? auditCheck.chainedCount + auditCheck.legacyCount
    : listRuntimeEventStore().length;
  const legacyEventCount = auditCheck.legacyCount;
  const tamperedMemoryCount = countTamperedOperationalMemoryEntries();

  const integrity: BackupIntegritySummary = {
    sqliteQuickCheckOk,
    auditChainOk: auditCheck.ok,
    auditEventCount,
    legacyEventCount,
    ...(auditCheck.ok ? {} : { auditFailureDetail: auditCheck.reason }),
    tamperedMemoryCount,
  };

  const unsignedManifest: Omit<BackupManifest, "manifestSignature"> = {
    purpose: BACKUP_MANIFEST_PURPOSE,
    version: BACKUP_MANIFEST_VERSION,
    createdAt: now.toISOString(),
    source,
    integrity,
    files,
  };
  const manifest: BackupManifest = {
    ...unsignedManifest,
    manifestSignature: signBackupManifest(
      unsignedManifest,
      getLocalApprovalSigningSecret()
    ),
  };

  const manifestPath = path.join(backupDir, BACKUP_MANIFEST_FILENAME);
  writePrivateFileAtomic(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

  const allIntegrityChecksPassed =
    integrity.sqliteQuickCheckOk &&
    integrity.auditChainOk &&
    integrity.legacyEventCount === 0 &&
    integrity.tamperedMemoryCount === 0;

  return {
    backupDir,
    manifestPath,
    manifest,
    source,
    allIntegrityChecksPassed,
  };
}

/**
 * Verifies a backup folder against its HMAC-signed `backup-manifest.json`,
 * failing closed on missing files, symlinks, altered SHA-256 hashes, invalid
 * manifest HMAC, failed recorded integrity checks, or SQLite corruption.
 *
 * @param backupDir Path to the backup folder to verify.
 * @returns Verification result and checked file count.
 *
 * SIDE EFFECT: Reads files from `backupDir`, opens the snapshot read-only in
 * SQLite for `PRAGMA quick_check`, and reads APPROVAL_SIGNING_SECRET.
 */
export function verifyBackupManifest(backupDir: string): VerifyBackupManifestResult {
  const resolvedDir = path.resolve(backupDir);
  const manifestPath = path.join(resolvedDir, BACKUP_MANIFEST_FILENAME);

  if (!isRegularNonSymlinkFile(manifestPath)) {
    return {
      ok: false,
      backupDir: resolvedDir,
      checkedFiles: 0,
      reason: `Backup manifest not found (or is not a regular file) at ${manifestPath}.`,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  } catch {
    return {
      ok: false,
      backupDir: resolvedDir,
      checkedFiles: 0,
      reason: "Backup manifest is not valid JSON.",
    };
  }

  if (
    !parsed ||
    typeof parsed !== "object" ||
    (parsed as { purpose?: unknown }).purpose !== BACKUP_MANIFEST_PURPOSE ||
    (parsed as { version?: unknown }).version !== BACKUP_MANIFEST_VERSION ||
    !Array.isArray((parsed as { files?: unknown }).files) ||
    typeof (parsed as { manifestSignature?: unknown }).manifestSignature !== "string"
  ) {
    return {
      ok: false,
      backupDir: resolvedDir,
      checkedFiles: 0,
      reason: "Backup manifest format is invalid, unsupported, or unsigned.",
    };
  }

  const manifest = parsed as BackupManifest;
  if (manifest.files.length === 0) {
    return {
      ok: false,
      backupDir: resolvedDir,
      checkedFiles: 0,
      manifest,
      reason: "Backup manifest lists no files.",
    };
  }

  // Verify the manifest's own HMAC signature first so an attacker cannot
  // modify a backed-up database and recompute its SHA-256 in the manifest.
  const { manifestSignature, ...unsigned } = manifest;
  const expectedSig = Buffer.from(
    signBackupManifest(unsigned, getLocalApprovalSigningSecret()),
    "utf8"
  );
  const actualSig = Buffer.from(manifestSignature, "utf8");
  if (
    expectedSig.length !== actualSig.length ||
    !crypto.timingSafeEqual(expectedSig, actualSig)
  ) {
    return {
      ok: false,
      backupDir: resolvedDir,
      checkedFiles: 0,
      manifest,
      reason: "Backup manifest HMAC signature failed verification.",
    };
  }

  if (
    !manifest.integrity ||
    !manifest.integrity.sqliteQuickCheckOk ||
    !manifest.integrity.auditChainOk ||
    manifest.integrity.legacyEventCount > 0 ||
    manifest.integrity.tamperedMemoryCount > 0
  ) {
    return {
      ok: false,
      backupDir: resolvedDir,
      checkedFiles: 0,
      manifest,
      reason: "Backup manifest recorded failed integrity checks at capture time.",
    };
  }

  let checkedFiles = 0;
  let sawDatabaseFile = false;

  for (const entry of manifest.files) {
    if (
      !entry ||
      typeof entry.name !== "string" ||
      !isSafeBackupFilename(entry.name) ||
      typeof entry.sha256 !== "string" ||
      !/^[a-f0-9]{64}$/i.test(entry.sha256)
    ) {
      return {
        ok: false,
        backupDir: resolvedDir,
        checkedFiles,
        manifest,
        reason: `Backup manifest contains an invalid file entry: ${String(entry?.name ?? "(unknown)")}.`,
      };
    }

    const filePath = path.join(resolvedDir, entry.name);
    if (!fs.existsSync(filePath)) {
      return {
        ok: false,
        backupDir: resolvedDir,
        checkedFiles,
        manifest,
        reason: `Missing backup file: ${entry.name}.`,
      };
    }
    if (!isRegularNonSymlinkFile(filePath)) {
      return {
        ok: false,
        backupDir: resolvedDir,
        checkedFiles,
        manifest,
        reason: `Backup entry ${entry.name} is a symlink or non-regular file (refused).`,
      };
    }

    const actual = sha256File(filePath);
    const expectedBuf = Buffer.from(entry.sha256.toLowerCase(), "hex");
    const actualBuf = Buffer.from(actual.sha256.toLowerCase(), "hex");
    if (
      expectedBuf.length !== actualBuf.length ||
      !crypto.timingSafeEqual(expectedBuf, actualBuf)
    ) {
      return {
        ok: false,
        backupDir: resolvedDir,
        checkedFiles,
        manifest,
        reason: `File ${entry.name} failed SHA-256 check (file may have been altered or damaged).`,
      };
    }

    if (entry.name === BACKUP_DB_FILENAME) {
      sawDatabaseFile = true;
      if (!runSqliteQuickCheck(filePath)) {
        return {
          ok: false,
          backupDir: resolvedDir,
          checkedFiles,
          manifest,
          reason: `SQLite quick_check failed for ${BACKUP_DB_FILENAME}.`,
        };
      }
    }

    checkedFiles += 1;
  }

  if (!sawDatabaseFile) {
    return {
      ok: false,
      backupDir: resolvedDir,
      checkedFiles,
      manifest,
      reason: `Backup manifest is missing required database snapshot (${BACKUP_DB_FILENAME}).`,
    };
  }

  return {
    ok: true,
    backupDir: resolvedDir,
    checkedFiles,
    manifest,
  };
}

/**
 * Formats the plain-English 3-line backup receipt matching 02-UX-SPEC.md
 * Recommendation 3 (NO_COLOR=1 friendly, no ANSI escapes).
 *
 * @param result Backup creation result.
 * @returns Plain-English multi-line receipt.
 *
 * PURE: No side effects.
 */
export function formatBackupReceipt(result: CreateVerifiedBackupResult): string {
  const { backupDir, manifest, source, allIntegrityChecksPassed } = result;
  const issues: string[] = [];

  if (!manifest.integrity.sqliteQuickCheckOk) {
    issues.push("SQLite snapshot quick_check failed");
  }
  if (!manifest.integrity.auditChainOk) {
    issues.push(
      manifest.integrity.auditFailureDetail ??
        "audit log integrity check failed"
    );
  }
  if (manifest.integrity.legacyEventCount > 0) {
    issues.push(
      `${manifest.integrity.legacyEventCount} unsigned audit event(s) present`
    );
  }
  if (manifest.integrity.tamperedMemoryCount > 0) {
    issues.push(
      `${manifest.integrity.tamperedMemoryCount} memory item(s) failed tamper check`
    );
  }

  const businessLine = source.isEmpty
    ? "Business       [EMPTY] No businesses, tasks, or workers found in this folder"
    : `Business       ${
        source.enterprises.length > 0 ? source.enterprises.join(", ") : "(unnamed)"
      } (${source.taskCount} task${source.taskCount === 1 ? "" : "s"} · ${source.workerCount} worker${
        source.workerCount === 1 ? "" : "s"
      })`;

  const integrityLine = allIntegrityChecksPassed
    ? "Integrity      Verified (SQLite snapshot + audit chain OK)"
    : `Integrity      [ALERT] ${issues.join("; ")}`;

  const reminderLine =
    "Next step      Store this backup folder and your APPROVAL_SIGNING_SECRET_FILE in a safe encrypted place (never commit them to Git).";

  return [
    `Source folder  ${source.dataDirectory}`,
    businessLine,
    `Backup saved   ${backupDir}`,
    integrityLine,
    reminderLine,
  ].join("\n");
}

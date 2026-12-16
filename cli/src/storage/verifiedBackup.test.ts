import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  BACKUP_DB_FILENAME,
  BACKUP_EVENTS_FILENAME,
  BACKUP_MANIFEST_FILENAME,
  createVerifiedBackup,
  formatBackupReceipt,
  verifyBackupManifest,
} from "./verifiedBackup";
import {
  appendRuntimeEventToStore,
  clearRuntimeEventStore,
} from "../runtime/runtimeEventStore";
import { clearOperationalMemory } from "../memory/operationalMemoryStore";

describe("verifiedBackup", () => {
  let tempRoot: string;

  beforeEach(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "arturo-backup-test-"));
    clearRuntimeEventStore();
    clearOperationalMemory();
  });

  afterEach(() => {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  it("creates a consistent SQLite snapshot and HMAC-signed SHA-256 manifest that verifies cleanly", async () => {
    appendRuntimeEventToStore({
      id: "evt-backup-1",
      level: "info",
      message: "Backup test task created",
      timestamp: Date.now(),
      type: "job.created",
      payload: {
        jobId: "task-backup-1",
        worker: "Backup Tester",
      },
    });

    const targetDir = path.join(tempRoot, "snap-1");
    const result = await createVerifiedBackup({
      targetDir,
      dataDirectory: tempRoot,
    });

    expect(result.allIntegrityChecksPassed).toBe(true);
    expect(fs.existsSync(path.join(targetDir, BACKUP_DB_FILENAME))).toBe(true);
    expect(fs.existsSync(path.join(targetDir, BACKUP_MANIFEST_FILENAME))).toBe(true);
    expect(result.manifest.integrity.sqliteQuickCheckOk).toBe(true);
    expect(result.manifest.integrity.auditChainOk).toBe(true);
    expect(result.manifest.integrity.tamperedMemoryCount).toBe(0);
    expect(result.manifest.manifestSignature).toMatch(/^[a-f0-9]{64}$/);

    const verification = verifyBackupManifest(targetDir);
    expect(verification.ok).toBe(true);
    expect(verification.checkedFiles).toBeGreaterThanOrEqual(1);

    const receipt = formatBackupReceipt(result);
    expect(receipt).toContain("Source folder");
    expect(receipt).toContain("Business");
    expect(receipt).toContain("Backup saved");
    expect(receipt).toContain("Verified (SQLite snapshot + audit chain OK)");
    expect(receipt).toContain("APPROVAL_SIGNING_SECRET_FILE");
  });

  it("refuses to back up an empty database when rejectEmpty is true (Defect #5)", async () => {
    const targetDir = path.join(tempRoot, "snap-empty-refused");
    await expect(
      createVerifiedBackup({
        targetDir,
        dataDirectory: tempRoot,
        rejectEmpty: true,
      })
    ).rejects.toThrow(/empty Arturo database.*ARTURO_DATA_DIRECTORY/s);
    expect(fs.existsSync(targetDir)).toBe(false);
  });

  it("includes runtime-events.json when present in dataDirectory", async () => {
    const eventsPath = path.join(tempRoot, BACKUP_EVENTS_FILENAME);
    fs.writeFileSync(eventsPath, JSON.stringify({ nextSequence: 1, events: [] }));

    const targetDir = path.join(tempRoot, "snap-with-events");
    const result = await createVerifiedBackup({
      targetDir,
      dataDirectory: tempRoot,
    });

    expect(result.manifest.files.map((f) => f.name)).toEqual([
      BACKUP_DB_FILENAME,
      BACKUP_EVENTS_FILENAME,
    ]);
    expect(verifyBackupManifest(targetDir).ok).toBe(true);
  });

  it("fails closed when a backed-up file is tampered with", async () => {
    const targetDir = path.join(tempRoot, "snap-tampered");
    await createVerifiedBackup({
      targetDir,
      dataDirectory: tempRoot,
    });

    const dbPath = path.join(targetDir, BACKUP_DB_FILENAME);
    fs.appendFileSync(dbPath, Buffer.from("tampered-bytes"));

    const verification = verifyBackupManifest(targetDir);
    expect(verification.ok).toBe(false);
    expect(verification.reason).toContain("failed SHA-256 check");
  });

  it("fails closed even if an attacker modifies BOTH the DB file and its SHA-256 in the manifest", async () => {
    const targetDir = path.join(tempRoot, "snap-forged-manifest");
    const created = await createVerifiedBackup({
      targetDir,
      dataDirectory: tempRoot,
    });

    const dbPath = path.join(targetDir, BACKUP_DB_FILENAME);
    fs.appendFileSync(dbPath, Buffer.from("tampered-bytes"));
    const forgedSha = crypto.createHash("sha256").update(fs.readFileSync(dbPath)).digest("hex");
    const forgedManifest = {
      ...created.manifest,
      files: created.manifest.files.map((f) =>
        f.name === BACKUP_DB_FILENAME ? { ...f, sha256: forgedSha } : f
      ),
    };
    fs.writeFileSync(
      path.join(targetDir, BACKUP_MANIFEST_FILENAME),
      JSON.stringify(forgedManifest, null, 2)
    );

    const verification = verifyBackupManifest(targetDir);
    expect(verification.ok).toBe(false);
    expect(verification.reason).toContain("HMAC signature failed");
  });

  it("fails closed when a listed backup file is missing or replaced with a symlink", async () => {
    const targetDir = path.join(tempRoot, "snap-missing");
    await createVerifiedBackup({
      targetDir,
      dataDirectory: tempRoot,
    });

    const dbPath = path.join(targetDir, BACKUP_DB_FILENAME);
    const outsideCopy = path.join(tempRoot, "outside.db");
    fs.renameSync(dbPath, outsideCopy);

    const missingResult = verifyBackupManifest(targetDir);
    expect(missingResult.ok).toBe(false);
    expect(missingResult.reason).toContain("Missing backup file");

    // Replacing with a symlink pointing to the identical file must still fail closed!
    fs.symlinkSync(outsideCopy, dbPath);
    const symlinkResult = verifyBackupManifest(targetDir);
    expect(symlinkResult.ok).toBe(false);
    expect(symlinkResult.reason).toContain("symlink");
  });

  it("rejects unsigned or forged manifests with path traversal entries", () => {
    const targetDir = path.join(tempRoot, "snap-traversal");
    fs.mkdirSync(targetDir, { recursive: true });
    fs.writeFileSync(
      path.join(targetDir, BACKUP_MANIFEST_FILENAME),
      JSON.stringify({
        purpose: "arturo-backup-manifest",
        version: 1,
        createdAt: new Date().toISOString(),
        integrity: {
          sqliteQuickCheckOk: true,
          auditChainOk: true,
          auditEventCount: 0,
          legacyEventCount: 0,
          tamperedMemoryCount: 0,
        },
        files: [
          {
            name: "../outside.db",
            sizeBytes: 10,
            sha256: "a".repeat(64),
          },
        ],
      })
    );

    const verification = verifyBackupManifest(targetDir);
    expect(verification.ok).toBe(false);
  });
});

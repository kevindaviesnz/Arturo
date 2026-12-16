import "dotenv/config";
import path from "node:path";

import {
  createVerifiedBackup,
  formatBackupReceipt,
  verifyBackupManifest,
} from "../src/storage/verifiedBackup";

function printUsage(): void {
  console.log(
    [
      "Usage:",
      "  npm run backup                       Create a verified local backup snapshot",
      "  npm run backup -- --out <folder>     Save the backup snapshot to a specific folder",
      "  npm run backup -- --verify <folder>  Verify an existing backup folder's SHA-256 manifest",
      "  npm run backup -- --allow-empty      Allow snapshotting an empty database",
      "",
      "Tip: Set ARTURO_DATA_DIRECTORY=<folder> to back up a custom or sandbox data directory.",
    ].join("\n")
  );
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);

  if (args.includes("--help") || args.includes("-h")) {
    printUsage();
    return;
  }

  const verifyIndex = args.indexOf("--verify");
  if (verifyIndex !== -1) {
    const folder = args[verifyIndex + 1];
    if (!folder) {
      console.error("[ALERT] Please provide a backup folder after --verify.");
      process.exitCode = 1;
      return;
    }

    const result = verifyBackupManifest(path.resolve(folder));
    if (result.ok) {
      console.log(
        `Backup check   Verified (${result.checkedFiles} file(s) match SHA-256 manifest + SQLite quick_check OK)`
      );
      console.log(`Backup folder  ${result.backupDir}`);
      return;
    }

    console.error(`[ALERT] Backup verification FAILED: ${result.reason}`);
    process.exitCode = 1;
    return;
  }

  const outIndex = args.indexOf("--out");
  const targetDir = outIndex !== -1 ? args[outIndex + 1] : undefined;
  if (outIndex !== -1 && !targetDir) {
    console.error("[ALERT] Please provide a folder path after --out.");
    process.exitCode = 1;
    return;
  }

  const allowEmpty = args.includes("--allow-empty");
  const result = await createVerifiedBackup({
    targetDir,
    rejectEmpty: !allowEmpty,
  });
  console.log(formatBackupReceipt(result));

  if (!result.allIntegrityChecksPassed) {
    process.exitCode = 1;
  }
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[ALERT] Backup failed: ${message}`);
  process.exitCode = 1;
});

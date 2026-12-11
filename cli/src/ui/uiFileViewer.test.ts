import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { clearArtefacts, createArtefact } from "../artefacts/artefactStore";
import { clearEnterprises, createAndSaveEnterprise } from "../enterprise/enterpriseStore";
import { openFileInDesktopAppEntry, readFileContentEntry } from "./uiFileViewer";

describe("/file read and /file open", () => {
  let tmpDir: string;
  let enterpriseId: string;

  beforeEach(() => {
    clearArtefacts();
    clearEnterprises();
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "arturo-file-viewer-"));
    enterpriseId = createAndSaveEnterprise({
      name: "Test Co",
      mission: "Test mission.",
    }).id;
  });

  afterEach(() => {
    clearArtefacts();
    clearEnterprises();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("reads verified local JSON/text files safely, stripping ANSI escapes and truncating cleanly", () => {
    const filePath = path.join(tmpDir, "evidence.json");
    fs.writeFileSync(
      filePath,
      JSON.stringify({ note: "\x1b[31mALERT\x1b[0m\nLine 2", cve: "CVE-2026-21401" }, null, 2),
      "utf8"
    );
    const created = createArtefact({
      enterpriseId,
      name: "Live KEV Evidence",
      kind: "evidence",
      file: filePath,
      createdBy: "Researcher",
    });

    const entry = readFileContentEntry([created.id]);
    expect(entry.label).toBe("File");
    expect(entry.body).toContain("File: Live KEV Evidence (artefact-1@1) · verified on disk");
    expect(entry.body).toContain("CVE-2026-21401");
    expect(entry.body).not.toContain("\x1b");

    // Truncates large files with a helpful /file open tip
    const truncated = readFileContentEntry([`${created.id}@1`], { maxBytes: 24 });
    expect(truncated.body).toContain("Run /file open artefact-1@1");
  });

  it("refuses tampered files, remote URLs, and binary files cleanly on /file read", () => {
    // 1. Tampered file fails closed
    const filePath = path.join(tmpDir, "notes.txt");
    fs.writeFileSync(filePath, "original", "utf8");
    const localArt = createArtefact({
      enterpriseId,
      name: "Notes",
      kind: "evidence",
      file: filePath,
      createdBy: "Researcher",
    });
    fs.writeFileSync(filePath, "tampered!", "utf8");
    const tamperedRes = readFileContentEntry([localArt.id]);
    expect(tamperedRes.body).toContain("SHA-256 fingerprint mismatch");
    expect(tamperedRes.body).not.toContain("tampered!");

    // 2. Remote URL refused
    const urlArt = createArtefact({
      enterpriseId,
      name: "Remote PDF",
      kind: "evidence",
      uri: "https://example.com/report.pdf",
      createdBy: "Researcher",
    });
    const urlRes = readFileContentEntry([urlArt.id]);
    expect(urlRes.body).toContain("web link");

    // 3. Binary file prints friendly /file open tip
    const binPath = path.join(tmpDir, "photo.png");
    fs.writeFileSync(binPath, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    const binArt = createArtefact({
      enterpriseId,
      name: "Screenshot",
      kind: "design",
      file: binPath,
      createdBy: "Designer",
    });
    const binRes = readFileContentEntry([binArt.id]);
    expect(binRes.body).toContain("not a text file");
    expect(binRes.body).toContain(`/file open ${binArt.id}@1`);
  });

  it("opens verified non-executable local files via OS opener, and refuses executables, tampered files, and non-interactive sessions", () => {
    const jsonPath = path.join(tmpDir, "report.json");
    fs.writeFileSync(jsonPath, '{"ok":true}', "utf8");
    const jsonArt = createArtefact({
      enterpriseId,
      name: "Report",
      kind: "evidence",
      file: jsonPath,
      createdBy: "Researcher",
    });

    // Non-interactive terminal refuses desktop launch cleanly
    const headless = openFileInDesktopAppEntry([jsonArt.id], { interactive: false });
    expect(headless.body).toContain("non-interactive terminal");
    expect(headless.body).toContain(`/file read ${jsonArt.id}@1`);

    // Interactive macOS launch passes exact path with zero shell interpolation
    let launched: { cmd: string; args: readonly string[] } | undefined;
    const opened = openFileInDesktopAppEntry([jsonArt.id], {
      platform: "darwin",
      interactive: true,
      launch: (cmd, args) => {
        launched = { cmd, args };
      },
    });
    expect(launched).toEqual({ cmd: "open", args: [path.resolve(jsonPath)] });
    expect(opened.body).toContain("Opened Report (artefact-1@1)");

    // Executable/script extension refused fail-closed
    const scriptPath = path.join(tmpDir, "run-me.command");
    fs.writeFileSync(scriptPath, "#!/bin/sh\necho hi\n", "utf8");
    const scriptArt = createArtefact({
      enterpriseId,
      name: "Shell Script",
      kind: "other",
      file: scriptPath,
      createdBy: "Researcher",
    });
    let launchedScript = false;
    const refusedScript = openFileInDesktopAppEntry([scriptArt.id], {
      platform: "darwin",
      interactive: true,
      launch: () => {
        launchedScript = true;
      },
    });
    expect(launchedScript).toBe(false);
    expect(refusedScript.body).toContain("will not launch executable or script files");
  });
});

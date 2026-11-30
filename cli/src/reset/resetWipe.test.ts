import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { setUpBusiness } from "../clients/clientCommands";
import { clearWorkers } from "../control/workers";
import { clearEnterprises, listEnterprises } from "../enterprise/enterpriseStore";
import { clearApprovalChains, storeApprovalChain } from "../runtime/approvalChainStore";
import { loadAllResultSignOffs, saveResultSignOff } from "../storage/resultSignOffRepository";
import { resolveResetPaths } from "./resetPaths";
import { clearEverything, readResetMarker, writeResetMarker } from "./resetRegistry";
import { DEMO_RESET_REFUSAL, finishInterruptedReset, resetForDemonstration, runConfirmedWipe } from "./resetWipe";

describe("the wipe itself", () => {
  const reset = () => {
    clearEverything();
    clearWorkers();
    clearEnterprises();
    clearApprovalChains();
    fs.rmSync(resolveResetPaths().outsideDirectory, { recursive: true, force: true });
  };
  beforeEach(reset);
  afterEach(reset);

  it("writes the reset record outside the data folder before wiping, and leaves no marker", () => {
    expect(setUpBusiness(["Harbour Legal", "--owner", "Amy Wise", "--about", "A practice"]).created).toBe(true);
    const outcome = runConfirmedWipe({ operator: { name: "Amy Wise", verifiedOwner: true } });
    expect(outcome.wiped).toBe(true);
    if (!outcome.wiped) return;
    expect(outcome.recordPath.startsWith(resolveResetPaths().recordDirectory)).toBe(true);
    const record = JSON.parse(fs.readFileSync(outcome.recordPath, "utf8"));
    expect(record.businesses).toEqual(["Harbour Legal"]);
    expect(record.ranBy).toBe("Amy Wise");
    // The key is external in tests, so it is not rotated and the fingerprint is kept.
    expect(record.signingKey).toHaveProperty("fingerprintAfter");
    expect(listEnterprises()).toHaveLength(0);
    expect(readResetMarker()).toBeUndefined();
  });

  it("wipes nothing when the reset record can't be written", () => {
    expect(setUpBusiness(["Harbour Legal", "--owner", "Amy Wise", "--about", "A practice"]).created).toBe(true);
    fs.mkdirSync(resolveResetPaths().outsideDirectory, { recursive: true });
    fs.writeFileSync(resolveResetPaths().recordDirectory, "not a folder");
    const outcome = runConfirmedWipe({ operator: { name: "Amy Wise", verifiedOwner: true } });
    expect(outcome.wiped).toBe(false);
    expect(!outcome.wiped && outcome.refused).toContain("Couldn't write the reset record, so nothing was deleted.");
    expect(listEnterprises()).toHaveLength(1);
  });

  it("finishes a wipe that stopped part-way at the next start", () => {
    expect(setUpBusiness(["Harbour Legal", "--owner", "Amy Wise", "--about", "A practice"]).created).toBe(true);
    expect(finishInterruptedReset()).toBeUndefined();
    expect(listEnterprises()).toHaveLength(1);
    const recordDir = resolveResetPaths().recordDirectory;
    fs.mkdirSync(recordDir, { recursive: true });
    const recordPath = path.join(recordDir, "interrupted.json");
    fs.writeFileSync(recordPath, JSON.stringify({ ranBy: "Amy Wise" }));
    writeResetMarker({ startedAt: Date.now(), recordPath });
    expect(finishInterruptedReset()).toContain("A wipe that stopped part-way has been finished.");
    expect(listEnterprises()).toHaveLength(0);
    expect(readResetMarker()).toBeUndefined();
  });

  it("refuses the demonstration reset once anything is signed", () => {
    expect(setUpBusiness(["Harbour Legal", "--owner", "Amy Wise", "--about", "A practice"]).created).toBe(true);
    saveResultSignOff({ jobId: "task-1", jobCreatedAt: 1, worker: "Amy Wise", resultSha256: "abc", timestamp: 1, signature: "s" });
    expect(resetForDemonstration()).toEqual({ wiped: false, refused: DEMO_RESET_REFUSAL });
    expect(loadAllResultSignOffs()).toHaveLength(1);
    expect(listEnterprises()).toHaveLength(1);
  });

  it("refuses the demonstration reset once a go-ahead is recorded", () => {
    storeApprovalChain({ jobId: "task-2", requiredApprovals: 1, status: "approved", decisions: [{ worker: "Amy Wise", decision: "approved", timestamp: 1 }] });
    expect(resetForDemonstration().wiped).toBe(false);
  });

  it("lets the demonstration reset wipe when nothing is signed", () => {
    expect(setUpBusiness(["Harbour Legal", "--owner", "Amy Wise", "--about", "A practice"]).created).toBe(true);
    expect(resetForDemonstration().wiped).toBe(true);
    expect(listEnterprises()).toHaveLength(0);
  });
});

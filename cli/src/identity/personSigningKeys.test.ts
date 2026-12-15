import { afterEach, describe, expect, it } from "vitest";

import {
  clearPersonSigningKeys,
  clearUnlockedPersonKeys,
  enrollPersonSigningKey,
  formatPersonalKeySummaryForAccount,
  getPersonSigningKey,
  lockPersonSigningKey,
  revokePersonSigningKey,
  rotatePersonSigningKey,
  signPayloadWithPersonalKey,
  unlockPersonSigningKey,
  verifyPersonalKeySignature,
} from "./personSigningKeys";
import {
  clearApprovalChains,
  addApprovalDecision,
  storeApprovalChain,
} from "../runtime/approvalChainStore";
import { createSignedApprovalDecision } from "../runtime/approvalDecisionSigning";
import { computeApprovalJobContentHash } from "../runtime/approvalJobBinding";
import { resolveApprovalGate } from "../runtime/approvalGate";
import {
  approveJobInChain,
  createJobApprovalChain,
  getRuntimeApprovalSigningSecret,
} from "../runtime/approvalRuntime";
import { clearJobs, enqueueJob } from "../runtime/jobQueue";
import { runtimeDb } from "../storage/runtimeDatabase";
import { setUpBusiness } from "../clients/clientCommands";
import { clearEnterprises, listEnterprises } from "../enterprise/enterpriseStore";
import { clearWorkers } from "../control/workers";
import { clearSignIn, turnOnSignIn } from "./companySignIn";

describe("H2: personal Ed25519 signing keys, rotation, revocation, and co-signed approvals", () => {
  afterEach(() => {
    clearPersonSigningKeys();
    clearApprovalChains();
    clearJobs();
    clearSignIn();
    clearWorkers();
    clearEnterprises();
    runtimeDb.prepare("DELETE FROM enterprise_worker_memberships").run();
    runtimeDb.prepare("DELETE FROM enterprise_user_memberships").run();
    runtimeDb.prepare("DELETE FROM identity_users").run();
    runtimeDb.prepare("DELETE FROM identity_sessions").run();
  });

  it("enrols, unlocks, rotates without breaking historical signatures, and rejects revoked or tampered keys", () => {
    const enrolled = enrollPersonSigningKey({
      enterpriseId: "enterprise-1",
      personName: "Principal Lawyer",
      password: "StrongPassword-2026!",
      confirmedBy: "Principal Lawyer",
      now: Date.UTC(2026, 11, 15, 0, 0, 0),
    });
    expect(enrolled.ok).toBe(true);
    if (!enrolled.ok) return;
    const key1 = enrolled.record.keyId;
    expect(key1).toMatch(/^key-[0-9a-f]{12}$/);
    expect(enrolled.record.encryptedPrivateKey.scryptParams).toEqual({ N: 32768, r: 8, p: 1 });
    expect(enrolled.record.encryptedPrivateKey.aadBound).toBe(true);

    // Plain-English /me summary shows active personal key
    expect(formatPersonalKeySummaryForAccount("enterprise-1", "Principal Lawyer")).toContain(
      `Active (${key1}`
    );

    // Sign with key1
    const payload = JSON.stringify({ purpose: "test", text: "approved draft" });
    const sig1 = signPayloadWithPersonalKey("enterprise-1", "Principal Lawyer", payload);
    expect(sig1?.keyId).toBe(key1);
    expect(verifyPersonalKeySignature(key1, payload, sig1!.signature, "Principal Lawyer", "enterprise-1").ok).toBe(true);
    // Wrong person name fails closed
    expect(verifyPersonalKeySignature(key1, payload, sig1!.signature, "Other Person", "enterprise-1").ok).toBe(false);
    // Cross-enterprise reuse fails closed
    expect(verifyPersonalKeySignature(key1, payload, sig1!.signature, "Principal Lawyer", "enterprise-2").ok).toBe(false);

    // Lock and verify wrong password fails while right password unlocks
    lockPersonSigningKey("enterprise-1", "Principal Lawyer");
    expect(signPayloadWithPersonalKey("enterprise-1", "Principal Lawyer", payload)).toBeUndefined();
    expect(
      unlockPersonSigningKey({
        enterpriseId: "enterprise-1",
        personName: "Principal Lawyer",
        password: "WrongPassword!",
      }).ok
    ).toBe(false);
    expect(
      unlockPersonSigningKey({
        enterpriseId: "enterprise-1",
        personName: "Principal Lawyer",
        password: "StrongPassword-2026!",
      }).ok
    ).toBe(true);

    // Rotate key -> old key becomes retired AND old signatures still verify!
    const rotated = rotatePersonSigningKey({
      enterpriseId: "enterprise-1",
      personName: "Principal Lawyer",
      newPassword: "NewStrongPassword-2026!",
      confirmedBy: "Principal Lawyer",
      now: Date.UTC(2026, 11, 16, 0, 0, 0),
    });
    expect(rotated.ok).toBe(true);
    if (!rotated.ok) return;
    const key2 = rotated.record.keyId;
    expect(key2).not.toBe(key1);

    const oldVerify = verifyPersonalKeySignature(key1, payload, sig1!.signature, "Principal Lawyer");
    expect(oldVerify.ok).toBe(true);
    if (oldVerify.ok) expect(oldVerify.keyStatus).toBe("retired");

    // Revoke key2 -> fails closed for both signing and verification
    const sig2 = signPayloadWithPersonalKey("enterprise-1", "Principal Lawyer", payload);
    expect(sig2?.keyId).toBe(key2);
    const revoked = revokePersonSigningKey({
      enterpriseId: "enterprise-1",
      keyId: key2,
      revokedBy: "Principal Lawyer",
      reason: "Laptop lost",
    });
    expect(revoked.ok).toBe(true);
    expect(signPayloadWithPersonalKey("enterprise-1", "Principal Lawyer", payload)).toBeUndefined();
    const revVerify = verifyPersonalKeySignature(key2, payload, sig2!.signature, "Principal Lawyer");
    expect(revVerify.ok).toBe(false);
    expect(formatPersonalKeySummaryForAccount("enterprise-1", "Principal Lawyer")).toContain(
      "[ALERT]"
    );

    // Tampering with public key in SQLite fails HMAC integrity check
    const rawRow = runtimeDb
      .prepare("SELECT record_json FROM person_signing_keys WHERE key_id = ?")
      .get(key1) as { record_json: string };
    const tampered = { ...JSON.parse(rawRow.record_json), personName: "Attacker" };
    runtimeDb
      .prepare("UPDATE person_signing_keys SET record_json = ? WHERE key_id = ?")
      .run(JSON.stringify(tampered), key1);
    expect(getPersonSigningKey(key1)?.verified).toBe(false);
    expect(verifyPersonalKeySignature(key1, payload, sig1!.signature).ok).toBe(false);
  });

  it("co-signs approval decisions when a personal key is unlocked and verifies them in resolveApprovalGate", () => {
    const enrolled = enrollPersonSigningKey({
      enterpriseId: "enterprise-1",
      personName: "Principal Lawyer",
      password: "StrongPassword-2026!",
      confirmedBy: "Principal Lawyer",
    });
    expect(enrolled.ok).toBe(true);
    if (!enrolled.ok) return;

    const job = enqueueJob("Review contract clauses", "Contract Reviewer", {
      enterpriseId: "enterprise-1",
      requiredCapabilities: ["analysis"],
    });
    createJobApprovalChain(job.id, 1);
    const chain = approveJobInChain(job.id, "Principal Lawyer");

    expect(chain.decisions[0]?.personalKeyId).toBe(enrolled.record.keyId);
    expect(chain.decisions[0]?.personalSignature).toBeTruthy();
    expect(resolveApprovalGate(job, chain, true)).toBe("approved");

    // Tampering with personalSignature fails closed
    const badChain = {
      ...chain,
      decisions: chain.decisions.map((d) => ({ ...d, personalSignature: "00".repeat(64) })),
    };
    expect(resolveApprovalGate(job, badChain, true)).toBe("rejected");

    clearUnlockedPersonKeys();
  });

  it("defends against personal-key downgrade stripping and locked-key approvals", () => {
    const enrolledAt = Date.UTC(2026, 11, 15, 0, 0, 0);
    const enrolled = enrollPersonSigningKey({
      enterpriseId: "enterprise-1",
      personName: "Principal Lawyer",
      password: "StrongPassword-2026!",
      confirmedBy: "Principal Lawyer",
      now: enrolledAt,
    });
    expect(enrolled.ok).toBe(true);

    const job = enqueueJob("Send tax filing", "Tax Assistant", {
      enterpriseId: "enterprise-1",
      requiredCapabilities: ["analysis"],
    });
    const signedReqChain = createJobApprovalChain(job.id, 1);

    // Locking the key causes approveJobInChain to refuse fail-closed
    lockPersonSigningKey("enterprise-1", "Principal Lawyer");
    expect(() => approveJobInChain(job.id, "Principal Lawyer")).toThrow(
      /active personal signing key that is locked/i
    );

    // Even an attacker holding APPROVAL_SIGNING_SECRET cannot strip personalKeyId/personalSignature
    const secret = getRuntimeApprovalSigningSecret();
    const contentHash = computeApprovalJobContentHash(job);
    const forgedHmacOnlyDecision = createSignedApprovalDecision(
      {
        worker: "Principal Lawyer",
        decision: "approved",
        timestamp: enrolledAt + 60_000,
        jobContentHash: contentHash,
      },
      job.id,
      secret
    );
    const forgedChain = storeApprovalChain(addApprovalDecision(signedReqChain, forgedHmacOnlyDecision));
    expect(resolveApprovalGate(job, forgedChain, true)).toBe("rejected");
  });

  it("refuses non-owner enrolment and revocation when business sign-in is enabled", () => {
    expect(
      setUpBusiness(["Harbour Legal Key Test", "--owner", "Principal Lawyer", "--about", "Commercial advice."]).created
    ).toBe(true);
    const enterpriseId = listEnterprises()[0]!.id;
    const turned = turnOnSignIn({
      enterpriseId,
      owner: "Principal Lawyer",
    });
    expect("refused" in turned).toBe(false);

    const nonOwnerEnroll = enrollPersonSigningKey({
      enterpriseId,
      personName: "Junior Clerk",
      password: "ClerkPassword-2026!",
      confirmedBy: "Junior Clerk",
    });
    expect(nonOwnerEnroll.ok).toBe(false);

    const ownerEnroll = enrollPersonSigningKey({
      enterpriseId,
      personName: "Junior Clerk",
      password: "ClerkPassword-2026!",
      confirmedBy: "Principal Lawyer",
    });
    expect(ownerEnroll.ok).toBe(true);
    if (!ownerEnroll.ok) return;

    const nonOwnerRevoke = revokePersonSigningKey({
      enterpriseId,
      keyId: ownerEnroll.record.keyId,
      revokedBy: "Junior Clerk",
      reason: "Attempted self-revoke",
    });
    expect(nonOwnerRevoke.ok).toBe(false);
  });
});

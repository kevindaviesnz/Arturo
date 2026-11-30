import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { setUpBusiness } from "../clients/clientCommands";
import { clearWorkers } from "../control/workers";
import { clearEnterprises, listEnterprises } from "../enterprise/enterpriseStore";
import { accountFromSession, clearSignIn, clearSignInGuesses, redeemInvite, signIn, turnOnSignIn } from "../identity/companySignIn";
import { setClaimOnceSenderForTests, type ClaimOnceMail } from "../offterminal/claimOnceEmail";
import { saveKeepSignedRecordsRow } from "../storage/keepSignedRecordsRepository";
import {
  cancelKeepLoosening,
  clearKeepSignedRecords,
  getKeepStanding,
  keepLooseningWaitMs,
  requestKeepLoosening,
  tightenKeepSignedRecords,
} from "./keepSignedRecords";

const PASSWORD = "a long enough password";

function owner() {
  expect(setUpBusiness(["Harbour Legal", "--owner", "Amy Wise", "--about", "A practice"]).created).toBe(true);
  const enterpriseId = listEnterprises()[0].id;
  const turned = turnOnSignIn({ enterpriseId, owner: "Amy Wise" });
  if ("refused" in turned) throw new Error(turned.refused);
  const joined = redeemInvite({ code: turned.code, password: PASSWORD });
  if ("refused" in joined) throw new Error(joined.refused);
  const session = signIn({ name: "Amy Wise", password: PASSWORD, from: "test" });
  if ("refused" in session) throw new Error(session.refused);
  return { enterpriseId, actor: accountFromSession(session.token) };
}

describe("keep signed records", () => {
  const sent: ClaimOnceMail[] = [];
  const reset = () => {
    sent.length = 0;
    setClaimOnceSenderForTests(undefined);
    clearKeepSignedRecords();
    clearSignIn();
    clearSignInGuesses();
    clearWorkers();
    clearEnterprises();
  };
  beforeEach(reset);
  afterEach(reset);

  it("is off until the owner switches it on, which takes effect at once", () => {
    const { enterpriseId, actor } = owner();
    expect(getKeepStanding(enterpriseId).keep).toBe(false);
    expect(tightenKeepSignedRecords({ enterpriseId, what: "keep-on", actor: undefined })).toHaveProperty("refused");
    expect(getKeepStanding(enterpriseId).keep).toBe(false);
    expect(tightenKeepSignedRecords({ enterpriseId, what: "keep-on", actor })).toHaveProperty("message");
    expect(getKeepStanding(enterpriseId)).toMatchObject({ keep: true, legalHold: false, state: "verified" });
  });

  it("fails closed, as kept and on hold, when the setting does not verify", () => {
    const { enterpriseId, actor } = owner();
    tightenKeepSignedRecords({ enterpriseId, what: "keep-on", actor });
    saveKeepSignedRecordsRow(enterpriseId, JSON.stringify({ enterpriseId, keep: false, legalHold: false, version: 9, signature: "forged" }));
    expect(getKeepStanding(enterpriseId)).toMatchObject({ keep: true, legalHold: true, state: "unverified" });
  });

  it("loosens only for the owner with a reason and an accepted notice, after the wait, and can be cancelled", async () => {
    const { enterpriseId, actor } = owner();
    tightenKeepSignedRecords({ enterpriseId, what: "keep-on", actor });
    const now = Date.now();

    expect(await requestKeepLoosening({ enterpriseId, change: "keep-off", actor: undefined, reason: "Matter closed", notifyTo: "amy@example.com", now })).toHaveProperty("refused");
    expect(await requestKeepLoosening({ enterpriseId, change: "keep-off", actor, reason: "yes", notifyTo: "amy@example.com", now })).toEqual({ refused: "Say why, in your own words, not only yes." });
    expect(await requestKeepLoosening({ enterpriseId, change: "keep-off", actor, reason: "Matter closed", notifyTo: "nobody", now })).toHaveProperty("refused");
    setClaimOnceSenderForTests(async () => "failed");
    expect(await requestKeepLoosening({ enterpriseId, change: "keep-off", actor, reason: "Matter closed", notifyTo: "amy@example.com", now })).toEqual({ refused: "The notice could not be sent, so nothing was changed." });
    expect(getKeepStanding(enterpriseId, now + keepLooseningWaitMs() + 1).keep).toBe(true);

    setClaimOnceSenderForTests(async (mail) => { sent.push(mail); return "accepted"; });
    const asked = await requestKeepLoosening({ enterpriseId, change: "keep-off", actor, reason: "Matter closed", notifyTo: "amy@example.com", now });
    expect(asked).toHaveProperty("message");
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe("amy@example.com");
    expect(getKeepStanding(enterpriseId, now + keepLooseningWaitMs() - 1).keep).toBe(true);
    expect(getKeepStanding(enterpriseId, now + keepLooseningWaitMs()).keep).toBe(false);

    expect(cancelKeepLoosening({ enterpriseId, as: "Nobody Here", now: now + 1 })).toHaveProperty("refused");
    expect(cancelKeepLoosening({ enterpriseId, as: "Amy Wise", now: now + 1 })).toEqual({ message: "The change was cancelled. Nothing was loosened." });
    expect(getKeepStanding(enterpriseId, now + keepLooseningWaitMs() + 1).keep).toBe(true);
  });

  it("records a legal hold at once, and lifting it needs the wait", async () => {
    const { enterpriseId, actor } = owner();
    expect(tightenKeepSignedRecords({ enterpriseId, what: "legal-hold", actor, note: "IRD audit" })).toHaveProperty("message");
    expect(getKeepStanding(enterpriseId).legalHold).toBe(true);
    setClaimOnceSenderForTests(async () => "accepted");
    const now = Date.now();
    expect(await requestKeepLoosening({ enterpriseId, change: "lift-hold", actor, reason: "Audit finished", notifyTo: "amy@example.com", now })).toHaveProperty("message");
    expect(getKeepStanding(enterpriseId, now + 1).legalHold).toBe(true);
    expect(getKeepStanding(enterpriseId, now + keepLooseningWaitMs()).legalHold).toBe(false);
  });
});

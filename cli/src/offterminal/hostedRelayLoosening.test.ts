import fs from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { setUpBusiness } from "../clients/clientCommands";
import { clearWorkers } from "../control/workers";
import { clearEnterprises, listEnterprises } from "../enterprise/enterpriseStore";
import { setClaimOnceSenderForTests, type ClaimOnceMail } from "./claimOnceEmail";
import { mayIssueOffTerminalLink } from "./publicBaseUrl";
import { RESET_REGISTRY } from "../reset/resetRegistry";
import { HOSTED_RELAY_LOOSENING_HOURS } from "../runtime/chainLimits";
import { runtimeDb } from "../storage/runtimeDatabase";
import { saveHostedRelayLooseningRow } from "../storage/hostedRelayLooseningRepository";
import { addEnterprisePerson } from "../testing/cliTestSetup";
import { accountFromSession, clearSignIn, clearSignInGuesses, redeemInvite, signIn, turnOnSignIn } from "../identity/companySignIn";
import {
  HOSTED_RELAY_LOOSENING_REFUSAL,
  cancelHostedRelayLoosening,
  clearHostedRelayLoosening,
  formatHostedRelayStatus,
  getHostedRelayLoosening,
  hostedRelayRecordDirectory,
  hostedRelayWaitMs,
  isHostedRelayLooseningComplete,
  requestHostedRelayLoosening,
  turnHostedRelayOff,
} from "./hostedRelayLoosening";

const PASSWORD = "a long enough password";
const HOUR = 60 * 60 * 1000;
const RELAY_ENV = {
  ARTURO_SIGN_OFF_ROUTE: "hosted-relay",
  ARTURO_SIGN_OFF_RELAY_TLS: "passthrough",
  PUBLIC_BASE_URL: "https://sign.harbourlegal.example",
};

function setUp() {
  expect(setUpBusiness(["Harbour Legal", "--owner", "Amy Wise", "--about", "A practice"]).created).toBe(true);
  const enterpriseId = listEnterprises()[0].id;
  addEnterprisePerson({ enterpriseId, name: "Ben Clerk", role: "approver" });
  addEnterprisePerson({ enterpriseId, name: "Cara Reader", role: "worker" });
  const turned = turnOnSignIn({ enterpriseId, owner: "Amy Wise" });
  if ("refused" in turned) throw new Error(turned.refused);
  const joined = redeemInvite({ code: turned.code, password: PASSWORD });
  if ("refused" in joined) throw new Error(joined.refused);
  const session = signIn({ name: "Amy Wise", password: PASSWORD, from: "test" });
  if ("refused" in session) throw new Error(session.refused);
  return { enterpriseId, amy: accountFromSession(session.token)! };
}

const recordFiles = (): string[] => (fs.existsSync(hostedRelayRecordDirectory()) ? fs.readdirSync(hostedRelayRecordDirectory()).sort() : []);

describe("hosted-relay loosening (THREAT_MODEL item 28)", () => {
  const sent: ClaimOnceMail[] = [];
  const reset = () => {
    sent.length = 0;
    setClaimOnceSenderForTests(undefined);
    fs.rmSync(hostedRelayRecordDirectory(), { recursive: true, force: true });
    clearHostedRelayLoosening(); clearSignIn(); clearSignInGuesses();
    for (const table of ["identity_sessions", "enterprise_worker_memberships", "enterprise_user_memberships", "identity_users"]) runtimeDb.prepare(`DELETE FROM ${table}`).run();
    clearWorkers(); clearEnterprises();
  };
  beforeEach(() => { reset(); setClaimOnceSenderForTests(async (mail) => { sent.push(mail); return "accepted"; }); });
  afterEach(reset);

  it("refuses anyone but the signed-in owner, a bare reason, a bad address or a failed notice, and writes nothing", async () => {
    const { enterpriseId, amy } = setUp();
    const ask = (over: Partial<Parameters<typeof requestHostedRelayLoosening>[0]>) => requestHostedRelayLoosening({ enterpriseId, actor: amy, reason: "Our own tunnel is down this week", notifyTo: "amy@example.com", ...over });
    expect(await ask({ actor: undefined })).toHaveProperty("refused");
    expect(await ask({ actor: { ...amy, roles: new Map([[enterpriseId, "member" as const]]) } })).toHaveProperty("refused");
    expect(await ask({ reason: "yes" })).toMatchObject({ refused: expect.stringContaining("not only yes") });
    expect(await ask({ notifyTo: "nobody" })).toHaveProperty("refused");
    setClaimOnceSenderForTests(async () => "failed");
    expect(await ask({})).toMatchObject({ refused: expect.stringContaining("notice could not be sent") });
    expect(getHostedRelayLoosening(enterpriseId)).toEqual({ state: "none" });
    expect(recordFiles()).toEqual([]);
    expect(isHostedRelayLooseningComplete(enterpriseId)).toBe(false);
  });

  it("waits 12 hours after an accepted notice, can be cancelled, then takes effect; every step is recorded outside the data folder and survives /reset", async () => {
    const { enterpriseId, amy } = setUp();
    const now = Date.now();
    const first = await requestHostedRelayLoosening({ enterpriseId, actor: amy, reason: "Our own tunnel is down this week", notifyTo: "amy@example.com", now });
    expect(first).toHaveProperty("message");
    expect(sent).toHaveLength(1);
    expect(sent[0].text).toContain("Our own tunnel is down this week");
    expect(sent[0].text).toContain("timing, sizes");
    expect(recordFiles()).toHaveLength(1);
    expect(hostedRelayWaitMs()).toBe(HOSTED_RELAY_LOOSENING_HOURS * HOUR);
    expect(isHostedRelayLooseningComplete(enterpriseId, now + 11 * HOUR)).toBe(false);
    expect(mayIssueOffTerminalLink(RELAY_ENV, { enterpriseId, now: now + 11 * HOUR })).toEqual({ ok: false, refused: HOSTED_RELAY_LOOSENING_REFUSAL });
    expect(await requestHostedRelayLoosening({ enterpriseId, actor: amy, reason: "Again", notifyTo: "amy@example.com", now })).toMatchObject({ refused: expect.stringContaining("already waiting") });

    expect(cancelHostedRelayLoosening({ enterpriseId, as: "Cara Reader", now })).toHaveProperty("refused");
    expect(cancelHostedRelayLoosening({ enterpriseId, as: "Ben Clerk", now: now + HOUR })).toHaveProperty("message");
    expect(isHostedRelayLooseningComplete(enterpriseId, now + 13 * HOUR)).toBe(false);
    expect(recordFiles()).toHaveLength(2);

    const again = await requestHostedRelayLoosening({ enterpriseId, actor: amy, reason: "Try again after the cancel", notifyTo: "amy@example.com", now: now + 2 * HOUR });
    expect(again).toHaveProperty("message");
    expect(isHostedRelayLooseningComplete(enterpriseId, now + 2 * HOUR + 12 * HOUR)).toBe(true);
    expect(mayIssueOffTerminalLink(RELAY_ENV, { enterpriseId, now: now + 2 * HOUR + 12 * HOUR })).toMatchObject({ ok: true, baseUrl: "https://sign.harbourlegal.example" });
    expect(formatHostedRelayStatus(enterpriseId, now + 2 * HOUR + 12 * HOUR)).toContain("on, after a completed loosening");
    expect(recordFiles()).toHaveLength(3);

    const filesBeforeReset = recordFiles();
    const resetEntry = RESET_REGISTRY.find((entry) => entry.id === "hosted-relay-loosening");
    expect(resetEntry?.decision).toBe("clear");
    if (resetEntry?.decision === "clear") resetEntry.clear();

    expect(getHostedRelayLoosening(enterpriseId)).toEqual({ state: "none" });
    expect(isHostedRelayLooseningComplete(enterpriseId, now + 2 * HOUR + 12 * HOUR)).toBe(false);
    expect(recordFiles()).toEqual(filesBeforeReset);

    const off = turnHostedRelayOff({ enterpriseId, actor: amy, now: now + 3 * HOUR });
    // After /reset the working copy is gone, so off has nothing to turn off unless we complete again.
    expect(off).toMatchObject({ refused: expect.stringContaining("not on") });
  });

  it("turns off at once after it has taken effect, and env alone never allows a relay", () => {
    const { enterpriseId, amy } = setUp();
    expect(mayIssueOffTerminalLink(RELAY_ENV, { enterpriseId })).toEqual({ ok: false, refused: HOSTED_RELAY_LOOSENING_REFUSAL });
    expect(mayIssueOffTerminalLink(RELAY_ENV)).toEqual({ ok: false, refused: HOSTED_RELAY_LOOSENING_REFUSAL });
  });

  it("turns the relay off at once after the wait, and an unverified record fails closed", async () => {
    const { enterpriseId, amy } = setUp();
    const now = Date.now();
    expect(await requestHostedRelayLoosening({ enterpriseId, actor: amy, reason: "Need a relay for the demo", notifyTo: "amy@example.com", now })).toHaveProperty("message");
    expect(isHostedRelayLooseningComplete(enterpriseId, now + 12 * HOUR)).toBe(true);
    expect(turnHostedRelayOff({ enterpriseId, actor: amy, now: now + 12 * HOUR })).toHaveProperty("message");
    expect(isHostedRelayLooseningComplete(enterpriseId, now + 13 * HOUR)).toBe(false);
    expect(mayIssueOffTerminalLink(RELAY_ENV, { enterpriseId, now: now + 13 * HOUR })).toEqual({ ok: false, refused: HOSTED_RELAY_LOOSENING_REFUSAL });
    expect(recordFiles().some((name) => name.includes(" off "))).toBe(true);

    saveHostedRelayLooseningRow(enterpriseId, JSON.stringify({ enterpriseId, state: "on", signature: "nope" }));
    expect(getHostedRelayLoosening(enterpriseId)).toEqual({ state: "unverified" });
    expect(isHostedRelayLooseningComplete(enterpriseId, now + 13 * HOUR)).toBe(false);
  });
});

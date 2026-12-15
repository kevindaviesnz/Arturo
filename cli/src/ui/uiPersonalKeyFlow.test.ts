import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { setUpBusiness } from "../clients/clientCommands";
import { clearWorkers } from "../control/workers";
import { clearEnterprises, listEnterprises } from "../enterprise/enterpriseStore";
import {
  clearSignIn,
  redeemInvite,
  turnOnSignIn,
} from "../identity/companySignIn";
import {
  clearPersonSigningKeys,
  getUnlockedPersonalKeyId,
} from "../identity/personSigningKeys";
import { runtimeDb } from "../storage/runtimeDatabase";
import { isOwnerSignInSecret } from "./uiOwnerSignIn";
import {
  answerPersonalKeyPrompt,
  clearPersonalKeyPrompt,
  handleMyKeyCommand,
  isPersonalKeyFlowOpen,
  isPersonalKeySecret,
} from "./uiPersonalKeyFlow";
import { routeUiLine } from "./uiLineRouter";
import {
  activateTerminalSessionToken,
  clearTerminalUserSession,
  handleMeCommand,
} from "./uiUserSession";

function resetAll(): void {
  clearPersonalKeyPrompt();
  clearTerminalUserSession();
  clearPersonSigningKeys();
  clearSignIn();
  clearWorkers();
  clearEnterprises();
  runtimeDb.prepare("DELETE FROM enterprise_worker_memberships").run();
  runtimeDb.prepare("DELETE FROM enterprise_user_memberships").run();
  runtimeDb.prepare("DELETE FROM identity_users").run();
  runtimeDb.prepare("DELETE FROM identity_sessions").run();
}

describe("guided /my-key personal signing key flow", () => {
  const originalIsTTY = Object.getOwnPropertyDescriptor(process.stdin, "isTTY");

  beforeEach(() => {
    resetAll();
  });

  afterEach(() => {
    resetAll();
    if (originalIsTTY) {
      Object.defineProperty(process.stdin, "isTTY", originalIsTTY);
    } else {
      Object.defineProperty(process.stdin, "isTTY", { value: false, configurable: true });
    }
  });

  it("refuses /my-key cleanly when nobody is signed in", () => {
    const entries = handleMyKeyCommand([]);
    expect(entries[0]?.label).toBe("Sign in first");
    expect(entries[0]?.body).toContain("/sign-in");
  });

  it("guides an owner through enrol, lock, unlock, rotate, and revoke with hidden-password masking", async () => {
    Object.defineProperty(process.stdin, "isTTY", { value: true, configurable: true });

    expect(
      setUpBusiness(["Harbour Legal", "--owner", "Principal Lawyer", "--about", "Commercial law."]).created
    ).toBe(true);
    const enterpriseId = listEnterprises()[0]!.id;
    const turned = turnOnSignIn({ enterpriseId, owner: "Principal Lawyer" });
    if ("refused" in turned) throw new Error(turned.refused);
    const joined = redeemInvite({ code: turned.code, password: "OwnerSignInPassword-2026!" });
    if ("refused" in joined) throw new Error(joined.refused);
    activateTerminalSessionToken(joined.token);

    // /me advertises /my-key
    expect(handleMeCommand()[0]?.body).toContain("/my-key");

    // 1. Open /my-key menu -> choose 1 (Set up)
    const menu = await routeUiLine("/my-key");
    expect(isPersonalKeyFlowOpen()).toBe(true);
    expect(menu.entries[0]?.body).toContain("1. Set up your personal signing key");

    const askPw = await routeUiLine("1");
    expect(isPersonalKeySecret()).toBe(true);
    expect(isOwnerSignInSecret()).toBe(true);
    expect(askPw.entries[0]?.label).toBe("Protect your personal key");

    // 2. Enter password (even starting with "/" must be treated as password, not a command!)
    const confirmPw = await routeUiLine("/SecretKeyPass-2026!");
    expect(isPersonalKeySecret()).toBe(true);
    expect(confirmPw.entries[0]?.label).toBe("Confirm password");

    const enrolled = await routeUiLine("/SecretKeyPass-2026!");
    expect(isPersonalKeyFlowOpen()).toBe(false);
    expect(enrolled.entries[0]?.label).toBe("Personal key ready");
    const firstKeyId = getUnlockedPersonalKeyId(enterpriseId, "Principal Lawyer");
    expect(firstKeyId).toMatch(/^key-[0-9a-f]{12}$/);

    // 3. Lock via /my-key -> 1
    await routeUiLine("/my-key");
    const locked = await routeUiLine("1");
    expect(locked.entries[0]?.label).toBe("Personal key locked");
    expect(getUnlockedPersonalKeyId(enterpriseId, "Principal Lawyer")).toBeUndefined();

    // 4. Wrong unlock password fails closed; right password unlocks
    await routeUiLine("/my-key");
    await routeUiLine("1");
    expect(isPersonalKeySecret()).toBe(true);
    const badUnlock = await routeUiLine("WrongPassword!");
    expect(badUnlock.entries[0]?.label).toContain("[BLOCKED]");

    await routeUiLine("/my-key");
    await routeUiLine("1");
    const goodUnlock = await routeUiLine("/SecretKeyPass-2026!");
    expect(goodUnlock.entries[0]?.label).toBe("Personal key unlocked");
    expect(getUnlockedPersonalKeyId(enterpriseId, "Principal Lawyer")).toBe(firstKeyId);

    // 5. Rotate via /my-key -> 2
    await routeUiLine("/my-key");
    await routeUiLine("2");
    await routeUiLine("RotatedPass-2026!");
    const rotated = await routeUiLine("RotatedPass-2026!");
    expect(rotated.entries[0]?.label).toBe("Personal key replaced");
    const secondKeyId = getUnlockedPersonalKeyId(enterpriseId, "Principal Lawyer");
    expect(secondKeyId).toBeTruthy();
    expect(secondKeyId).not.toBe(firstKeyId);

    // 6. Revoke via /my-key -> 3
    await routeUiLine("/my-key");
    await routeUiLine("3");
    await routeUiLine("Laptop stolen");
    const revoked = await routeUiLine("yes");
    expect(revoked.entries[0]?.body).toContain("[ALERT]");
    expect(getUnlockedPersonalKeyId(enterpriseId, "Principal Lawyer")).toBeUndefined();
  });

  it("shows read-only status cleanly when non-interactive", () => {
    Object.defineProperty(process.stdin, "isTTY", { value: false, configurable: true });
    expect(
      setUpBusiness(["Harbour Legal", "--owner", "Principal Lawyer", "--about", "Commercial law."]).created
    ).toBe(true);
    const enterpriseId = listEnterprises()[0]!.id;
    const turned = turnOnSignIn({ enterpriseId, owner: "Principal Lawyer" });
    if ("refused" in turned) throw new Error(turned.refused);
    const joined = redeemInvite({ code: turned.code, password: "OwnerSignInPassword-2026!" });
    if ("refused" in joined) throw new Error(joined.refused);
    activateTerminalSessionToken(joined.token);

    const status = handleMyKeyCommand([]);
    expect(isPersonalKeyFlowOpen()).toBe(false);
    expect(status[0]?.body).toContain("Not set up");
    expect(status[0]?.body).toContain("Open an interactive terminal");
    expect(answerPersonalKeyPrompt("1")).toBeUndefined();
  });
});

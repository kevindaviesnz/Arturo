import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { setUpBusiness } from "../clients/clientCommands";
import { clearWorkers } from "../control/workers";
import { clearEnterprises, listEnterprises } from "../enterprise/enterpriseStore";
import { clearSignIn, clearSignInGuesses, redeemInvite, turnOnSignIn } from "../identity/companySignIn";
import { answerResetFlow, clearResetFlow } from "../ui/uiResetFlow";
import { clearKeepSignedRecords, getKeepStanding } from "./keepSignedRecords";
import { runKeepSignedRecordsCommand } from "./keepSignedRecordsCommand";

const PASSWORD = "a long enough password";

describe("/keep-signed-records", () => {
  const reset = () => {
    clearResetFlow();
    clearKeepSignedRecords();
    clearSignIn();
    clearSignInGuesses();
    clearWorkers();
    clearEnterprises();
  };
  beforeEach(() => {
    reset();
    setUpBusiness(["Harbour Legal", "--owner", "Amy Wise", "--about", "A practice"]);
    const enterpriseId = listEnterprises()[0].id;
    const turned = turnOnSignIn({ enterpriseId, owner: "Amy Wise" });
    if ("refused" in turned) throw new Error(turned.refused);
    redeemInvite({ code: turned.code, password: PASSWORD });
  });
  afterEach(reset);

  it("switches on only after the owner signs in", async () => {
    const enterpriseId = listEnterprises()[0].id;
    expect(runKeepSignedRecordsCommand(["on"])[0].label).toBe("Sign in as the owner");
    await answerResetFlow("Amy Wise");
    const done = await answerResetFlow(PASSWORD);
    expect(done?.[0].body).toContain("are now kept");
    expect(getKeepStanding(enterpriseId).keep).toBe(true);
    expect(runKeepSignedRecordsCommand(["status"])[0].body).toContain("are kept");
  });

  it("changes nothing on a wrong password", async () => {
    const enterpriseId = listEnterprises()[0].id;
    runKeepSignedRecordsCommand(["on"]);
    await answerResetFlow("Amy Wise");
    const done = await answerResetFlow("not the password at all");
    expect(done?.[0].label).toBe("Refused");
    expect(getKeepStanding(enterpriseId).keep).toBe(false);
  });

  it("asks for a note before a hold and a reason before switching off, without signing in", () => {
    expect(runKeepSignedRecordsCommand(["hold"])[0].label).toBe("Refused");
    expect(runKeepSignedRecordsCommand(["off"])[0].label).toBe("Refused");
    expect(runKeepSignedRecordsCommand(["sideways"])[0].body).toContain("Usage:");
  });
});

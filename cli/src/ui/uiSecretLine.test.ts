import { describe, expect, it } from "vitest";

import { SECRET_LINE_STAND_IN, dropFromReadlineHistory, maskEcho, treatSubmittedLine } from "./uiSecretLine";

describe("a secret line at the terminal", () => {
  it("is kept out of the history and shown only as a stand-in", () => {
    expect(treatSubmittedLine("hunter2 hunter2", true)).toEqual({ historyLine: undefined, shownAs: SECRET_LINE_STAND_IN });
    expect(treatSubmittedLine("/overview", false)).toEqual({ historyLine: "/overview", shownAs: "/overview" });
  });

  it("is not echoed as it is typed", () => {
    expect(maskEcho("s3cret", true)).toBe("");
    expect(maskEcho("\r\n", true)).toBe("\r\n");
    expect(maskEcho("s3cret", false)).toBe("s3cret");
  });

  it("is taken out of readline's own history", () => {
    const history = ["the password", "/overview"];
    dropFromReadlineHistory(history, "the password");
    expect(history).toEqual(["/overview"]);
  });
});

import { describe, expect, it } from "vitest";

import {
  createUnsupportedUiCommandEntry,
  findSimilarUiCommands,
  findUnknownUiFlags,
  formatUiEnterpriseDescription,
  getUiFlagValue,
  removeUiFlagPair,
  stripRepeatedNextAction,
} from "./uiFlagHelpers";

describe("uiFlagHelpers", () => {
  it("parses, validates, and removes UI flags cleanly", () => {
    const args = ["Harbour", "--daily=5", "--enterprise", "Harbour", "Legal", "--bogus", "1"];
    expect(findUnknownUiFlags(args, ["--daily", "--enterprise"])).toEqual(["--bogus"]);
    expect(getUiFlagValue(args, "--daily")).toBe("5");
    expect(getUiFlagValue(args, "--enterprise")).toBe("Harbour Legal");
    expect(removeUiFlagPair(args, "--enterprise")).toEqual(["Harbour", "--daily=5", "--bogus", "1"]);
  });

  it("suggests close primary commands for typos and formats descriptions", () => {
    expect(findSimilarUiCommands("/budgt")).toContain("/budget");
    const entry = createUnsupportedUiCommandEntry("/overvew");
    expect(entry.label).toBe("Unknown command");
    expect(entry.body).toContain("/overview");
    expect(formatUiEnterpriseDescription("  ")).toBe("(none)");
    expect(
      stripRepeatedNextAction([{ actor: "Arturo", label: "Done", body: "Ready.\n\nRun /staff now.\n" }])[0]?.body
    ).toBe("Ready.");
  });
});

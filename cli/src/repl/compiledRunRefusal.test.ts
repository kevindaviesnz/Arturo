import { afterEach, describe, expect, it, vi } from "vitest";

import { COMPILED_RUN_REFUSAL, handleRunCommand } from "./manualWorkflowCommands";

describe("the old compiled /run is retired (gap a)", () => {
  const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
  afterEach(() => { log.mockClear(); });

  it("refuses before anything is written, and points to /run --type", () => {
    handleRunCommand(["some-worker-workflow", "draft a letter"]);
    expect(log).toHaveBeenCalledWith(COMPILED_RUN_REFUSAL);
    expect(COMPILED_RUN_REFUSAL).toContain("/run --type");
    expect(COMPILED_RUN_REFUSAL).toContain("Nothing was started.");
  });

  it("prints usage when no workflow is named, and still mentions --type", () => {
    handleRunCommand([]);
    expect(log).toHaveBeenCalledWith('Usage: /run [--auto-workers] <workflow> "<task>" --type <work type>');
    expect(log).not.toHaveBeenCalledWith(COMPILED_RUN_REFUSAL);
  });
});

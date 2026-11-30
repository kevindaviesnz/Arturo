import { afterEach, describe, expect, it, vi } from "vitest";

import { clearEnterprises, createAndSaveEnterprise, listEnterprises } from "../enterprise/enterpriseStore";
import { listRuntimeEventStore } from "../runtime/runtimeEventStore";
import { handleResetCommand, OLDER_ROUTER_RESET_REFUSAL } from "./resetCommands";

describe("the older router's /reset", () => {
  afterEach(() => {
    clearEnterprises();
    vi.restoreAllMocks();
  });

  it("refuses and points to the maintained terminal, deleting nothing and broadcasting nothing", () => {
    createAndSaveEnterprise({ name: "Harbour Legal", mission: "Law." });
    const eventsBefore = listRuntimeEventStore().length;
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);

    handleResetCommand();

    expect(log).toHaveBeenCalledWith(OLDER_ROUTER_RESET_REFUSAL);
    expect(OLDER_ROUTER_RESET_REFUSAL).toContain("npm run ui");
    expect(OLDER_ROUTER_RESET_REFUSAL).toContain("Nothing was deleted");
    expect(listEnterprises()).toHaveLength(1);
    expect(listRuntimeEventStore()).toHaveLength(eventsBefore);
  });
});

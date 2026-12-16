import { describe, expect, it } from "vitest";

import type { BusinessFunctionDefinition } from "../business/businessFunctionDefinition";
import {
  createFunctionUsageText,
  formatMissingObjectiveWarning,
  formatUiBusinessFunctionCreated,
  formatUiBusinessFunctionDefinitionList,
  formatUiBusinessFunctionDescription,
  formatUiBusinessFunctionRuntime,
  formatUiBusinessFunctionUpdated,
} from "./uiFunctionFormatters";

const sampleFunction: BusinessFunctionDefinition = {
  id: "enterprise-1:intake",
  enterpriseId: "enterprise-1",
  label: "Client Intake",
  objective: "Sort incoming enquiries clearly.",
  description: "",
  status: "declared",
  runtimeId: undefined,
  executionMode: "manual",
  requiredArchetypes: [],
  inputs: [],
  outputs: [],
  successCriteria: [],
  policies: [],
  createdAt: Date.UTC(2026, 11, 16, 0, 0, 0),
  updatedAt: Date.UTC(2026, 11, 16, 0, 0, 0),
};

describe("uiFunctionFormatters", () => {
  it("formats usage, descriptions, lists, and missing-objective warnings", () => {
    expect(createFunctionUsageText()).toContain("/function create");
    expect(formatUiBusinessFunctionDescription(undefined)).toBe("(none)");
    expect(formatUiBusinessFunctionRuntime(sampleFunction)).toBe("(none)");
    expect(formatUiBusinessFunctionDefinitionList([])).toBe("No functions found.");
    expect(formatUiBusinessFunctionDefinitionList([sampleFunction])).toBe("1. Client Intake");

    expect(formatMissingObjectiveWarning(sampleFunction)).toEqual([]);
    expect(
      formatMissingObjectiveWarning({ ...sampleFunction, objective: "" }).join("\n")
    ).toContain("has no Objective");

    expect(formatUiBusinessFunctionCreated(sampleFunction, "Harbour Legal", "enterprise-1")).toContain(
      '/function inspect "Client Intake"'
    );
    expect(formatUiBusinessFunctionUpdated(sampleFunction)).toContain("Function updated.");
  });
});

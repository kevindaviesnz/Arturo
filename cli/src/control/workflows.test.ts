import {
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";

import {
  clearWorkflows,
  createCapabilityWorkflow,
  createPlannedWorkflow,
  createWorkflow,
  getWorkflow,
  listWorkflows,
} from "./workflows";
import { loadSavedWorkflow } from "../storage/workflowRepository";

beforeEach(() => {
  clearWorkflows();
});

describe("workflows", () => {
  it("creates and retrieves a workflow", () => {
    createWorkflow("demo", [
      "planner",
    ]);

    expect(
      getWorkflow("demo")
    ).toEqual({
      name: "demo",
      steps: ["planner"],
      mode: "worker",
    });
  });

  it("creates capability workflows", () => {
    createCapabilityWorkflow("blog", [
      "research",
      "writing",
      "human-review",
    ]);

    expect(
      getWorkflow("blog")
    ).toEqual({
      name: "blog",
      steps: [
        "research",
        "writing",
        "human-review",
      ],
      mode: "capability",
    });
  });

  it("clears workflows", () => {
    createWorkflow("demo", [
      "planner",
    ]);

    clearWorkflows();

    expect(listWorkflows()).toEqual([]);
  });

  it("persists planned workflows in SQLite so they survive restarts", () => {
    createPlannedWorkflow("story-production", {
      objective: "Write and polish children's stories.",
      steps: [
        { archetype: "creator", instruction: "Assigned Worker: Story Writing drafter\nWrite a story." },
        { archetype: "guardian", instruction: "Assigned Worker: Story Editor\nCheck safety." },
      ],
    });

    expect(loadSavedWorkflow("story-production")).toMatchObject({
      name: "story-production",
      mode: "planned",
      objective: "Write and polish children's stories.",
    });
    expect(getWorkflow("story-production")?.name).toBe("story-production");
  });
});
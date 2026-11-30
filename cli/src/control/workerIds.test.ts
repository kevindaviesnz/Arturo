import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { loadWorkers } from "../storage/workerRepository";
import { addWorker, clearWorkers, createHumanWorker, getWorker, getWorkerById, registerAiWorker, removeWorker, setHumanWorkerSignOff } from "./workers";

// Worker sign-off final, section 1 point 15: stable Worker IDs come first.

describe("stable Worker IDs", () => {
  beforeEach(clearWorkers);
  afterEach(clearWorkers);

  it("gives every Worker an ID when it is registered, and saves it", () => {
    addWorker(createHumanWorker("Priya Nair", "guardian"));
    registerAiWorker("Drafter", "assistant", "model-a");
    const priya = getWorker("Priya Nair")!;
    const drafter = getWorker("Drafter")!;
    expect(priya.id).toMatch(/^wkr-[0-9a-f-]{36}$/);
    expect(drafter.id).toMatch(/^wkr-/);
    expect(priya.id).not.toBe(drafter.id);
    const saved = loadWorkers().find((worker) => worker.name === "Priya Nair");
    expect(saved?.id).toBe(priya.id);
    expect(getWorkerById(priya.id!)?.name).toBe("Priya Nair");
  });

  it("keeps the ID through later changes to the same Worker", () => {
    addWorker(createHumanWorker("Priya Nair", "guardian"));
    const id = getWorker("Priya Nair")!.id;
    setHumanWorkerSignOff("Priya Nair", false);
    expect(getWorker("Priya Nair")!.id).toBe(id);
    // Registered again under the same name and kind: the same Worker.
    addWorker(createHumanWorker("Priya Nair", "guardian"));
    expect(getWorker("Priya Nair")!.id).toBe(id);
  });

  it("gives a new ID to a Worker removed and registered again, or re-registered as another kind", () => {
    registerAiWorker("Reviewer", "assistant", "model-a");
    const first = getWorker("Reviewer")!.id;
    removeWorker("Reviewer");
    registerAiWorker("Reviewer", "assistant", "model-a");
    const second = getWorker("Reviewer")!.id;
    expect(second).not.toBe(first);
    addWorker(createHumanWorker("Reviewer", "guardian"));
    expect(getWorker("Reviewer")!.id).not.toBe(second);
  });

  it("never lets a copied Worker share the original's ID", () => {
    registerAiWorker("Drafter", "assistant", "model-a");
    const original = getWorker("Drafter")!;
    addWorker({ ...original, name: "Drafter copy", displayName: "Drafter copy" });
    expect(getWorker("Drafter copy")!.id).not.toBe(original.id);
    expect(getWorker("Drafter")!.id).toBe(original.id);
  });
});

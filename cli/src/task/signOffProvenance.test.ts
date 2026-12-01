import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { addWorker, clearWorkers, createHumanWorker, registerAiWorker } from "../control/workers";
import { clearJobs, enqueueJob, replaceJob, type Job } from "../runtime/jobQueue";
import { listProviderSends, recordProviderSend } from "../runtime/providerSendLog";
import { clearPersistedProviderSends, insertProviderSend } from "../storage/providerSendRepository";
import { refuseSameModel, resultModels } from "./signOffProvenance";

// Worker sign-off final, point 5: which model wrote a result is recorded per
// send; an AI signer may not be the same model; unknown fails closed.

const finished = (worker: string, output = "Draft."): Job => replaceJob({ ...enqueueJob("Draft it.", worker), status: "completed", output });

describe("which model wrote a result", () => {
  beforeEach(() => {
    clearJobs(); clearWorkers(); clearPersistedProviderSends();
    registerAiWorker("Drafter", "assistant", "model-a");
    addWorker(createHumanWorker("Priya Nair", "guardian"));
  });
  afterEach(() => { clearJobs(); clearWorkers(); });

  it("records the model with every send", () => {
    const job = finished("Drafter");
    recordProviderSend(job, "task", 1, Date.now(), "model-a");
    expect(listProviderSends(job.id)[0]).toMatchObject({ model: "model-a" });
    expect(resultModels(job)).toMatchObject({ state: "known", uses: [{ model: "model-a" }] });
  });

  it("refuses the same family on the same provider, including two sizes, and allows a different family", () => {
    const job = finished("Drafter");
    recordProviderSend(job, "task", 1, Date.now(), "llama3.1:8b");
    expect(refuseSameModel(job, "llama3.1:8b")).toMatchObject({ code: "same_model" });
    expect(refuseSameModel(job, "llama3.1:70b")).toMatchObject({ code: "same_model" });
    expect(refuseSameModel(job, "LLAMA3.1:latest")).toMatchObject({ code: "same_model" });
    expect(refuseSameModel(job, "qwen2.5:7b")).toBeUndefined();
  });

  it("fails closed when a model's identity cannot be resolved, treating it as the same model", () => {
    const job = finished("Drafter");
    recordProviderSend(job, "task", 1, Date.now(), "llama3.2:latest");
    expect(refuseSameModel(job, "mystery-weights")).toMatchObject({ code: "same_model" });
    expect(refuseSameModel(job, "qwen2.5:7b")).toBeUndefined();
  });

  it("fails closed when the model is not recorded, or the signer's model is not known", () => {
    const none = finished("Drafter");
    expect(refuseSameModel(none, "model-b")).toMatchObject({ code: "model_unknown" });
    const old = finished("Drafter", "Older draft.");
    insertProviderSend({ id: "psend-old", jobId: old.id, jobCreatedAt: old.createdAt, purpose: "task", run: old.startedAt ?? old.createdAt, call: 1, at: Date.now(), provider: "ollama", routingMode: "single", repeat: false });
    expect(refuseSameModel(old, "model-b")).toMatchObject({ code: "model_unknown" });
    expect(refuseSameModel(old, undefined)).toMatchObject({ code: "model_unknown" });
  });

  it("knows a person's result used no model", () => {
    const job = finished("Priya Nair");
    expect(resultModels(job)).toEqual({ state: "known", uses: [] });
    expect(refuseSameModel(job, "model-b")).toBeUndefined();
  });
});

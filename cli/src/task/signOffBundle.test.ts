import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { formatArtefactReference } from "../artefacts/artefact";
import { clearArtefacts, createArtefact } from "../artefacts/artefactStore";
import { setUpBusiness } from "../clients/clientCommands";
import { clearWorkers, getWorker, registerAiWorker } from "../control/workers";
import { clearPersistedProviderSends } from "../storage/providerSendRepository";
import { clearEnterprises, listEnterprises } from "../enterprise/enterpriseStore";
import { clearJobs, enqueueJob, replaceJob, type Job } from "../runtime/jobQueue";
import { recordProviderSend } from "../runtime/providerSendLog";
import { clearResultSignOffs } from "../runtime/resultSignOff";
import { SIGN_OFF_BUNDLE_MAX_CHARS } from "../runtime/chainLimits";
import { refuseAiSigner } from "./aiSignerGate";
import { clearBusinessFunctionDefinitions, listBusinessFunctionDefinitions } from "../business/businessFunctionDefinitionStore";
import { clearSignOffRules, recordSetupSignOffAnswer } from "../business/signOffRules";
import { setUpEnterpriseArea } from "../testing/cliTestSetup";
import { assembleSignOffBundle } from "./signOffBundle";
import { clearProcedures, registerProcedure } from "../procedures/procedureStore";
import { getLocalApprovalSigningSecret } from "../runtime/runtimeSecrets";

// Worker sign-off final, points 11 and 18: one shared bundle, hashed; an
// unread source refuses an AI signer; too big is refused, never shortened.

let dir: string;
let enterpriseId: string;
let functionId: string;

const finished = (output: string, extra: Partial<Job> = {}): Job =>
  replaceJob({ ...enqueueJob("Summarise the lease.", "Drafter", { enterpriseId, businessFunctionId: functionId }), ...extra, status: "completed", output });

const gate = (job: Job) => refuseAiSigner({ job, signerWorkerId: getWorker("Checker")!.id, signerName: "Checker", grantFor: () => ({ grantId: "g" }) });

describe("the shared sign-off bundle", () => {
  beforeEach(() => {
    clearJobs(); clearResultSignOffs(); clearWorkers(); clearArtefacts(); clearEnterprises(); clearBusinessFunctionDefinitions(); clearSignOffRules();
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    setUpBusiness(["Harbour Legal", "--owner", "Amy Wise", "--about", "Sole law practice"]);
    enterpriseId = listEnterprises()[0].id;
    expect(setUpEnterpriseArea({ enterpriseId, name: "Drafting", purpose: "Drafting", helperName: "Drafter", helperKind: "auto", archetype: "creator", approver: "Amy Wise", as: "Amy Wise" }).created).toBe(true);
    functionId = listBusinessFunctionDefinitions().find((one) => one.label === "Drafting")!.id;
    recordSetupSignOffAnswer({ functionId, answer: "person-or-ai", as: "Amy Wise" });
    registerAiWorker("Drafter", "assistant", "llama3.2");
    registerAiWorker("Checker", "assistant", "qwen2.5");
    clearPersistedProviderSends();
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "bundle-"));
  });
  afterEach(() => { vi.restoreAllMocks(); clearJobs(); clearResultSignOffs(); clearWorkers(); clearArtefacts(); clearEnterprises(); fs.rmSync(dir, { recursive: true, force: true }); });

  it("holds the Procedure the Worker followed, resolved as the executor resolves it", () => {
    const capabilities = getWorker("Drafter")!.capabilities ?? [];
    registerProcedure({ procedureId: "proc-lease", version: 1, mode: "generative", requiredCapabilities: [...capabilities], prompt: "List every one-sided clause." }, getLocalApprovalSigningSecret());
    try {
      const bundle = assembleSignOffBundle(finished("The lease is one-sided.", { procedureRef: "proc-lease@1" }));
      expect(bundle.text).toContain("Procedure the Worker followed:");
      expect(bundle.text).toContain("List every one-sided clause.");
      expect(bundle.unread).toEqual([]);
    } finally {
      clearProcedures();
    }
  });

  it("lists a Procedure that no longer resolves as unread, so an AI worker may not accept it", () => {
    const job = finished("The lease is one-sided.", { procedureRef: "proc-missing@1" });
    const bundle = assembleSignOffBundle(job);
    expect(bundle.text).not.toContain("Procedure the Worker followed:");
    expect(bundle.unread.join(" ")).toContain("the Procedure proc-missing@1");
  });

  it("holds the instruction and the result, and hashes the same bundle the same way", () => {
    const job = finished("The lease is one-sided.");
    const bundle = assembleSignOffBundle(job);
    expect(bundle.text).toContain("Summarise the lease.");
    expect(bundle.text).toContain("The lease is one-sided.");
    expect(bundle.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(assembleSignOffBundle(job).sha256).toBe(bundle.sha256);
    expect(bundle.unread).toEqual([]);
  });

  it("lists a PDF, a web search and a missing earlier result as unread, and an AI signer is refused", () => {
    const pdf = path.join(dir, "lease.pdf");
    fs.writeFileSync(pdf, "%PDF-1.4 not really");
    const artefact = createArtefact({ enterpriseId, name: "Lease PDF", kind: "other", file: pdf, createdBy: "Amy Wise" });
    const job = finished("Summary.", { inputArtefactRefs: [formatArtefactReference({ artefactId: artefact.id, version: 1 })], webSearchQuery: "lease law", sourceTaskId: "job-gone" });
    recordProviderSend(job, "task", 1, Date.now(), "llama3.2");
    const bundle = assembleSignOffBundle(job);
    expect(bundle.unread.join("\n")).toContain("Lease PDF");
    expect(bundle.unread.join("\n")).toContain("web pages");
    expect(bundle.unread.join("\n")).toContain("job-gone");
    expect(gate(job)).toMatchObject({ code: "unread_source" });
  });

  it("reads a text document in full", () => {
    const text = path.join(dir, "lease.txt");
    fs.writeFileSync(text, "1. The tenant pays rent.");
    const artefact = createArtefact({ enterpriseId, name: "Lease", kind: "other", file: text, createdBy: "Amy Wise" });
    const job = finished("Summary.", { inputArtefactRefs: [formatArtefactReference({ artefactId: artefact.id, version: 1 })] });
    expect(assembleSignOffBundle(job).unread).toEqual([]);
  });

  it("refuses a bundle too big for the signer rather than shortening it", () => {
    const job = finished("x".repeat(SIGN_OFF_BUNDLE_MAX_CHARS + 1));
    recordProviderSend(job, "task", 1, Date.now(), "llama3.2");
    expect(gate(job)).toMatchObject({ code: "bundle_too_big" });
  });
});

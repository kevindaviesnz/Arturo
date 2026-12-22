// Deterministic fake Ollama server for scenario-plan testing.
//
// Arturo reaches its local model through OLLAMA_URL / OLLAMA_GENERATE_URL
// (cli/src/llm/ollamaClient.ts), so a test runner can point that existing
// seam at this server instead of a real Ollama install. No product code
// changes, no model download, no external calls, synthetic data only.
//
// The replies are deliberately boring. Staffing prompts get a valid plan
// built from the Functions and archetype capabilities named in the prompt
// itself; everything else gets one fixed synthetic result. That is enough
// to prove Arturo's governed workflow — setup, staffing, approval,
// rejection, sign-off, boundaries — which is what routine plan testing is
// for. It proves nothing about real-model quality; evidence captures still
// use the recommended real model (see README.md).
//
// Standalone use (prints the port it chose):
//   node scenario_harness/fake_ollama.mjs
//   OLLAMA_URL=http://127.0.0.1:<port>/api/generate npm run ui

import http from "node:http";
import { pathToFileURL } from "node:url";

export const FAKE_MODEL = "arturo-fake-model:latest";

const GENERIC_RESULT = [
  "Synthetic fake-model result.",
  "Assumptions are labelled as assumptions, evidence gaps are listed rather",
  "than filled, and a named human must check this before it is used.",
  "No external data was accessed, no figures were invented, and nothing",
  "has been sent.",
].join(" ");

/** Extracts a balanced JSON value starting at the first opener at/after `from`. */
function extractJson(text, from) {
  const start = text.slice(from).search(/[[{]/);
  if (start < 0) return undefined;
  const open = text[from + start];
  const close = open === "[" ? "]" : "}";
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = from + start; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === open) depth += 1;
    else if (ch === close) {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(text.slice(from + start, i + 1));
        } catch {
          return undefined;
        }
      }
    }
  }
  return undefined;
}

/**
 * Builds a staffing plan from the prompt's own data: the Functions to cover,
 * the capabilities each needs, and what each archetype grants. Greedy cover
 * per Function, fewest Workers first. Human approval is proposed for every
 * Function, naming the first existing Human Worker when there is one, so
 * the approval gate the scenarios exercise is actually in force.
 */
function staffingResponse(prompt) {
  const functionsAt = prompt.lastIndexOf("\nFunctions:\n");
  const functions = functionsAt >= 0
    ? extractJson(prompt, functionsAt)
    : undefined;
  const archetypesAt = prompt.lastIndexOf("\nArchetype capabilities:\n");
  const archetypeCapabilities = archetypesAt >= 0
    ? extractJson(prompt, archetypesAt)
    : undefined;
  const existingAt = prompt.lastIndexOf("\nExisting workers:\n");
  const existingWorkers = existingAt >= 0
    ? extractJson(prompt, existingAt)
    : undefined;

  if (!Array.isArray(functions) || functions.length === 0) {
    return JSON.stringify({ summary: "Fake staffing plan.", workers: [], humanApprovals: [] });
  }

  const capabilities = archetypeCapabilities && typeof archetypeCapabilities === "object"
    ? archetypeCapabilities
    : { analyst: ["llm", "analysis"], assistant: ["llm", "writing", "summarisation"] };
  const archetypeIds = Object.keys(capabilities);
  const human = Array.isArray(existingWorkers)
    ? existingWorkers.find((worker) => worker && worker.kind === "human")
    : undefined;

  const workers = [];
  const usedNames = new Set(
    (Array.isArray(existingWorkers) ? existingWorkers : [])
      .map((worker) => String(worker?.name ?? "").toLowerCase())
  );
  for (const fn of functions) {
    const needed = new Set(
      Array.isArray(fn.requiredCapabilities) ? fn.requiredCapabilities : []
    );
    // 'llm' is granted by every archetype; it never decides coverage.
    needed.delete("llm");
    const chosen = [];
    while (needed.size > 0) {
      let best;
      let bestCover = 0;
      for (const archetype of archetypeIds) {
        const grants = Array.isArray(capabilities[archetype]) ? capabilities[archetype] : [];
        const cover = grants.filter((capability) => needed.has(capability)).length;
        if (cover > bestCover) {
          best = archetype;
          bestCover = cover;
        }
      }
      if (!best) break;
      chosen.push(best);
      for (const capability of capabilities[best]) needed.delete(capability);
    }
    if (chosen.length === 0) {
      const fallback = Array.isArray(fn.requiredArchetypes) && fn.requiredArchetypes[0]
        ? fn.requiredArchetypes[0]
        : "assistant";
      chosen.push(fallback);
    }
    for (const archetype of chosen) {
      const label = String(fn.label ?? "Function").replace(/\s+Function$/i, "");
      const role = archetype.charAt(0).toUpperCase() + archetype.slice(1);
      let name = `${label} ${role} Specialist`;
      let suffix = 2;
      while (usedNames.has(name.toLowerCase())) {
        name = `${label} ${role} Specialist ${suffix}`;
        suffix += 1;
      }
      usedNames.add(name.toLowerCase());
      workers.push({
        name,
        archetype,
        functionIds: [fn.id],
        existing: false,
        rationale: "Deterministic fake-model coverage for plan testing.",
      });
    }
  }

  return JSON.stringify({
    summary: "Fake staffing plan for deterministic plan testing.",
    workers,
    humanApprovals: functions.map((fn) => ({
      functionId: fn.id,
      workerName: human ? human.name : null,
      rationale: "A named person stays accountable for this Function's work.",
    })),
  });
}

export function fakeModelResponse(prompt) {
  if (prompt.includes("Answer with one word, YES or NO")) {
    // Conservative: uncertainty routes work to a person, which is the
    // governed behaviour the scenarios exercise.
    return "YES";
  }
  if (prompt.includes("shouldCreateJob")) {
    return JSON.stringify({
      shouldCreateJob: false,
      reason: "Deterministic fake-model assessment: the signal is recorded and no further synthetic work is created.",
      requiredCapabilities: [],
    });
  }
  if (prompt.includes("humanApprovals") && prompt.includes("functionIds")) {
    return staffingResponse(prompt);
  }
  return GENERIC_RESULT;
}

/** Starts the fake server on an ephemeral localhost port. */
export function startFakeOllama() {
  const server = http.createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => { body += chunk; });
    request.on("end", () => {
      response.setHeader("content-type", "application/json");
      if (request.url === "/api/tags") {
        response.end(JSON.stringify({ models: [{ name: FAKE_MODEL }] }));
        return;
      }
      if (request.url === "/api/pull") {
        response.end(JSON.stringify({ status: "success" }));
        return;
      }
      let prompt = "";
      try {
        prompt = String(JSON.parse(body || "{}").prompt ?? "");
      } catch {
        prompt = "";
      }
      response.end(JSON.stringify({
        response: fakeModelResponse(prompt),
        prompt_eval_count: 10,
        eval_count: 20,
      }));
    });
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({
        server,
        port,
        generateUrl: `http://127.0.0.1:${port}/api/generate`,
        close: () => new Promise((done) => server.close(done)),
      });
    });
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const fake = await startFakeOllama();
  console.log(fake.port);
}

// Parallel fake-model runner for the paired core scenario plans.
//
// This is a test runner, not an evidence producer: transcripts go to a
// temporary directory, nothing under evidence/ is read or written, and a
// failed assertion in any plan makes the whole run exit non-zero.
//
//   node scenario_harness/run_plans.mjs                 # all paired plans
//   node scenario_harness/run_plans.mjs --smoke         # mechanism smoke set
//   node scenario_harness/run_plans.mjs 002 003 006     # named subset
//   node scenario_harness/run_plans.mjs --jobs 8        # parallelism
//   node scenario_harness/run_plans.mjs --keep          # keep transcripts
//
// npm scripts: `npm run docs:test` (smoke) and `npm run docs:test:full`.

import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { FAKE_MODEL, startFakeOllama } from "./fake_ollama.mjs";

const CLI_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");

// Plans 001-016 pair with the core scenario guides. 017/018 have no plan;
// sector appendix cards are static-checked only. See README.md.
export const PAIRED_PLANS = Array.from({ length: 16 }, (_, i) =>
  String(i + 1).padStart(3, "0")
);

// Distinct mechanisms, once each: sole-practice week, routine replies with
// rejection and a boundary, deterministic gate reject-then-approve, and the
// artefact round trip. Suitable for every pull request.
export const SMOKE_PLANS = ["002", "003", "006", "015"];

// 002 runs against the seeded demo Enterprise, like evidence capture does.
const DEMO_PLANS = new Set(["002"]);

function parseArgs(argv) {
  const options = { jobs: 4, keep: false, plans: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--smoke") options.plans.push(...SMOKE_PLANS);
    else if (arg === "--keep") options.keep = true;
    else if (arg === "--jobs") {
      options.jobs = Number(argv[i + 1]);
      i += 1;
    } else if (arg.startsWith("--jobs=")) {
      options.jobs = Number(arg.slice("--jobs=".length));
    } else if (/^\d{1,3}$/.test(arg)) {
      options.plans.push(arg.padStart(3, "0"));
    } else {
      throw new Error(`unknown argument: ${arg}`);
    }
  }
  if (!Number.isInteger(options.jobs) || options.jobs < 1 || options.jobs > 16) {
    throw new Error("--jobs must be an integer between 1 and 16");
  }
  options.plans = [...new Set(options.plans)];
  if (options.plans.length === 0) options.plans = [...PAIRED_PLANS];
  const unknown = options.plans.filter((plan) => !PAIRED_PLANS.includes(plan));
  if (unknown.length > 0) {
    throw new Error(
      `no paired plan for: ${unknown.join(", ")} (paired plans are 001-016)`
    );
  }
  return options;
}

function runPlan(plan, fake, transcriptDir) {
  const script = DEMO_PLANS.has(plan)
    ? "scenario_harness/run_scenario_demo.sh"
    : "scenario_harness/run_scenario.sh";
  const transcript = join(transcriptDir, `scenario-${plan}.txt`);
  const started = Date.now();
  return new Promise((resolve) => {
    const child = spawn(
      "bash",
      [script, `scenario_harness/plans/${plan}.plan`,
        `docs-test-${plan}-${process.pid}`, transcript],
      {
        cwd: CLI_DIR,
        env: {
          ...process.env,
          OLLAMA_URL: fake.generateUrl,
          ARTURO_LLM_MODEL: FAKE_MODEL,
          ARTURO_EVIDENCE_MODEL: FAKE_MODEL,
          ARTURO_PAID_ESCALATION_ENABLED: "false",
        },
        stdio: ["ignore", "pipe", "pipe"],
      }
    );
    let output = "";
    child.stdout.on("data", (chunk) => { output += chunk; });
    child.stderr.on("data", (chunk) => { output += chunk; });
    const timer = setTimeout(() => child.kill("SIGKILL"), 5 * 60 * 1000);
    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({ plan, ok: false, seconds: (Date.now() - started) / 1000,
        transcript, failure: String(error) });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      let failure = "";
      if (code !== 0) {
        let text = output;
        try {
          text += `\n${readFileSync(transcript, "utf8")}`;
        } catch { /* transcript may not exist if the driver never started */ }
        const lines = text.split("\n").filter((line) => line.includes("[driver] FAIL")
          || line.includes("[driver]   expected:")
          || line.includes("[driver]   observed:")
          || line.includes("FAILED:"));
        failure = lines.slice(0, 4).join("\n") || `driver exit ${code}`;
      }
      resolve({ plan, ok: code === 0, seconds: (Date.now() - started) / 1000,
        transcript, failure });
    });
  });
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const fake = await startFakeOllama();
  const transcriptDir = mkdtempSync(join(tmpdir(), "arturo-docs-test-"));
  const started = Date.now();
  const results = [];
  try {
    const queue = [...options.plans];
    const workers = Array.from(
      { length: Math.min(options.jobs, queue.length) },
      async () => {
        while (queue.length > 0) {
          const plan = queue.shift();
          const result = await runPlan(plan, fake, transcriptDir);
          results.push(result);
          console.log(
            `${result.ok ? "PASS" : "FAIL"} ${plan} ${result.seconds.toFixed(1)}s`
          );
          if (!result.ok) console.log(result.failure);
        }
      }
    );
    await Promise.all(workers);
  } finally {
    await fake.close();
  }

  results.sort((a, b) => a.plan.localeCompare(b.plan));
  const failed = results.filter((result) => !result.ok);
  const wall = ((Date.now() - started) / 1000).toFixed(1);
  console.log(
    `\n${results.length - failed.length}/${results.length} plans passed ` +
    `in ${wall}s wall time (jobs=${options.jobs}, fake model, isolated state).`
  );
  if (failed.length > 0 || options.keep) {
    console.log(`Transcripts kept in ${transcriptDir}`);
  } else {
    rmSync(transcriptDir, { recursive: true, force: true });
  }
  // Isolated data directories are throwaway; remove them either way.
  for (const plan of options.plans) {
    rmSync(join(CLI_DIR, ".data", `docs-test-${plan}-${process.pid}`),
      { recursive: true, force: true });
    rmSync(join(CLI_DIR, ".data", `docs-test-${plan}-${process.pid}-reset-copies`),
      { recursive: true, force: true });
  }
  if (failed.length > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 2;
});

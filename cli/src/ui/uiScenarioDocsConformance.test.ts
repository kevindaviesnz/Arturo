import { existsSync, readdirSync, readFileSync } from "node:fs";
import { INFERABLE_CAPABILITIES } from "../runtime/businessFunctionRuntimeRouting";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  UI_BEYOND_PRIMARY_COMMANDS,
  UI_COMMAND_HELP,
  UI_PRIMARY_COMMANDS,
} from "./uiCommandHelp.js";

const scenarioDirectory = join(process.cwd(), "docs", "scenarios");
const cliDocsDirectory = join(process.cwd(), "docs");
const repositoryRoot = join(process.cwd(), "..");
const investorDemoPath = join(
  repositoryRoot,
  "docs",
  "ARTURO_BUILDS_ARTURO.md"
);

/**
 * Repository-root documents an investor, evaluator, or new reader meets first.
 * These are held to the primary command surface: a deprecated alias in a live
 * demonstration script teaches the wrong command and dates the product.
 */
const investorFacingPaths: readonly string[] = [
  "README.md",
  "ROADMAP.md",
  "ARCHITECTURE.md",
  join("docs", "START_HERE.md"),
  join("docs", "ARTURO_BUILDS_ARTURO.md"),
];

function readInvestorFacingDocuments(): readonly DocumentationFile[] {
  return investorFacingPaths.map((name) => ({
    name,
    path: join(repositoryRoot, name),
    body: readFileSync(join(repositoryRoot, name), "utf8"),
  }));
}

type DocumentationFile = {
  readonly name: string;
  readonly path: string;
  readonly body: string;
};

function readDocumentationTree(directory: string): readonly DocumentationFile[] {
  return readdirSync(directory, { withFileTypes: true })
    .sort((left, right) => left.name.localeCompare(right.name))
    .flatMap((entry) => {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        return readDocumentationTree(path);
      }
      return [{
        name: path.slice(cliDocsDirectory.length + 1),
        path,
        body: readFileSync(path, "utf8"),
      }];
    });
}

function readScenarioDocuments(): readonly DocumentationFile[] {
  // Documents only. This read everything in the directory, so a transcript or
  // any other stray file saved beside the scenarios failed the whole lint for
  // lacking a "Safe completion condition" — a confusing way to be told you put
  // a file somewhere unexpected.
  return readdirSync(scenarioDirectory)
    .filter((name) => name.endsWith(".md"))
    .sort()
    .map((name) => ({
      name,
      path: join(scenarioDirectory, name),
      body: readFileSync(join(scenarioDirectory, name), "utf8"),
    }));
}

/** Flags each command documents in its own usage strings, keyed by command. */
const supportedFlags = new Map<string, ReadonlySet<string>>(
  UI_COMMAND_HELP.map((help) => [
    help.command,
    new Set(
      help.usage.flatMap((usage) =>
        [...usage.matchAll(/--[a-z0-9-]+/g)].map((match) => match[0])
      )
    ),
  ])
);

type DocumentedFlag = {
  readonly command: string;
  readonly flag: string;
};

/**
 * Returns every command-line flag a document uses that the command's own help
 * does not document. Catches the case a name-only check misses: a real command
 * invoked with syntax Arturo no longer accepts.
 */
function undocumentedFlags(body: string): readonly DocumentedFlag[] {
  return body
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("/"))
    .flatMap((line) => {
      const command = line.split(/\s+/, 1)[0];
      const known = supportedFlags.get(command);

      if (!known) {
        return [];
      }

      return [...line.matchAll(/--[a-z0-9-]+/g)]
        .map((match) => match[0])
        .filter((flag) => !known.has(flag))
        .map((flag) => ({ command, flag }));
    });
}

function documentedCommands(body: string): readonly string[] {
  return body
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("/"))
    .map((line) => line.split(/\s+/, 1)[0]);
}

describe("native terminal scenario documentation", () => {
  it("uses only commands the terminal help catalog defines", () => {
    const supported = new Set([
      ...UI_PRIMARY_COMMANDS,
      // Current commands the guide does not advertise. A scenario may name
      // one -- the old 012 card demonstrated Workflows -- because the rule here is that a
      // document must not tell an operator to type something that does not
      // exist. Aliases stay out: a reader learning from a scenario should
      // learn the name Arturo recommends.
      ...UI_BEYOND_PRIMARY_COMMANDS,
    ]);

    for (const document of readScenarioDocuments()) {
      for (const command of documentedCommands(document.body)) {
        expect(supported.has(command), `${document.name}: ${command}`).toBe(true);
      }
    }
  });

  /**
   * A Function has to be staffed before it can take a Task. Registering a
   * Worker does not do that — /staff does — and a scenario that skips it is
   * refused at the step that matters with "has no Worker assigned to it".
   *
   * Two investor demonstrations and one scenario shipped with exactly this
   * defect, each looking correct on the page. Only running them found it, and
   * the manually-run scenarios have no transcript to run.
   */
  it("staffs a Function before creating a Task for it", () => {
    for (const document of readScenarioDocuments()) {
      // Any form that creates a Task counts: "/task create", "/task-cap", the
      // guided "/task", and the guided form written with its answers after an
      // arrow. Only "/task inspect" reads without creating.
      //
      // Matching too narrowly is the real hazard here. An earlier version keyed
      // on "/task create" and silently stopped guarding every scenario written
      // in the guided style — a lint that quietly matches nothing is worse than
      // no lint, because it reads as a passing check.
      const createsTask = /^\/task(?:-cap)?\b(?!\s+inspect)/m.test(
        document.body
      );
      if (!createsTask) continue;

      // A scenario that runs on the seeded demo Enterprise inherits its
      // staffing, and says so.
      const usesSeededDemo =
        /seeded demo|no \/reset/i.test(document.body);
      if (usesSeededDemo) continue;

      expect(
        /^\/staff\b/m.test(document.body),
        `${document.name}: creates a Task but never runs /staff, so the Function has no Worker assigned`
      ).toBe(true);
    }
  });

  it("uses only flags each command actually documents", () => {
    for (const document of readScenarioDocuments()) {
      for (const { command, flag } of undocumentedFlags(document.body)) {
        expect.fail(
          `${document.name}: ${command} does not accept ${flag}`
        );
      }
    }
  });

  it("does not reintroduce removed low-level scenario syntax", () => {
    const removed = [
      "/workflow-runs",
      "/workflow-run",
      "/job-output",
      "/worker add",
      "/jobs inspect",
      "/replay-checkpoint",
      "/replay-verify-checkpoint",
      "/replay-history",
    ];

    for (const document of readScenarioDocuments()) {
      for (const command of removed) {
        expect(document.body, `${document.name}: ${command}`).not.toContain(command);
      }
    }
  });

  it("gives every numbered scenario commands, verification, and a safe completion condition", () => {
    const scenarios = readScenarioDocuments().filter(({ name }) => name !== "README.md");

    // 18 core scenarios, each teaching a distinct lesson, numbered in
    // reading order. Sector examples are appendix cards, not scenarios.
    expect(scenarios.length).toBe(18);
    const numbers = scenarios
      .map(({ name }) => Number(/Scenario (\d+)/.exec(name)?.[1] ?? 0))
      .filter((n) => n > 0)
      .sort((a, b) => a - b);
    numbers.forEach((n, index) => expect(n, `contiguous numbering at ${n}`).toBe(index + 1));
    for (const scenario of scenarios) {
      expect(documentedCommands(scenario.body).length, scenario.name).toBeGreaterThan(2);
      expect(scenario.body, scenario.name).toMatch(/verify|what to verify|inspect/i);
      expect(scenario.body, scenario.name).toContain("Safe completion condition");
    }
  });

  it("keeps 15 sector appendix cards and paired core plans", () => {
    const appendixDirectory = join(scenarioDirectory, "sector-library");
    const cards = readdirSync(appendixDirectory).filter(
      (name) => name.endsWith(".md") && name !== "README.md"
    );
    expect(cards.length).toBe(15);
    for (const card of cards) {
      const body = readFileSync(join(appendixDirectory, card), "utf8");
      expect(body, card).toContain("Sector appendix card");
      expect(body, card).toContain("not a distinct lesson");
      expect(body, card).toContain("Safe completion condition");
    }
    const plans = readdirSync(
      join(repositoryRoot, "cli", "scenario_harness", "plans")
    ).filter((name) => /^0\d{2}\.plan$/.test(name));
    expect(plans.sort()).toEqual(
      Array.from({ length: 16 }, (_, i) => `${String(i + 1).padStart(3, "0")}.plan`)
    );
    const readme = readFileSync(join(scenarioDirectory, "README.md"), "utf8");
    expect(readme).toContain("## Old number map");
    expect(readme).toContain("| 055 | Core 003 |");
    expect(readme).toContain("| 012 | Sector appendix card |");
  });

  it("keeps assertions and polling in every paired plan", () => {
    const assertion =
      /^# @(expect|forbid) \{.+\}$|^# @(expect-status|wait-for-task|wait-for-human-task) \{\{[A-Z0-9_]+\}\} [a-z_]+( timeout=\d+)?$/;
    for (let i = 1; i <= 16; i += 1) {
      const name = `${String(i).padStart(3, "0")}.plan`;
      const body = readFileSync(
        join(repositoryRoot, "cli", "scenario_harness", "plans", name),
        "utf8"
      );
      const lines = body.split("\n").map((line) => line.trim());
      const assertions = lines.filter((line) =>
        /^# @(expect|forbid|wait-for)/.test(line)
      );
      expect(assertions.length, name).toBeGreaterThanOrEqual(3);
      for (const line of assertions) {
        expect(line, `${name}: ${line}`).toMatch(assertion);
      }
      // Fixed sleeps are replaced by status polling in paired plans.
      expect(lines.some((line) => line.startsWith("@wait ")), name).toBe(false);
    }
  });
});

describe("CLI documentation conformance", () => {
  it("uses only defined terminal commands in copyable command blocks", () => {
    const supported = new Set([
      ...UI_PRIMARY_COMMANDS,
      // Current commands the guide does not advertise. A scenario may name
      // one -- the old 012 card demonstrated Workflows -- because the rule here is that a
      // document must not tell an operator to type something that does not
      // exist. Aliases stay out: a reader learning from a scenario should
      // learn the name Arturo recommends.
      ...UI_BEYOND_PRIMARY_COMMANDS,
    ]);

    for (const document of readDocumentationTree(cliDocsDirectory)) {
      for (const command of documentedCommands(document.body)) {
        expect(supported.has(command), `${document.name}: ${command}`).toBe(true);
      }
    }
  });

  it("uses only flags each command actually documents", () => {
    for (const document of readDocumentationTree(cliDocsDirectory)) {
      for (const { command, flag } of undocumentedFlags(document.body)) {
        expect.fail(
          `${document.name}: ${command} does not accept ${flag}`
        );
      }
    }
  });

  it("has no broken relative Markdown links", () => {
    const linkPattern = /\]\(([^)]+)\)/g;

    for (const document of readDocumentationTree(cliDocsDirectory)) {
      for (const match of document.body.matchAll(linkPattern)) {
        const rawTarget = match[1].trim();
        const target =
          rawTarget.startsWith("<") && rawTarget.endsWith(">")
            ? rawTarget.slice(1, -1)
            : rawTarget;
        if (/^(?:https?:|mailto:|#)/.test(target)) {
          continue;
        }
        const pathWithoutFragment = decodeURIComponent(target.split("#", 1)[0]);
        expect(
          existsSync(join(dirname(document.path), pathWithoutFragment)),
          `${document.name}: ${target}`
        ).toBe(true);
      }
    }
  });
});

describe("investor-facing documentation", () => {
  it("demonstrates only primary commands, never a deprecated alias", () => {
    const supported = new Set(UI_PRIMARY_COMMANDS);

    for (const document of readInvestorFacingDocuments()) {
      for (const command of documentedCommands(document.body)) {
        expect(supported.has(command), `${document.name}: ${command}`).toBe(true);
      }
    }
  });

  it("uses only flags each command actually documents", () => {
    for (const document of readInvestorFacingDocuments()) {
      for (const { command, flag } of undocumentedFlags(document.body)) {
        expect.fail(`${document.name}: ${command} does not accept ${flag}`);
      }
    }
  });
});

describe("Arturo Builds Arturo investor demonstration", () => {
  it("uses only primary native-terminal commands", () => {
    const supported = new Set(UI_PRIMARY_COMMANDS);
    const body = readFileSync(investorDemoPath, "utf8");

    for (const command of documentedCommands(body)) {
      expect(
        supported.has(command),
        `ARTURO_BUILDS_ARTURO.md: ${command}`
      ).toBe(true);
    }
  });

  it("preserves the counterfactual disclosure and evidence boundaries", () => {
    const body = readFileSync(investorDemoPath, "utf8");

    expect(body).toContain("counterfactual reconstruction");
    expect(body).toContain("It is not a claim that Arturo historically built itself.");
    expect(body).toContain("A completed Task is not automatically a verified result.");
    expect(body).toContain("No email, publication, repository edit, or external action occurred.");
  });

  it("does not claim a deny rule refuses work the scenario never sends it", () => {
    // A Governance rule keyed on a capability Arturo never infers from typed
    // text cannot be triggered by anything a scenario types. Seven scenarios
    // configured `--effect deny --capability "execution"` and their docs said
    // the action was "denied deterministically"; no transcript contained a
    // single refusal, because "Execute the containment action now." infers no
    // capability at all. The rule is real — it guards Procedures, Workflow
    // operator steps and Event-declared work — but the run does not show it,
    // and a reader must not be told otherwise.
    const inferable = new Set<string>(INFERABLE_CAPABILITIES);

    for (const document of readScenarioDocuments()) {
      const denied = [
        ...document.body.matchAll(
          /--effect\s+deny\b[^\n]*?--capability\s+"([^"]+)"/g
        ),
      ].map((match) => match[1]);

      for (const capability of denied) {
        if (inferable.has(capability)) continue;
        expect(
          document.body,
          `${document.name}: denies "${capability}", which no typed Task can request`
        ).toContain("cannot be triggered by anything typed here");
        expect(
          document.body,
          `${document.name}: must not claim the refusal is demonstrated`
        ).not.toContain("denied deterministically");
      }
    }
  });
});

/**
 * Phase 4B: evidence, personas and the book now live outside cli/docs/, so
 * the checks above no longer see them. These guards keep that coverage from
 * silently shrinking: provenance on every capture, index links that resolve,
 * fictional-persona banners, a complete chapter prev/next chain, and current
 * evidence held to current-evidence hygiene. Historical archive captures may
 * legitimately mention worker-cli@0.5.0 in their provenance headers and
 * bodies; only evidence/scenarios/ (current evidence) is held to the
 * no-stale-marker rule.
 */
const evidenceDirectory = join(repositoryRoot, "evidence");
const currentEvidenceDirectory = join(evidenceDirectory, "scenarios");
const personasDirectory = join(repositoryRoot, "docs", "evaluation", "personas");
const bookDirectory = join(repositoryRoot, "docs", "book");
const tutorialsDirectory = join(cliDocsDirectory, "tutorials");

function readMarkdownTree(directory: string): readonly DocumentationFile[] {
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { withFileTypes: true })
    .sort((left, right) => left.name.localeCompare(right.name))
    .flatMap((entry) => {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) return readMarkdownTree(path);
      if (!entry.name.endsWith(".md")) return [];
      return [{
        name: path.slice(repositoryRoot.length + 1),
        path,
        body: readFileSync(path, "utf8"),
      }];
    });
}

function expectLinksResolve(documents: readonly DocumentationFile[]): void {
  for (const document of documents) {
    for (const match of document.body.matchAll(/\]\(([^)]+)\)/g)) {
      const rawTarget = match[1].trim();
      const target =
        rawTarget.startsWith("<") && rawTarget.endsWith(">")
          ? rawTarget.slice(1, -1)
          : rawTarget;
      if (/^(?:https?:|mailto:|#)/.test(target)) continue;
      const pathWithoutFragment = decodeURIComponent(target.split("#", 1)[0]);
      if (!pathWithoutFragment) continue;
      expect(
        existsSync(join(dirname(document.path), pathWithoutFragment)),
        `${document.name}: ${target}`
      ).toBe(true);
    }
  }
}

describe("evidence, personas and book conformance", () => {
  it("keeps transcripts out of the scenario guide directory", () => {
    const stray = readdirSync(scenarioDirectory).filter(
      (name) => !name.endsWith(".md") && name !== "sector-library"
    );
    expect(stray, "extensionless files beside scenario guides").toEqual([]);
    expect(existsSync(join(repositoryRoot, "scenario_testing"))).toBe(false);
    expect(
      existsSync(join(cliDocsDirectory, "investor-scenarios"))
    ).toBe(false);
  });

  it("gives every evidence capture a provenance header", () => {
    const captures = readMarkdownTree(evidenceDirectory).filter(
      ({ name }) => !name.endsWith("README.md")
    );
    expect(captures.length).toBeGreaterThanOrEqual(60);
    for (const capture of captures) {
      const header = capture.body.split("\n").slice(0, 12).join("\n");
      expect(header, capture.name).toMatch(
        /(Historical|Current) evidence — not instructions/
      );
    }
  });

  it("keeps all evidence free of control characters, usable tokens and personal paths", () => {
    for (const document of readMarkdownTree(evidenceDirectory)) {
      // eslint-disable-next-line no-control-regex
      expect(document.body, document.name).not.toMatch(
        /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/
      );
      expect(document.body, document.name).not.toMatch(
        /token=(?!<redacted>)[^\s`"'<>]+/
      );
      expect(document.body, document.name).not.toMatch(/\/(?:Users|home)\//);
    }
  });

  it("holds current evidence to provenance and stale-marker rules", () => {
    const current = readMarkdownTree(currentEvidenceDirectory).filter(
      ({ name }) => !name.endsWith("README.md")
    );
    for (const capture of current) {
      for (const field of ["Date:", "Arturo version:", "Model:", "Plan:", "Guide:", "Limits:"]) {
        expect(capture.body, `${capture.name}: ${field}`).toContain(field);
      }
      expect(capture.body, capture.name).not.toContain("worker-cli@");
      expect(capture.body, capture.name).not.toContain("/complete-task");
    }
  });

  it("resolves evidence, persona and book index links", () => {
    expectLinksResolve(readMarkdownTree(evidenceDirectory));
    expectLinksResolve(readMarkdownTree(personasDirectory));
    expectLinksResolve(readMarkdownTree(bookDirectory));
  });

  it("labels every persona fictional", () => {
    const personas = readMarkdownTree(personasDirectory).filter(
      ({ name }) => !name.endsWith("README.md")
    );
    expect(personas.length).toBeGreaterThanOrEqual(10);
    for (const persona of personas) {
      expect(persona.body, persona.name).toContain(
        "Fictional evaluation persona"
      );
    }
  });

  it("keeps a complete chapter previous/next chain", () => {
    const chapters = readMarkdownTree(bookDirectory).filter(
      ({ name }) => !name.endsWith("README.md")
    );
    expect(chapters.length).toBeGreaterThanOrEqual(30);
    for (const chapter of chapters) {
      expect(chapter.body, chapter.name).toMatch(/Previous: \[[^\]]+\]\([^)]+\)/);
      expect(chapter.body, chapter.name).toMatch(/Next: \[[^\]]+\]\([^)]+\)/);
    }
  });

  it("keeps tutorial commands and flags in the help catalogue", () => {
    const supported = new Set([
      ...UI_PRIMARY_COMMANDS,
      ...UI_BEYOND_PRIMARY_COMMANDS,
    ]);
    const tutorials = readMarkdownTree(tutorialsDirectory).filter(
      ({ name }) => !name.endsWith("README.md")
    );
    expect(tutorials.length).toBeGreaterThanOrEqual(5);
    for (const tutorial of tutorials) {
      for (const command of documentedCommands(tutorial.body)) {
        expect(supported.has(command), `${tutorial.name}: ${command}`).toBe(true);
      }
      for (const { command, flag } of undocumentedFlags(tutorial.body)) {
        expect.fail(`${tutorial.name}: ${command} does not accept ${flag}`);
      }
    }
  });

  it("keeps capture guidance on the recommended model and signing-secret truth", () => {
    const read = (relative: string) =>
      readFileSync(join(repositoryRoot, relative), "utf8");
    const currentFacing = [
      "README.md",
      join("cli", "docs", "getting_started.md"),
      join("cli", "docs", "first-15-minutes.md"),
      join("cli", "docs", "scenarios", "README.md"),
      join("cli", "scenario_harness", "README.md"),
      join("docs", "Model_Routing.md"),
      join("evidence", "README.md"),
      join("evidence", "scenarios", "README.md"),
    ];
    for (const relative of currentFacing) {
      expect(read(relative), relative).toContain("qwen2.5:14b");
      // Smaller-machine instructions may name llama inline; a line-start
      // assignment would pin it as the configured default.
      expect(read(relative), relative).not.toMatch(
        /^ARTURO_LLM_MODEL=llama3\.2:latest$/m
      );
    }
    expect(read(join("cli", ".env.example"))).toContain(
      "ARTURO_LLM_MODEL=qwen2.5:14b"
    );
    const provenance = read(join("cli", "scenario_harness", "txt_to_md.sh"));
    expect(provenance).toContain("ARTURO_LLM_MODEL:-qwen2.5:14b");
    expect(provenance).not.toContain("llama3.2:latest");
    const scenarioGuide = read(join("cli", "docs", "scenarios", "README.md"));
    expect(scenarioGuide).toContain("local approval signing key auto-provisions");
    expect(scenarioGuide).toContain("never auto-provisions");
    expect(scenarioGuide).not.toContain("Reconciliation note (pending)");
    expect(scenarioGuide).not.toContain("Two secrets in `cli/.env` gate");
  });

  it("keeps capture plans aligned with their guides on approval steps", () => {
    const plan = (name: string) =>
      readFileSync(
        join(repositoryRoot, "cli", "scenario_harness", "plans", name),
        "utf8"
      );
    expect(plan("002.plan")).toContain("--type general");
    expect(plan("002.plan")).toContain('/approve {{TASK_ID}} --as "Principal Lawyer"');
    expect(plan("006.plan")).toContain(
      '/governance policy add "Quality analysis requires manager sign-off"'
    );
    // Only the first routine draft needs a go-ahead; later routine drafts
    // run without a fresh approval gate, so the plan asserts completion
    // by polling instead of approving finished work.
    expect(plan("003.plan")).toContain('/approve {{TASK2}} --as "Principal Lawyer"');
    expect(plan("003.plan")).not.toContain("/approve {{TASK3}}");
    expect(plan("003.plan")).not.toContain("/approve {{TASK4}}");
    const routine = plan("003.plan");
    for (const task of ["TASK2", "TASK3", "TASK4"]) {
      expect(routine.indexOf(`# @wait-for-task {{${task}}} completed`)).toBeLessThan(
        routine.indexOf(`/task signoff {{${task}}}`)
      );
    }
  });

  /**
   * /reset confirms by typing each business name exactly, or
   * "wipe everything" when there is no business. A bare "yes" deletes
   * nothing, so a guide that prints `/reset → yes` sends every following
   * command against the old state. 49 scenario guides shipped that line.
   */
  it("keeps the /reset confirmation exact in current guides", () => {
    const read = (relative: string) =>
      readFileSync(join(repositoryRoot, relative), "utf8");
    const documents: readonly DocumentationFile[] = [
      ...readScenarioDocuments(),
      ...readMarkdownTree(tutorialsDirectory),
      { name: "tutorial.md", path: "", body: read(join("cli", "docs", "tutorial.md")) },
      { name: "mvp-happy-path.md", path: "", body: read(join("cli", "docs", "mvp-happy-path.md")) },
      { name: "mvp-checklist.md", path: "", body: read(join("cli", "docs", "mvp-checklist.md")) },
      { name: "command-reference.md", path: "", body: read(join("cli", "docs", "command-reference.md")) },
    ];
    for (const document of documents) {
      expect(document.body, document.name).not.toMatch(
        /\/reset\s*(?:→|->)\s*yes\b/
      );
      if (document.body.includes("`/reset`") || /^\s*\/reset\b/m.test(document.body)) {
        expect(document.body, document.name).toContain("wipe everything");
      }
    }
  });

  /**
   * Until the runtime default is aligned, a bare `npm run try`/`npm run ui`
   * in a first-run guide starts Arturo on llama3.2:latest even though the
   * guide told the reader to pull qwen2.5:14b. The printed start command
   * must carry the model variable, in each shell's own syntax.
   */
  it("keeps the recommended model in first-run start commands", () => {
    const read = (relative: string) =>
      readFileSync(join(repositoryRoot, relative), "utf8");
    const firstRun = [
      "README.md",
      join("cli", "docs", "getting_started.md"),
      join("cli", "docs", "first-15-minutes.md"),
      join("cli", "docs", "tutorial.md"),
      join("cli", "docs", "scenarios", "README.md"),
      join("cli", "docs", "scenarios", "Scenario 002 — A Week in a Sole Legal Practice.md"),
      join("cli", "docs", "scenarios", "Scenario 003 — Routine reply drafts for a solo practice.md"),
      join("cli", "docs", "mvp-happy-path.md"),
    ];
    for (const relative of firstRun) {
      const body = read(relative);
      expect(body, relative).not.toMatch(/^\s*npm run (?:try|ui)\s*$/m);
      expect(body, relative).toContain("ARTURO_LLM_MODEL=qwen2.5:14b");
      expect(body, relative).toContain("PowerShell");
    }
  });

  /**
   * Arturo refuses to create or run work until a Function is staffed with
   * an AI Worker and a person who can sign off. Tutorials 01/03 shipped
   * registering Workers directly and failed at /task create; 02/05 failed
   * at /ask. The setup-and-staff sequence must precede the first work
   * command. Tutorial 04 is the standalone exception.
   */
  it("staffs a Function before tutorial work commands", () => {
    const tutorial = (name: string) =>
      readFileSync(join(tutorialsDirectory, name), "utf8");
    for (const name of [
      "01-first-capability-task.md",
      "02-planner-workflow.md",
      "03-approval-gate.md",
      "05-rejection-and-revision.md",
    ]) {
      const body = tutorial(name);
      const enterpriseAt = body.search(/^\/enterprise\b/m);
      const staffAt = body.search(/^\/staff\b/m);
      const workAt = Math.min(
        ...[/^\/task create\b/m, /^\/ask\b/m]
          .map((pattern) => body.search(pattern))
          .filter((index) => index >= 0)
      );
      expect(enterpriseAt, name).toBeGreaterThanOrEqual(0);
      expect(body, name).toContain("/function");
      expect(staffAt, name).toBeGreaterThan(enterpriseAt);
      expect(workAt, name).toBeGreaterThan(staffAt);
      expect(body, name).toContain("sign off");
    }
    expect(tutorial("04-human-tasks.md")).toMatch(
      /needs no Enterprise\s+or Function/
    );
  });

  /**
   * `npm run backup` does not include the signing secret. The backup guide
   * must name the auto-provisioned key file a first user actually has, say
   * the backup folder alone is incomplete, and pair restore of the two.
   */
  it("keeps backup guidance honest about the signing secret", () => {
    const read = (relative: string) =>
      readFileSync(join(repositoryRoot, relative), "utf8");
    const backup = read(join("docs", "BACKUP_AND_RECOVERY.md"));
    expect(backup).toContain("approval-signing-secret");
    expect(backup).toContain(".data/approval-signing-secret");
    expect(backup).toContain("not a complete backup");
    expect(backup).toContain("as a pair");
    expect(backup).toContain("APPROVAL_SIGNING_SECRET_FILE");
    expect(backup).toContain("cli/.env");
    const first15 = read(join("cli", "docs", "first-15-minutes.md"));
    expect(first15).toContain(".data/harbour/approval-signing-secret");
    expect(first15).toContain("not a complete backup");
  });
});

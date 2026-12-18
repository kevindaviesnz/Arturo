# AGENTS.md

This file provides guidance to Codex (claude.ai/code) when working with code in this repository.

## What this repository is

Arturo is an open-source (Apache License 2.0), command-line-only TypeScript application ("the operating system for
AI-native companies"). All working code lives under `cli/`. The repository root otherwise holds
product and architecture documentation (`docs/`), fictional evaluation personas (`docs/evaluation/personas/`), and top-level policy files
(`README.md`, `ARCHITECTURE.md`, `ROADMAP.md`, `SECURITY.md`, `CONTRIBUTING.md`, `LICENSE`).

Arturo's core value proposition is enforcing trust boundaries for autonomous AI agents: capability
attestation, deterministic policy enforcement, and human approval workflows. The security properties
of these mechanisms are the product, not a supporting concern — a gap in approval signing, policy
evaluation, or capability authorisation is a correctness failure of the core claim, not a peripheral
bug. Treat `runtime/approvals*`, `policy/`, and `integrations/` as the highest-scrutiny
surfaces in the codebase.

See `CONTRIBUTING.md` for contribution guidelines and core design invariants.

## Commands

All commands run from `cli/`:

```bash
npm install
npm run ui          # primary product entrypoint — the terminal interface (src/ui/lineInterface.ts)
npm run ui bot      # same interface, driven by a bot instead of a person (see below)
npm run try         # pre-seeded local sandbox demo in .data/harbour (terminal)
npm run dev         # kernel-era REPL entrypoint (src/cli.ts -> src/repl), lower-level
npm run build       # tsc -> dist/
npm run test        # vitest (watch mode)
npm run test:run    # vitest run, single-threaded, with required test-only secrets set — use this for CI-style runs
```

Run a single test file or test name with vitest directly (after copying the required env vars from
the `test:run` script, since bare `vitest` will fail on missing secrets for anything touching
approvals/human tasks/replay/API secrets):

```bash
APPROVAL_SIGNING_SECRET=test-approval-secret-000000000000 \
HUMAN_TASK_TOKEN_SECRET=test-human-task-secret-000000000000 \
RUNTIME_REPLAY_ATTESTATION_SECRET=test-replay-secret-000000000000000 \
API_SECRET_ENCRYPTION_KEY=test-api-secret-encryption-key-00000000 \
ARTURO_HTTP_ALLOWED_HOSTS=example.com \
npx vitest run src/runtime/approvalGate.test.ts
npx vitest run -t "some test name"
```

`cli/vitest.config.ts` carries the settings the suite needs to be correct, so bare `npx vitest`
gets them too and only the secrets above have to be supplied by hand. Do not remove any of them:

- `fileParallelism: false` — the suite shares SQLite and file-backed state and is not safe to run
  fully parallel.
- `pool: "forks"` — on vitest's default `threads` pool the run segfaults (exit 139) partway
  through, at a different file each time, because `better-sqlite3`'s native binding is being loaded
  into worker threads. The failure has no output and no failing test to point at.
- `setupFiles: ["./vitest.setup.ts"]` — pins `stdin`/`stdout`/`stderr` `isTTY` to false and sets
  `NO_COLOR`. Otherwise the suite's result depends on how it was launched: from a terminal,
  `isInteractiveSession()` is true, so guided flows engage where a test expected the
  non-interactive refusal, and formatter assertions see ANSI escapes. Under the old `threads` pool
  this was hidden — worker threads report `isTTY` as undefined regardless of the parent. Tests that
  want an interactive session still define `process.stdin.isTTY` themselves; do not swap this for
  `ARTURO_NON_INTERACTIVE`, which would override them.

Other scripts: `npm run kernel:test`, `npm run test-email`, `npm run demo`, `npm run try`.

### Bot mode

`npm run ui bot` opens the ordinary interface and supplies the input itself, live, at a pace a
viewer can follow. It is the same `startLineInterface` session with a driver attached that types
into the same readline — **in-process, so stdin stays a TTY** and the ~40 `isInteractiveSession()`
gates keep working. Do not turn it into a subprocess or a second renderer.

```bash
npm run ui bot                          # replay scenario 001
npm run ui bot 025                      # any scenario_harness plan by number
npm run ui bot auto "grow a practice"   # the model chooses each command
npm run ui:bot:isolated                 # against a throwaway data directory
npm run ui bot -- --pace 3000 --approve --yes
npm run ui bot -- --type-pace 0         # paste each line whole instead of typing it
```

A line is performed in three beats, all owned by `botTerminal.submit` and all varied by ±40% so
the rhythm is not metronomic: `--pace` thinking before it starts (2200ms base), `--type-pace` per
keystroke (120ms, about 100wpm), then a shorter beat before Return. Do not add a pause in the
driver as well — it used to sleep before `submit`, which stacked two waits and put the
`bot.input` event a full pause before the typing it describes. `--type-pace 0` drops the
performance and pastes each line.

The thinking beat grows with the length of what Arturo just printed
(`thinkingDelayMs`), because a one-line acknowledgement and a screen of `/timeline` do not take
the same time to take in — measured live at 2.5s after `/functions` and 6.2s after `/timeline`.
It is capped at 4× the base so a very long result cannot stall the run. The length is measured
from the *rendered* entries in `notifyTurnComplete`, which is what is on the operator's screen.

That makes a line take tens of seconds, which is why every beat is interruptible, thinking
included. Any keypress pauses; **space** — or Enter on an empty line — hands it back. Space only
resumes when the input line is empty, or a space typed mid-command would restart the bot with
half the operator's command still in the buffer. An interrupted line is abandoned with `ctrl-u`
and retyped from the start, rather than letting the operator's characters interleave into the
bot's command and be submitted as one mangled line. `notifyHumanActivity` is trusted
unconditionally because `rl.write()` emits no stdin keypress events at all — measured, so the bot
cannot pause itself.

Points to preserve when changing it (`cli/src/bot/`):

- **Most plans open with `/reset`**, which erases the installation. There is a pre-flight that
  stops and names `ui:bot:isolated`; `--yes` is the only way past it, and `ui:bot:isolated` passes
  `--yes` itself — the directory it resets is disposable by construction, so stopping to warn about
  it there would only be recommending the command the operator already ran.
- **Every bot-submitted `/approve`/`/reject` carries an explicit `--as`**, and a run without
  `--approve` refuses those lines outright — in both modes, from a plan as much as from a model.
  Without either, `resolveApprovalCommandIdentity` auto-selects the sole eligible human and the
  script's decision is recorded, inside the HMAC, under a real person's name. That is not
  hypothetical: it happened, because the refusal was autonomous-mode-only and scenario 001 contains
  `/approve`. Neither guard may be made conditional on anything else. See `THREAT_MODEL.md` item 7.
- **Autonomous mode never runs `/reset`** or any removal, whatever the model proposes, and cannot
  approve unless started with `--approve`. A refused suggestion is shown, not silently retried.
- The plan format is the expect harness's, unchanged, so `scenario_harness/plans/*.plan` work as
  they are. `botPlanSource.test.ts` fails if a plan uses a directive bot mode does not understand.
- **`@wait N` is a ceiling, not a duration — in both drivers.** The numbers had to cover the
  slowest case, so every run paid the worst case: a filmed Blueprint 1 sat still for the full 150s
  after a `/task` whose work, by the database's own timestamps, took 5.4 seconds. Bot mode polls
  `hasWorkInFlight()` (`waitForWorkToSettle` in `botDriver.ts`); the expect driver polls the same
  condition with `sqlite3 -readonly` against `<datadir>/runtime.db` (`wait_for_work` in
  `scenario_driver.exp`), because **the films are captured by the expect harness, not by bot
  mode** — `run_scenario_clean.sh` is what a recording runs, so a fix to bot mode alone does
  nothing for them. Only `queued` and `running` count as in flight: `scheduled` is a dormant
  recurring Task and `awaiting_*` is work resting on a person, and waiting on either would sit out
  the whole ceiling for nothing. Both give the work a couple of seconds to appear before deciding
  there is none, and both re-check after the settle grace rather than trusting it, because
  finishing one Task can queue the next. If the expect driver cannot read the database it sleeps
  the full N: a wrong path must make a run slow, never let it type into a screen still filling up.

Local config lives in `cli/.env` (copy from `cli/.env.example`, which must stay placeholder-only).
`.env` files are gitignored; never commit real secrets. Key env vars: `ARTURO_LLM_PROVIDER`/
`ARTURO_LLM_MODEL` (defaults to local Ollama), `ARTURO_MODEL_PROFILES_JSON` (approved model
aliases for `/next`/`/staff`), `ARTURO_PAID_ESCALATION_*` (external model escalation, fail-closed
by default), `ARTURO_WEB_SEARCH_*` (governed web search, disabled by default), `ARTURO_HTTP_ALLOWED_HOSTS`
(outbound HTTPS allowlist for Worker capabilities — required for any HTTP capability to run).

## Architecture

Read `ARCHITECTURE.md` for the conceptual model in full; the essentials:

```
Mission → Business Function → Runtime → Task → Worker
                                        ↘ approvals, Events, Memory, Health
```

- **Enterprise** — the company/org being modeled; owns Business Functions, Workers, Governance
  policies, and operating records. Multiple Enterprises can exist locally (not real tenant isolation).
- **Business Function** — a durable capability the Enterprise needs (e.g. "Customer Support").
  Owns an Objective; should never be named after a person, model, or one-off project.
- **Runtime** — the active/evaluating part of a Business Function: watches Events, decides if work
  is needed, creates Tasks, routes them to Workers. Runtime decisions may use an AI model and are
  not fixed safety rules.
- **Task** — one bounded unit of work with status, required capabilities, selected Worker, routing
  reason, Governance state, result, and an evidence label. A completed Task is not automatically
  correct or verified — approval to run is not approval of the eventual result.
- **Worker** — executes Tasks; kind is `ai` (archetype + model) or `human`. Registration proves
  nothing about a human's identity or authority.
- **Governance / policy** — deterministic (non-model) rule evaluation that allows, denies, or
  requires Human approval for a Task. Approval chains are cryptographically signed and verified.
- **Events / Memory / Health** — Events record things that happened (not guaranteed delivery);
  Operational Memory stores scoped, evidence-labeled lessons for future work (model-generated
  lessons without evidence can be quarantined); Health summarizes recorded outcomes for a Business
  Function — none of these prove real-world correctness or safety.
- **Low-level kernel** (`cli/src/kernel/`) — a cooperative, generator-based process kernel
  underneath all of this: capability calls, deterministic workflow definitions, snapshotting, and
  replay. Normal product usage goes through the primary command surface (`/help`); the kernel/replay
  commands are exposed for developers via `/help all` and are not the primary UX.

### Two parallel entrypoints — know which one you're touching

- **`npm run ui`** → `cli/src/ui/lineInterface.ts` is the maintained, documented product surface.
  It drives `runtime/workerRuntime`, `runtime/businessFunctionRuntimeCoordinator`, and
  `scheduling/eventScheduleRuntime` directly, with its own command parsing/state in `cli/src/ui/`
  (files prefixed `ui*Entries.ts`/`ui*Commands.ts`).
  It reads persisted runtime state via `uiRuntimeSnapshot.ts`.
- **`npm run dev`** → `cli/src/cli.ts` boots the `Kernel` (`cli/src/kernel/kernel.ts`) and the older
  REPL (`cli/src/repl/`, commands in `cli/src/repl/commands.ts` and `*Commands.ts` siblings) — this
  is the lower-level/legacy path.

When changing user-facing behavior, check whether it needs to change in `src/ui/` (current
product), `src/repl/` (legacy REPL), or both — they are separate command implementations, not
shared. Command help text is generated from what's actually wired up (`/help`, `/help <command>`,
`/help all`); treat the running help output and tests as authoritative over documentation prose,
per `cli/docs/README.md`.

### Current state vs. intended design

This is pre-release. The architecture above describes the intended model; parts are partially
implemented or knowingly simplified. Do not assume a described guarantee is enforced end to end
without checking the implementation.

Known simplifications:

- Multiple Enterprises can exist locally, but there is no real tenant isolation.
- A completed Task is not verified-correct; approval to run is not approval of the result.
- Worker registration proves nothing about a human's identity or authority.
- Events are recorded, not guaranteed-delivered.
- Health summarises recorded outcomes only — it is not evidence of real-world correctness or safety.

<!-- TODO(Kevin): add any other areas that are aspirational rather than enforced,
     particularly anywhere the docs state a guarantee the code doesn't yet make. -->

### Directory map (`cli/src/`)

- `kernel/` — process kernel: capability registry/dispatch/policy, workflow definitions, scheduler,
  snapshot + replay.
- `runtime/` — the governed runtime built on the kernel: approvals (chain, gate, policy, signing),
  Business Function runtime (coordinator/evaluator/routing), cron & scheduled jobs + dead-letter
  queue, capability attestations/receipts, Human Tasks, notifications, runtime event log + replay/
  historical reconstruction.
- `agents/` — AI Worker archetypes, capability classification, prompt building for workers and
  workflow planning, workflow execution/queueing.
- `control/` — Worker registry (`workers.ts`), event store, workflow compiler/runner, run store.
- `business/` — Business Function definitions and their runtime/store/factory.
- `policy/` — deterministic policy engine: rules, roles, scopes, conflict resolution, inheritance,
  audit log/events.
- `task/` — Task execution engine, replay/resume, event store.
- `procedures/` — the Procedure-by-reference model: a Task carries a lean `procedureRef`
  (`proc-<id>@<version>`) and the runtime resolves a versioned, HMAC-integrity-signed, governed
  Procedure at execution (`procedureResolution.ts` does parse → verify → capability-authorize →
  fail closed). Instructions never travel in the task payload. Registry is currently in-memory
  (`procedureStore.ts`); deterministic-step execution and persistence are follow-ups.
- `core/` — small cross-cutting helpers, incl. `interactivity.ts` (`isInteractiveSession()`:
  non-interactive under non-TTY / `CI` / `ARTURO_NON_INTERACTIVE`, so headless runs refuse
  interactive prompts instead of hanging and approvals stay fail-closed).
- `storage/` — SQLite (`better-sqlite3`) repositories, one per record type (jobs, approvals, workers,
  policies, artefacts, events, secrets, etc.) plus `database.ts`/`runtimeDatabase.ts` and
  `runtimeStoragePaths.ts` for path/location resolution.
- `integrations/` — outbound side effects: HTTP capability adapters (GET/POST/webhook) with
  HTTPS-only + host-allowlist enforcement, API secret store/injection/rate-limit/retry, email
  sender, governed web search (Brave/SearXNG).
- `llm/` — model clients (Ollama, Gemini), model routing/profiles, usage tracking.
  `modelRouting.ts`/`modelProfiles.ts` implement the local-first / approved-alias / fail-closed
  external escalation described in `docs/Model_Routing.md`.
- `events/`, `scheduling/`, `delegation/`, `memory/`, `health/`, `governance/`, `enterprise/`,
  `chat/`, `guidance/`, `risk/`, `staffing/` — one subsystem each, generally with a `*Store`/
  `*Repository` (persistence), a `*Runtime`/`*Engine` (logic), and paired `.test.ts` files.
- `ui/` — the `npm run ui` product surface (see above).
- `repl/` — the legacy `npm run dev` command surface (see above).
- `offterminal/` — opt-in passkey-verified off-terminal sign-off listener (localhost-only, behind the
  business's own tunnel). *(Note: there is no `server/` or `company/` web overview surface in this
  checkout.)*

### Conventions to preserve (from `CONTRIBUTING.md`)

- Business Functions own outcomes; Workers are replaceable execution resources — don't collapse
  that distinction (e.g. don't hang persistent state off a Worker that belongs to the Function).
- Consequential/external actions go through deterministic Governance/policy checks, not model
  judgment.
- Evidence provenance and uncertainty stay visible in anything user-facing (e.g. evidence labels,
  "model synthesis" vs. verified evidence) — don't silently upgrade model output to fact.
- **A decision must record the same thing however it was made.** Any decision surface (terminal
  commands or off-terminal sign-off) must call the canonical runtime functions (`decideApproval` /
  `decideRejection`, `refuseUndesignatedApprover`, `validateJobArtefactReviewer`,
  `recordJobArtefactDecision`, `signOffTaskResult`, `setAsideTaskResult`, `completeHumanTaskAs`,
  `createTask`) rather than reimplementing any step, and must refuse *before* mutating state.
  Keep go-aheads and sign-offs strictly separate, and preserve `jobContentHash` binding on signed
  go-ahead requirements and decisions (`runtime/approvalJobBinding.ts`).
- **Per-business external-model fencing:** Cloud `/model` choices enforce a fail-closed session cap
  (`llm/modelRouting.ts`) and require `externalModelsAllowed: true` on the business's signed
  practice setting (`work/practiceSetting.ts`) before prompts leave this machine.
- **Signed-off exports are MAC-verified:** `runtime/signedOffExport.ts` writes both `Export Body
  SHA-256` and a domain-separated `Export HMAC-SHA256`, which `examples/email-outbound-bridge/`
  verifies fail-closed before drafting or sending.
- **A review link names its reviewer, bound by HMAC** (`runtime/reviewCredential.ts`), and expires
  after 24 hours. The whole credential travels in the single `token` parameter because
  `redirectTokenToCookie` exchanges that parameter for a path-scoped cookie and drops everything
  else — separate `reviewer`/`issued`/`signature` parameters would not survive to the POST. There
  is deliberately no fallback to accepting a bare bearer token: that fallback *was* the defect,
  where the decision was attributed to whatever mutable `job.worker` said at the time.
- The rules in `agents/outputBoundaries.ts` are *enforced*, not merely stated in the prompt:
  `validateWorkerOutputIntegrity` fails the Task for claimed research it did not do, invented
  author-year citations, an invented signatory or title, any link that was not in the material
  the Worker was given, and a claim to have made a record change the Task asked for
  (`RECORDS_BOUNDARY`, `findClaimedRecordChange`; an AI Worker cannot add, change or remove records) (`agents/outputProvenance.ts`; the Worker is asked once more first, and the
  second answer is held to the same check). A local model complies with a prompt
  rule intermittently — one run left `[Title]` blank as asked, the next closed the same guide
  "prepared by [Name], Human Researcher" — so anything in those boundaries that would matter to a
  reader needs a check here too, not just a sentence in the prompt.
- External side effects (HTTP, email, web search) require an explicit, authorised capability on the
  Worker/Task — nothing reaches the network implicitly.
- Almost every module has a co-located `<name>.test.ts`; new logic modules are expected to follow
  that pattern rather than being tested only through integration tests.

## Security

See `THREAT_MODEL.md` for the precise trust boundary — what the governance/approval/procedure
controls do and do not defend against (single-tenant, operator-trusted host; the residual gaps are
the locally co-located symmetric signing key, enterprise-scoped unsigned Operational Memory, and
unsandboxed in-process workers). See `SECURITY.md` for the reporting process. Given that governance
and approval enforcement are the product's core claim, treat any finding in `runtime/approvals*`,
`policy/`, `procedures/`, `integrations/`, or `offterminal/` as high severity by default rather than
triaging it as a routine bug. The approval trust anchor is HMAC-signed across decision, requirements
envelope (including `jobContentHash`), and procedure — preserve that when changing any of them.

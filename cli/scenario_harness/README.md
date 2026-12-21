# Scenario harness

Drives the real product (`npm run ui`) through a scenario's commands against the
recommended local model (Ollama/`qwen2.5:14b`, 16 GB-class machine;
`llama3.2:latest` is the smaller-machine option) with isolated state, and
captures a transcript.
Used to keep `cli/docs/scenarios/*.md` honest against current behaviour and to
produce paired evidence captures.

## Guide ↔ plan ↔ evidence

| Piece | Home | Role |
|---|---|---|
| Guide | `cli/docs/scenarios/Scenario NNN — ….md` | canonical instructions a reader follows |
| Plan | `cli/scenario_harness/plans/NNN.plan` | executable reproduction source |
| Current evidence | `evidence/scenarios/scenario-NNN-transcript.md` | provenance-stamped capture of a current run |
| Historical evidence | `evidence/archive/scenario-transcripts/v0.5.0-2026-07/` | July 2026 `worker-cli@0.5.0` captures; not instructions |
| Blueprints | `evidence/blueprints/blueprint-N-….md` | public historical evidence; plans `blueprint-*.plan` |

Core scenarios are numbered 001–018 in reading order. Plans 001–016 pair
with core guides. Scenarios 017–018 are labelled fleet/Procedures guides
with no harness plan or captured evidence yet. Sector appendix cards have
no plans; they point to the core guide that teaches the lesson. Producer defaults: `run_wave.sh`, `run_batch.sh` and `run_regen.sh`
write current evidence to `evidence/scenarios/`; `run_blueprints.sh`
publishes to `evidence/blueprints/` (override with
`ARTURO_BLUEPRINT_OUT_DIR`); `verify.sh` summarises the historical archive by
default and takes a directory argument for current captures. Captures are
sanitised at capture/conversion (ANSI/control stripped; token values and
personal paths redacted) and stamped by `txt_to_md.sh` with date, Arturo
version, model, plan, guide and limits — override via `ARTURO_EVIDENCE_*`
environment variables. Capture producers default both `ARTURO_LLM_MODEL` and
`ARTURO_EVIDENCE_MODEL` to `qwen2.5:14b`; override both together for another
model so a transcript cannot run one model and stamp another. Provenance
rules: `evidence/README.md`.

Plans numbered `001`–`016` pair with core guides in `cli/docs/scenarios/` (003 capture pending Phase 5). The named plans
cover the two things that need re-checking after any UX change:

- `investor-0*.plan` — progressive demonstration plans driven through the
  terminal. Run these before any live presentation to verify end-to-end flows.
- `switch-free-*.plan`, `model-is-not-a-switch.plan` — every guided menu, the
  edit flows, the file flows, and the rule that the model can only be chosen
  with `/model`. Run these after changing any command surface.

A plan that drives `/staff` cannot assert an exact number of replies: the plan
is model-generated, so the count of proposed Workers varies. Send a few more
`yes` lines than you expect; extra replies land on "Nothing to confirm" and are
harmless.

## Run one scenario

```bash
cd cli
mkdir -p ../evidence/scenarios
scenario_harness/run_scenario.sh scenario_harness/plans/009.plan s009 \
  "../evidence/scenarios/.raw-009.txt"
ARTURO_EVIDENCE_PLAN="cli/scenario_harness/plans/009.plan" \
ARTURO_EVIDENCE_GUIDE="cli/docs/scenarios/Scenario 009 — Retail Feature Assessment.md" \
  scenario_harness/txt_to_md.sh \
  "../evidence/scenarios/.raw-009.txt" \
  "../evidence/scenarios/scenario-009-transcript.md" \
  "Scenario 009 — Retail feature assessment"
rm -f ../evidence/scenarios/.raw-009.txt
```

`run_scenario.sh` exports test-only signing secrets (for reproducibility;
local terminal use auto-provisions the approval key and does not need them)
and an isolated
`ARTURO_DATA_DIRECTORY`/`ARTURO_RUNTIME_DATABASE_PATH` under `cli/.data/<subdir>`
(gitignored), strips ANSI + spinner frames, and writes the transcript.

## Plan file directives (`scenario_driver.exp`)

| Line | Effect |
|------|--------|
| `/command ...` | sent to the UI verbatim; may contain `{{VAR}}` |
| `yes` / `1` / free text | sent as a reply (menu answers, confirmations) |
| `@cap VAR {regex}` | after the **next** sent command, capture regex group 1 into `VAR` |
| `@staff /staff ...` | send the staff command, then answer `yes` once per proposed Worker |
| `@wait N` | sleep N seconds so the runtime can execute queued model work |
| `@timeout N` | per-command expect timeout for following commands |
| `@note text` / `# comment` | annotation / ignored |

Uncaptured `{{VAR}}` renders as the doc-style placeholder (`TASK_ID` → `<task-id>`),
so a broken step reads exactly like following the doc literally.

## The canonical "work runs to completion" flow

Current product requires an Enterprise that is **set up and staffed** before it
will create or run work. The validated happy path is:

```text
/enterprise create "<Co>" --mission "..."
/function create "<Function>" --enterprise "<Co>" --objective "..."
/add-human-worker "<Approver>" --archetype guardian --availability available
/function start "<Function>"
/staff --enterprise "<Co>"            # answer yes per proposed Worker
/task create "<bounded instruction>"  # routes to a staffed Worker
/approve <task-id>                     # attributed to the registered approver
# wait, then:
/task inspect <task-id>                # Completed · Evidence: Unverified model synthesis
```

Notes:
- `/task create` fails with **"No Functions are available"** if no Function exists,
  and **"has no Worker assigned … /staff does that"** if the Function is unstaffed.
- `/ask` requires Enterprise + Function + Worker (the "ready for work" gate).
- `/staff` adds a human-approval rule for sensitive work, so review/analysis
  tasks land in **Awaiting approval** until `/approve`.
- `/approve` needs a registered approver (`/add-human-worker`, approve role);
  the operator at the keyboard is not assumed to be an accountable signer.

## Running a plan live, in-process (`npm run ui bot`)

The expect driver above runs headless against a pty and produces a transcript
afterwards. Bot mode replays the **same plan files** in the ordinary interface,
live, so the run can be watched:

```bash
npm run ui bot            # 001
npm run ui bot 010        # any plan in plans/
npm run ui:bot:isolated   # against a throwaway data directory
npm run ui bot -- --pace 3000 --approve --yes
npm run ui bot -- --type-pace 0   # paste each line instead of typing it
```

Each line is performed in three beats, each varied by ±40% so the rhythm is not
metronomic:

| Beat | Flag | Default |
|------|------|---------|
| thinking, before it starts typing | `--pace` | 2200ms base, longer after a long result |
| per keystroke | `--type-pace` | 120ms (~100wpm) |
| checking it over, before Return | — | 8 keystrokes |

Measured on a pty at the defaults: 2.4s thinking, 6.5s to type 55 characters,
0.8s before it ran. Scenario 001's task instruction is about 330 characters, so
it is on screen for roughly 40 seconds. `--type-pace 0` drops the performance
and pastes each line instead.

The thinking beat scales with how much Arturo just printed — 2.5s after
`/functions`, 6.2s after `/timeline`, capped at 4× the base — so a long result
gets time to be read and a short one does not waste it.

**Space pauses and restarts it.** Any key pauses; space, or Enter on an empty
line, hands it back; Ctrl+C stops it. Pausing during any beat abandons the
half-typed line and retypes it from the start when you hand the terminal back,
so a partial command is never submitted. (Space only resumes on an empty input
line — once you have started typing, a space is a space.)

It is not a replacement for the expect harness — that tests a fresh process over
a real pty, which bot mode cannot. Differences worth knowing:

| | expect driver | bot mode |
|---|---|---|
| `@cap` | matched against pty output, ANSI and spinner frames included | matched against the rendered entries, colour stripped |
| `@staff` | send a few more `yes` lines than you expect | answers while the review is actually open, so the count is a fact |
| `@timeout` | per-command expect timeout | no effect — each command is awaited; announced once per run |
| unknown `@directive` | may pass silently | shown as an entry, and `botPlanSource.test.ts` fails |

**Plans do not open with `/reset`.** No script can confirm a wipe: `/reset`
needs the owner's password and the typed business name, and the bot refuses it.
Each harness run gets a fresh `.data/<name>` folder instead, and
`ui:bot:isolated` runs in a new temporary folder every time. `planResetsState`
still stops any plan that contains `/reset` and names `ui:bot:isolated`.

`--approve` lets the run sign off governed work as `Arturo Bot (automated, not a
person)`. That name is inside the signed decision and marked as bot-signed
wherever an approver is shown, and `bot.*` events go to `/timeline`. It is not
human review — see `THREAT_MODEL.md` item 7.

`npm run ui bot auto "<goal>"` drops the plan and lets the model chosen by
`/model` pick each line. It is a demonstration of the product driving itself,
not a benchmark: a small local model proposes commands that do not exist and
prose instead of commands, and you will watch it be refused and recover.
Refusals are shown. It never runs `/reset` or a removal, whatever it proposes.

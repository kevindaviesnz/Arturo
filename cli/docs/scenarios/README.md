# Arturo scenario guide

These scenarios are exercises you can copy and run. They use Arturo's current
terminal. Each one shows a different way of working.

Each scenario keeps four things apart. AI model output is one thing. Checked
proof is another. Human authority is another. Action in the outside world is
the last one. Do not mix them up.

Some words in Arturo need a short meaning:

- An **Enterprise** is the business in Arturo.
- A **Function** is one area of work.
- A **Worker** does work in a Function. A Worker can be AI or a person.
- A **Task** is one clear job.
- An **approval**, or **go-ahead**, lets a Task run. It does not mean the
  result is right.
- A **sign-off** comes later. A named person reads the finished result and
  accepts it.
- **Governed** means Arturo kept the approval and check records.
- **Synthetic** means fake. These exercises use fake data.
- A **harness plan** is the paired test script for a guide. It helps check
  that the guide and test stay in step.
- A **tier** is a group label. It tells you who a scenario is for.

New to Arturo? Read these first. Start with the
[project README](../../../README.md). Then read
[Arturo in plain English](../../../docs/START_HERE.md). Then read the
[first 15 minutes](../first-15-minutes.md) guide. Read them before you run a
scenario. The [command reference](../command-reference.md) is the authority
for exact command syntax. “Authority” means it is the source to trust.

## Reading paths

There are **18 core scenarios**. Each one teaches a different lesson. They
are numbered in reading order, from 001 to 018.

There are also **15 sector appendix cards** in
[`sector-library/`](./sector-library/README.md). A card is a short sector
example. It is not a full guide. It does not teach a new lesson. Pick a card
only if its sector is close to your work. Then run the core scenario it
points to.

- **Start here.** Read
  [Scenario 001](<./Scenario 001 — Content Creation for a Solar Company.md>)
  for a first run. Then read
  [Scenario 002 — A week in a sole legal practice](<./Scenario 002 — A Week in a Sole Legal Practice.md>).
  It covers morning intake, approvals in the day, and a Friday round-up.
  Follow it with
  [Scenario 003 — Routine reply drafts for a solo practice](<./Scenario 003 — Routine reply drafts for a solo practice.md>).
  Scenarios 002 and 003 cover the donkey-work three. “Donkey work” means
  routine work that takes time. Current-evidence capture for Scenario 003 is
  pending Phase 5. “Capture” means a saved record of a real run. Do not cite
  a transcript for it yet.
- **Capability tour.** Scenarios 004–015 each show one way of working.
  They cover Schedules, Memory, approval gates, deny rules, Delegation,
  Human Tasks, rule checks, evidence, Events, Health and Artefacts.
  Delegation means one Function asks another to do a clear piece of work.
  An Artefact is a saved piece of work. An Event is a signal that something
  happened.
- **Capstone.** [Scenario 016](<./Scenario 016 — National Emergency Management.md>)
  joins the parts in one exercise.
- **Fleet and Procedures — audience decision pending.** Scenario 017 is
  about governing many agents at once. Scenario 018 is about signed
  Procedures. A Procedure is a fixed set of steps. Neither guide is about a
  solo practice. No one has decided their audience yet. They may be a second
  audience. Or they may be an appendix. A title is a scenario premise, not a
  product claim. “Premise” means the idea the exercise starts from.
- **Sector appendix.** The 15 cards keep sector entry points. They do not
  pretend each sector is a distinct scenario.

## Before running a scenario

Start Arturo from the `cli/` folder. Name the recommended model yourself.
Do this until Arturo's default model is aligned. Run the command for your
computer:

```bash
# macOS / Linux
ARTURO_LLM_MODEL=qwen2.5:14b npm run ui
```

```powershell
# Windows PowerShell
$env:ARTURO_LLM_MODEL='qwen2.5:14b'; npm run ui
```

```bat
:: Windows cmd
set ARTURO_LLM_MODEL=qwen2.5:14b && npm run ui
```

Check what Arturo reports. It should say `Local only (qwen2.5:14b)`. You may
see this on the startup governance line. That line shows once a business
exists. You can also check under `/governance`.

Inside Arturo, use `/help <command>` for full syntax. Syntax means the exact
way to type a command. Help also gives recovery guidance. That means what to
do when a command fails. Names with spaces must be quoted. Sentences with
spaces must be quoted too.

Each scenario starts with an optional `/reset`. Be careful. `/reset`
permanently removes the current local Arturo state. You cannot undo it. Skip
it if you want to keep your work. That includes Enterprises and Workers. It
includes Functions, Events, and Memory. It includes policies and approvals.
It includes Human Tasks, chats, and Delegations. A **Human Task** is a job
for a person, not for AI.

Or run the scenario in a throwaway data folder. Set
`ARTURO_DATA_DIRECTORY` to that folder. “Throwaway” means you can delete it
later.

When you do reset, the owner signs in first. Arturo offers a copy of signed
records. Type `no copy` to skip that copy. Then confirm the reset. Type each
business name exactly as prompted. Or type `wipe everything` when there is no
business. A bare `yes` deletes nothing. Every later command would then run
against the old state.

The examples assume Ollama is available. Ollama runs the local AI model. The
recommended model is `qwen2.5:14b`. It needs a 16 GB-class machine.
`llama3.2:latest` is the smaller-machine option.

Until the runtime default is aligned, name qwen yourself. Start Arturo with
`ARTURO_LLM_MODEL=qwen2.5:14b`. Or pick qwen with `/model`. If you do not,
the banner may show llama. That can happen even when qwen is installed.

Model wording will vary each run. Copy IDs from Arturo's output. Do this
wherever a command has a placeholder. For example, `<task-id>` is a
placeholder. Replace it with the real ID Arturo showed you.

### Signing secrets (for approvals and human-task links)

You do not need to set signing secrets by hand. Not for local terminal
scenario runs. Here is why:

- The **local approval signing key auto-provisions**. That means Arturo makes
  the key for you. It makes the key in Arturo's data directory. It does this
  on first run in offline local mode. So `/approve` and `/reject` produce
  signed decisions. You do not need a secret in `cli/.env`. That local key
  lives beside the data it protects. That is convenient. It is
  tamper-evident. That means changes can be spotted. It is not a production
  secret-storage model. Networked or server-style runs fail closed. “Fail
  closed” means they stop safely. They need a valid external key. Set
  `APPROVAL_SIGNING_SECRET` to supply one. Or set
  `APPROVAL_SIGNING_SECRET_FILE`.
- `HUMAN_TASK_TOKEN_SECRET` **never auto-provisions**. But terminal Human
  Tasks do not need it. They finish through terminal commands. Those commands
  are `/complete-human-task`, `/block-task`, and `/revise-task`. The secret
  only enables signed browser review links. Set it only when you serve those
  links. Use a unique value. Do not use a placeholder. Make it at least 32
  characters long.

Archived transcripts sit under `evidence/archive/`. They were captured with
test values set. So some show a real `Open` URL. Some show signed approvals.
That was a harness choice. It made captures easier to repeat. It is not a
first-user requirement.

### The setup-and-staff pattern

Arturo will not create work for an Enterprise that is not set up. It will not
run work for one that is not staffed. So most scenarios share the same
opening shape:

```text
/enterprise create "<Co>" --mission "..."
/function create "<Function>" --objective "..."
/add-human-worker "<Approver>" --archetype guardian
/function start "<Function>"
/staff        # answer yes to each proposed Worker
```

Only then can `/task create` route work. It routes to a staffed Worker.
“Route” means send to the right Worker.

`/staff` also records a safety rule. Sensitive work needs a human sign-off.
So analysis and review Tasks wait in **Awaiting approval**. They wait until
you run `/approve`. The approval is attributed to the registered approver.
“Attributed” means the record names that person.

### Transcripts are historical captures, not instructions

Captured transcripts live in the repository's
[`evidence/`](../../../evidence/README.md) directory. A transcript is a saved
record of a past run. Historical wrapped captures sit in `evidence/archive/`.
Public blueprint evidence sits in `evidence/blueprints/`. No raw captures sit
beside these guides.

The archived captures are historical. They are pre-v1. Most are stamped
`worker-cli@0.5.0`. None is the canonical instruction form. “Canonical” means
the one form to trust. The scenario guide is canonical. The harness plan for
a scenario is canonical too. A transcript only shows what one past run looked
like.

Treat any transcript as dated evidence. Check where it came from. Check that
before you draw conclusions from it:

- **Date and version:** When was it captured? Against which Arturo version? A
  v0.5.0 capture does not describe current behaviour.
- **Model:** Which local model produced the wording? Model output varies. It
  is not verified fact.
- **Plan and guide:** Which harness plan generated it? Which scenario guide
  generated it? If they disagree with the transcript, the guide prevails.
  “Prevails” means the guide wins.
- **Limits:** Older captures may have truncated output. “Truncated” means cut
  short. They may have expired human-task links. They may have personal
  paths. They may have control characters. Do not copy commands from a
  transcript. Do not copy links from one either. Copy them from the guide.

The old Scenario 012 is now a sector appendix card. It has no
auto-captured transcript. It needs a configured Web Search provider. It
needs design files a person made. So you run that work by hand.

## Scenario map

| # | Scenario | Tier | Distinct lesson |
|---|---|---|---|
| 001 | [Solar customer education](<./Scenario 001 — Content Creation for a Solar Company.md>) | Start here | Baseline first run; read-only Worker chat |
| 002 | [A week in a sole legal practice](<./Scenario 002 — A Week in a Sole Legal Practice.md>) | Start here | Donkey-work week: intake, approvals, Friday round-up |
| 003 | [Routine reply drafts for a solo practice](<./Scenario 003 — Routine reply drafts for a solo practice.md>) | Start here | Donkey-work replies; reject, revise, named sign-off |
| 004 | [SaaS support triage on a schedule](<./Scenario 004 — SaaS Support Triage on a Schedule.md>) | Capability tour | Schedule creates a waiting Task |
| 005 | [HR policy drafting with house style](<./Scenario 005 — HR Policy Drafting with House Style.md>) | Capability tour | Scoped Memory shapes method, not conclusion |
| 006 | [Manufacturing QA reject then approve](<./Scenario 006 — Manufacturing QA Reject then Approve.md>) | Capability tour | Both sides of the deterministic gate |
| 007 | [Cybersecurity incident response](<./Scenario 007 — Cybersecurity Incident Response.md>) | Capability tour | Deny declared execution; analysis still gated |
| 008 | [Therapeutic target assessment](<./Scenario 008 — Therapeutic target assessment.md>) | Capability tour | Cross-Function Delegation; requester accountable |
| 009 | [Retail feature assessment](<./Scenario 009 — Retail Feature Assessment.md>) | Capability tour | AI assessment is not the human decision |
| 010 | [Charity safeguarding intake](<./Scenario 010 — Charity Safeguarding Intake.md>) | Capability tour | Which rule actually holds the Task |
| 011 | [Newsroom fact-check desk](<./Scenario 011 — Newsroom Fact-Check Desk.md>) | Capability tour | Evidence separation and partial hold |
| 012 | [Telecom NOC event chain](<./Scenario 012 — Telecom NOC Event Chain.md>) | Capability tour | Fixed rule publishes an Event on completion |
| 013 | [Port logistics health](<./Scenario 013 — Port Logistics Health.md>) | Capability tour | Health from outcomes vs truthful Unknown |
| 014 | [Cost estimation from an Artefact](<./Scenario 014 — Cost Estimation from an Artefact.md>) | Capability tour | Artefact-bounded work; missing inputs listed |
| 015 | [Architecture practice artefact round trip](<./Scenario 015 — Architecture Practice Artefact Round Trip.md>) | Capability tour | Exact bytes out and back; approval does not inherit |
| 016 | [National emergency management](<./Scenario 016 — National Emergency Management.md>) | Capstone | Full combination finale |
| 017 | [Governing 100 agents at a supposed 99% accuracy](<./Scenario 017 — Governing 100 Agents at 99 Percent Accuracy.md>) | Fleet proof (audience pending) | Guardian gate, circuit breaker, 5% human audit |
| 018 | [Governed Patch Tuesday (signed Procedures)](<./Scenario 018 — Aotearoa Managed Infrastructure Governed Patch Tuesday.md>) | Fleet proof (audience pending) | Signed Procedures, ring promotion, rollback |

Sector examples live in the
[sector appendix](./sector-library/README.md). They are cards, not numbered
scenarios.

## Old number map

The set used to have 55 numbered guides. Many taught the same lesson in a
different sector. In December 2026 it was cut to 18 core scenarios and 15
sector cards. Old transcripts keep their old numbers. Use this map to find
where an old guide went.

| Old | Now |
|---|---|
| 001 | Core 001 |
| 002 | Core 009 |
| 003 | Merged into Core 006 and 005 |
| 004 | Merged into Core 006 |
| 005 | Merged into Core 009 |
| 006 | Merged into Core 001 |
| 007 | Merged into Core 005 and 012 |
| 008 | Core 007 |
| 009 | Core 008 |
| 010 | Merged into Core 007 |
| 011 | Merged into Core 006 and 003 |
| 012 | Sector appendix card |
| 013 | Core 002 |
| 014 | Core 004 |
| 015 | Core 005 |
| 016 | Core 006 |
| 017 | Sector appendix card |
| 018 | Sector appendix card |
| 019 | Core 011 |
| 020 | Sector appendix card |
| 021 | Merged into Core 007 |
| 022 | Sector appendix card |
| 023 | Merged into Core 015 |
| 024 | Sector appendix card |
| 025 | Core 010 |
| 026 | Sector appendix card |
| 027 | Merged into Core 014 |
| 028 | Merged into Core 012 |
| 029 | Merged into Core 015 |
| 030 | Sector appendix card |
| 031 | Merged into Core 004 and 005 |
| 032 | Sector appendix card |
| 033 | Sector appendix card |
| 034 | Sector appendix card |
| 035 | Core 012 |
| 036 | Sector appendix card |
| 037 | Merged into Core 011 and 010 |
| 038 | Sector appendix card |
| 039 | Core 013 |
| 040 | Core 014 |
| 041 | Merged into Core 014 |
| 042 | Merged into Core 004 |
| 043 | Merged into Core 007 |
| 044 | Merged into Core 016 |
| 045 | Sector appendix card |
| 046 | Merged into Core 016 |
| 047 | Merged into Core 016 |
| 048 | Merged into Core 016 |
| 049 | Merged into Core 016 |
| 050 | Core 016 |
| 051 | Core 015 |
| 052 | Core 017 |
| 053 | Sector appendix card |
| 054 | Core 018 |
| 055 | Core 003 |

## What is checked automatically

`src/ui/uiScenarioDocsConformance.test.ts` runs with the normal test suite.
It keeps these documents honest as the terminal changes. It checks that every
scenario:

- uses only commands in the primary terminal help catalog;
- uses only flags that each command's own `/help` usage documents. So a
  renamed or removed flag fails the build. It does not silently mislead a
  reader;
- does not reintroduce removed low-level syntax;
- contains commands, a verification step, and a safe completion condition.

The same flag and command checks run across the whole of `cli/docs/`. A
relative-link check runs too. That check makes sure links point to real
files.

These are static checks. “Static” means they read the documents. They do not
run the scenario. They prove a scenario is still *expressible* in the current
terminal. That means you can still type it. They do not execute it.

Running a scenario end to end needs more. It needs a local model provider. It
needs human judgement about the result. So that stays a manual exercise.

## Two ways Arturo creates work

Arturo can create work in these ways:

- `/ask "<objective>"` plans bounded, one-off workflow work. “Bounded” means
  kept within clear limits. A workflow is a set of steps in order. Use
  `/ask` for a deliverable with a clear end. A deliverable is the finished
  piece of work. It stops at a plan. `/start <workflow-run-id>` creates the
  Tasks. It also begins execution. Execution means carrying out the work.
- A running Function evaluates `/event publish ...` signals. It may create
  Tasks. Use it for a lasting organisational responsibility. That means an
  area the business must keep watching.
- `/task create "<task>" [--job "<job>"]` creates one bounded Task directly.
  Arturo infers its Function only when one is clearly suitable. “Infers”
  means Arturo works it out. Then it uses that Function's staffed Worker
  capabilities. A capability is a kind of work a Worker can do.
- `/workflow create ... --step ...` saves an explicit multi-Worker sequence.
  “Explicit” means you state each step. `/run <workflow>` starts it.

These are different ways of working. None of them implies outside access.
They do not imply access to websites or inboxes. They do not imply access to
repositories or databases. They do not imply access to laboratory systems.
They do not imply access to business applications or current records. Outside
access needs a connector. A connector must be configured explicitly first.

## Evidence and safety rules

- `Unverified model synthesis` is a proposal. It is not established fact.
  That label means the AI wrote a draft. No one has checked it yet.
- Human-entered Memory is an assertion. An assertion is a claim someone made.
  It is not independent verification. It is not proof on its own.
- Approval authorises execution. It lets the Task run. It does not certify
  the resulting answer. It does not prove the answer is right.
- Worker chat is read-only. It cannot send email. It cannot change records.
  It cannot approve work. It cannot execute tools.
- Registering a Human Worker proves little on its own. It does not prove
  identity. It does not prove employment or qualifications. It does not
  prove legal authority.
- Do not put secrets into these fake exercises. Do not put personal
  information in. Do not put privileged material in. “Privileged” means
  private legal material. Do not put health data in. Do not put claim files
  in. Do not put credentials in. Do not put live incident data in.
- High-impact decisions stay with authorised people. Those people must use
  verified evidence.

## How to verify a scenario

Use the supported inspection surface. That means the commands Arturo provides
for checking. Type these:

```text
/overview
/workers
/tasks
/task inspect <task-id>
/events
/timeline
/approvals
/human-tasks
/artefacts
```

For an enduring Function, also use these. “Enduring” means lasting. **Health**
shows how the work has gone so far. It does not show that a result is right:

```text
/function inspect "<job>"
/health "<job>"
/memory
```

Exact prose is model-generated. “Prose” means the wording. So do not match a
sample paragraph word for word. Verify the lifecycle state instead. That
means where the Task sits: waiting, running, or done. Verify routing. Verify
evidence labels. Verify approvals. Verify the audit records. An audit record
shows who did what, and when.

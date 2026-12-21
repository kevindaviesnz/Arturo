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

The scenario map below is numbered for stable references. The numbers are not
a reading order. Each scenario also has a tier. Choose by the job you are
doing:

- **Start here — the solo-professional week.** Begin with
  [Scenario 013 — A week in a sole legal practice](<./Scenario 013 — A Week in a Sole Legal Practice.md>).
  It is the closest match to a solo professional. The professional hands over
  the “donkey work”. That means routine work that takes time. The week covers
  morning intake and approvals in the day. It ends with a Friday round-up.
  Follow it with
  [Scenario 055 — Routine reply drafts for a solo practice](<./Scenario 055 — Routine reply drafts for a solo practice.md>).
  That guide completes the donkey-work three as a named exercise. Then read
  [Scenario 001](<./Scenario 001 — Content Creation for a Solar Company.md>)
  and [Scenario 014](<./Scenario 014 — SaaS Support Triage on a Schedule.md>).
  Current-evidence capture for Scenario 055 is pending Phase 5. “Capture”
  means a saved record of a real run. Do not cite a transcript for it yet.
- **Capability tour.** Scenarios 001–011 and 014–016, 023, 028, 029, 035,
  039, 040 and 051 each show one way of working. They cover routing and
  approval. They cover rejection and **Delegation**. Delegation means one
  Function asks another to do a clear piece of work. They cover
  **Artefacts**. An Artefact is a saved piece of work. They cover event
  chains. An **Event** is a signal that something happened. Each guide uses a
  small setting.
- **Sector library.** Scenarios 017–022, 024–027, 030–034, 036–038 and
  041–047 use the same governed patterns. Each one sits in a named sector. A
  sector is an area such as health or banking. Pick the sector nearest your
  work. You do not need to run them in order.
- **Advanced / manual.** [Scenario 012](<./Scenario 012 — Fashion Research, Design, Human Handoffs, and Costing.md>)
  needs a configured Web Search provider. It also needs design files a person
  made. So you run it by hand. It is not captured automatically.
- **Capstones.** Scenarios 048–050 combine many parts in one exercise. They
  use four or five Functions. They use governance and **Schedules**. A
  Schedule puts work on a clock. They use **Memory**. Memory is stored
  context Arturo can use later. They use Artefacts and Delegation.
- **Fleet proofs — audience decision pending.** Scenarios 052–054 are about
  governing many agents at once. They are not about a solo practice. No one
  has decided their audience yet. They may be a second audience. Or they may
  be an appendix. Until that is settled, treat their titles with care. A
  title is a scenario premise, not a product claim. “Premise” means the idea
  the exercise starts from.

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

Scenario 012 has no auto-captured transcript. It needs a configured Web
Search provider. It needs design files a person made. So you run it by hand.

## Scenario map

| # | Scenario | Tier | Main Arturo capability |
|---|---|---|---|
| 001 | [Solar customer education](<./Scenario 001 — Content Creation for a Solar Company.md>) | Capability tour | One-off work and read-only Worker chat |
| 002 | [Retail feature assessment](<./Scenario 002 — Retail Feature Assessment.md>) | Capability tour | Capability routing and Human Tasks |
| 003 | [Legal contract review](<./Scenario 003 — Legal Contract Review for a Software Vendor.md>) | Capability tour | Running Function plus deterministic approval |
| 004 | [Insurance claim triage](<./Scenario 004 — Insurance Claim Assessment.md>) | Capability tour | Governed analysis and rejection |
| 005 | [Discovery research](<./Scenario 005 — Discovery research framing.md>) | Capability tour | Evidence limits and expert decision tasks |
| 006 | [Investment assessment](<./Scenario 006 — Financial Investment Analysis.md>) | Capability tour | Local-first routing and approval |
| 007 | [Climate evidence synthesis](<./Scenario 007 — Scientific Research Literature Review.md>) | Capability tour | Scoped Memory and Event-driven work |
| 008 | [Security incident response](<./Scenario 008 — Cybersecurity Incident Response.md>) | Capability tour | Deny and require-approval policies |
| 009 | [Therapeutic target assessment](<./Scenario 009 — Therapeutic target assessment.md>) | Capability tour | Cross-function Delegation |
| 010 | [Security incident investigation](<./Scenario 010 — Cybersecurity Incident Investigation.md>) | Capability tour | Timeline, Health, and escalation |
| 011 | [Synthesis strategy research](<./Scenario 011 — Synthesis Strategy Review Loop.md>) | Capability tour | Revision loop with accountable Human Tasks |
| 012 | [Fashion research, design, and costing](<./Scenario 012 — Fashion Research, Design, Human Handoffs, and Costing.md>) | Advanced / manual | Ordered AI/Human Workflow, versioned Artefacts, exact review, and gated costing |
| 013 | [A week in a sole legal practice](<./Scenario 013 — A Week in a Sole Legal Practice.md>) | Start here | Daily operations: Schedules, Events, approvals, Delegation, Health, and recovery |
| 014 | [SaaS support triage on a schedule](<./Scenario 014 — SaaS Support Triage on a Schedule.md>) | Capability tour | Recurring Schedule plus a bounded, approved Task |
| 015 | [HR policy drafting with house style](<./Scenario 015 — HR Policy Drafting with House Style.md>) | Capability tour | Scoped Memory shaping an approved draft |
| 016 | [Manufacturing QA reject then approve](<./Scenario 016 — Manufacturing QA Reject then Approve.md>) | Capability tour | Both sides of the deterministic gate |
| 017 | [Public-sector FOI delegation](<./Scenario 017 — Public-Sector FOI Delegation.md>) | Sector library | Cross-function Delegation plus an accountable decision |
| 018 | [Financial compliance monitoring](<./Scenario 018 — Financial Compliance Monitoring.md>) | Sector library | Governance, Schedule, and scoped Memory combined |
| 019 | [Newsroom fact-check desk](<./Scenario 019 — Newsroom Fact-Check Desk.md>) | Sector library | Evidence separation and an editor's sign-off |
| 020 | [Clinical trial protocol framing](<./Scenario 020 — Clinical Trial Protocol Framing.md>) | Sector library | Delegation, governance, and ethics sign-off |
| 021 | [Energy grid operations](<./Scenario 021 — Energy Grid Operations.md>) | Sector library | Three Functions, deny policy, Schedule, Delegation |
| 022 | [University research administration](<./Scenario 022 — University Research Administration.md>) | Sector library | Governance, Schedule, Memory, and go/no-go |
| 023 | [Document review with an Artefact](<./Scenario 023 — Document Review with an Artefact.md>) | Capability tour | Exact-version Artefact hashing and signed review |
| 024 | [Airline disruption management](<./Scenario 024 — Airline Disruption Management.md>) | Sector library | Delegation, Schedule, and a duty-manager decision |
| 025 | [Charity safeguarding intake](<./Scenario 025 — Charity Safeguarding Intake.md>) | Sector library | Governance, Memory, rejection, and human referral |
| 026 | [Hospital patient flow](<./Scenario 026 — Hospital Patient Flow.md>) | Sector library | Three Functions, governance, Schedule, Delegation |
| 027 | [Bank lending review](<./Scenario 027 — Bank Lending Review.md>) | Sector library | Artefact-grounded analysis and a credit decision |
| 028 | [Editorial pipeline event chain](<./Scenario 028 — Editorial Pipeline Event Chain.md>) | Capability tour | Deterministic event rule chaining Tasks |
| 029 | [Standards document versioning](<./Scenario 029 — Standards Document Versioning.md>) | Capability tour | Reject a version, approve the corrected version |
| 030 | [Conservation operations](<./Scenario 030 — Conservation Operations.md>) | Sector library | Three Functions, deny, Delegation, Schedule, Memory |
| 031 | [Agricultural advisory](<./Scenario 031 — Agricultural Advisory.md>) | Sector library | Governance, Schedule, Memory, adviser sign-off |
| 032 | [Water utility operations](<./Scenario 032 — Water Utility Operations.md>) | Sector library | Three Functions, deny, Delegation, operator decision |
| 033 | [Aviation maintenance planning](<./Scenario 033 — Aviation Maintenance Planning.md>) | Sector library | Delegation, governance, engineer sign-off |
| 034 | [Online platform trust & safety](<./Scenario 034 — Online Platform Trust and Safety.md>) | Sector library | Governance, Memory, rejection, human decision |
| 035 | [Telecom NOC event chain](<./Scenario 035 — Telecom NOC Event Chain.md>) | Capability tour | Event rule chaining a completed analysis |
| 036 | [Retail supply chain planning](<./Scenario 036 — Retail Supply Chain Planning.md>) | Sector library | Schedule, Delegation, and an ordering decision |
| 037 | [Government benefits assessment](<./Scenario 037 — Government Benefits Assessment.md>) | Sector library | Governance, Memory, rejection, fair-process decision |
| 038 | [Pharmaceutical manufacturing deviation](<./Scenario 038 — Pharmaceutical Manufacturing Deviation.md>) | Sector library | Governance, Memory, Delegation, quality sign-off |
| 039 | [Port logistics health](<./Scenario 039 — Port Logistics Health.md>) | Capability tour | Operational Health from outcomes vs Unknown |
| 040 | [Cost estimation from an Artefact](<./Scenario 040 — Cost Estimation from an Artefact.md>) | Capability tour | Artefact-grounded estimate; missing inputs listed |
| 041 | [Museum acquisition ethics](<./Scenario 041 — Museum Acquisition Ethics.md>) | Sector library | Artefact provenance, governance, curator decision |
| 042 | [Real-estate development feasibility](<./Scenario 042 — Real Estate Development Feasibility.md>) | Sector library | Three Functions, Schedule, Delegation, go/no-go |
| 043 | [Mining operations safety](<./Scenario 043 — Mining Operations Safety.md>) | Sector library | Deny, Delegation, Memory, ground-control decision |
| 044 | [Food safety recall assessment](<./Scenario 044 — Food Safety Recall Assessment.md>) | Sector library | Governance, Memory, Delegation, recall decision |
| 045 | [Academic integrity review](<./Scenario 045 — Academic Integrity Review.md>) | Sector library | Governance, Memory, rejection, fair-process decision |
| 046 | [Waste management route planning](<./Scenario 046 — Waste Management Route Planning.md>) | Sector library | Schedule, Delegation, ordering decision |
| 047 | [Disaster recovery coordination](<./Scenario 047 — Disaster Recovery Coordination.md>) | Sector library | Three Functions, Schedule, Delegation, priorities |
| 048 | [Smart port operations](<./Scenario 048 — Smart Port Operations.md>) | Capstone | Capstone: four Functions, deny, Schedule, Memory, Delegation |
| 049 | [Integrated health system](<./Scenario 049 — Integrated Health System.md>) | Capstone | Capstone: four Functions, Artefact, Delegation, clinical sign-off |
| 050 | [National emergency management](<./Scenario 050 — National Emergency Management.md>) | Capstone | Finale: five Functions, deny, Artefact, Delegation, controller decision |
| 051 | [Architecture practice artefact round trip](<./Scenario 051 — Architecture Practice Artefact Round Trip.md>) | Capability tour | Three Humans, exact-version review, a document out and back, versioned approval |
| 052 | [Governing 100 agents at a supposed 99% accuracy](<./Scenario 052 — Governing 100 Agents at 99 Percent Accuracy.md>) | Fleet proof (audience pending) | Fleet oversight: `guardian` gate, HMAC circuit breaker, and 5% cryptographic human audit sampling (`npm run scenario:100-agents`) |
| 053 | [Southern Cross Claims (3 humans, 120 AI workers)](<./Scenario 053 — Southern Cross Claims 3 Humans and 120 AI Workers.md>) | Fleet proof (audience pending) | High-scale fleet governance: 3 role-scoped humans, 120 single-archetype AI workers, `email-read` isolation, per-Function circuit breakers, and live sandbox (`npm run scenario:claims-fleet`) |
| 054 | [Aotearoa Managed Infrastructure governed Patch Tuesday](<./Scenario 054 — Aotearoa Managed Infrastructure Governed Patch Tuesday.md>) | Fleet proof (audience pending) | Persisted HMAC deterministic Procedures, CISA KEV + Microsoft MSRC feed intake, CMDB customization gating, and Ring 0 canary circuit breakers (`npm run scenario:patch-tuesday`) |
| 055 | [Routine reply drafts for a solo practice](<./Scenario 055 — Routine reply drafts for a solo practice.md>) | Start here | Donkey-work routine replies: reject/revise, routine "will" wording, named sign-off, testamentary boundary refusal (capture pending Phase 5) |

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

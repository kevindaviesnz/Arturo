# Arturo scenario guide

These scenarios are copyable exercises for Arturo's current native terminal. Each one demonstrates a different operating pattern while keeping model output, verified evidence, human authority, and external action clearly separated.

New to Arturo? Start with the [project README](../../../README.md),
[Arturo in plain English](../../../docs/START_HERE.md), and the
[first 15 minutes](../first-15-minutes.md) guide before running a scenario.
The [command reference](../command-reference.md) is the authority for exact
command syntax.

## Reading paths

The scenario map below is numbered for stable references, not reading order.
Each scenario also carries a tier; choose by the job you are doing:

- **Start here — the solo-professional week.** Begin with
  [Scenario 013 — A week in a sole legal practice](<./Scenario 013 — A Week in a Sole Legal Practice.md>),
  the closest match to a solo professional delegating the donkey work:
  morning intake, approvals during the day, and a Friday round-up. Follow it
  with [Scenario 055 — Routine reply drafts for a solo practice](<./Scenario 055 — Routine reply drafts for a solo practice.md>),
  which completes the donkey-work three as a named exercise, then
  [Scenario 001](<./Scenario 001 — Content Creation for a Solar Company.md>)
  and [Scenario 014](<./Scenario 014 — SaaS Support Triage on a Schedule.md>).
  Current-evidence capture for Scenario 055 is pending Phase 5.
- **Capability tour.** Scenarios 001–011 and 014–016, 023, 028, 029, 035,
  039, 040 and 051 each isolate one operating pattern — routing, approval,
  rejection, Delegation, Artefacts, event chains — in a small setting.
- **Sector library.** Scenarios 017–022, 024–027, 030–034, 036–038 and
  041–047 apply the same governed patterns inside a named sector. Pick the
  sector nearest your work; there is no need to run them in order.
- **Advanced / manual.** [Scenario 012](<./Scenario 012 — Fashion Research, Design, Human Handoffs, and Costing.md>)
  needs a configured Web Search provider and human-created design files, so
  it is run manually rather than captured automatically.
- **Capstones.** Scenarios 048–050 combine four or five Functions,
  governance, Schedules, Memory, Artefacts and Delegation in one exercise.
- **Fleet proofs — audience decision pending.** Scenarios 052–054 address
  governing many agents at once, not a solo practice. Whether they are a
  second audience or an appendix is still to be decided; treat their titles
  as scenario premises, not product claims, until that labelling is settled.

## Before running a scenario

Start Arturo from `cli/`, with the recommended model selected explicitly
until the runtime default is aligned:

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

Check Arturo reports `Local only (qwen2.5:14b)` — on the startup governance
line once a business exists, or under `/governance`.

Inside Arturo, use `/help <command>` whenever you want the full syntax and recovery guidance. Names and sentences containing spaces must be quoted.

Each scenario begins with an optional `/reset`. It permanently removes the current local Arturo state and cannot be undone, so skip it when you want to preserve existing Enterprises, Workers, Functions, Events, Memory, policies, approvals, Human Tasks, chats, and Delegations — or run the scenario in a throwaway `ARTURO_DATA_DIRECTORY` instead. When you do reset, the owner signs in, Arturo offers a copy of signed records first (type `no copy` to skip it), and you confirm by typing each business name exactly as prompted — or `wipe everything` when there is no business. A bare `yes` deletes nothing, and every following command would then run against the old state.

The examples assume the local Ollama provider is available with the
recommended model, `qwen2.5:14b` (16 GB-class machine; `llama3.2:latest` is
the smaller-machine option). Until the runtime default is aligned, start
Arturo with `ARTURO_LLM_MODEL=qwen2.5:14b` or pick qwen with `/model`,
otherwise the banner may show llama even though qwen is installed.
Model-generated wording will vary. Copy IDs from Arturo's output wherever a
command contains a placeholder such as `<task-id>`.

### Signing secrets (for approvals and human-task links)

You do not need to set signing secrets manually for local terminal scenario
runs:

- The **local approval signing key auto-provisions** in Arturo's data
  directory on first run in offline local mode, so `/approve` and `/reject`
  produce signed decisions without a manually set `cli/.env` secret. That
  local key lives beside the data it protects: convenient, tamper-evident,
  and not a production secret-storage model. Networked/server-style runs
  fail closed unless `APPROVAL_SIGNING_SECRET` or
  `APPROVAL_SIGNING_SECRET_FILE` supplies a valid external key.
- `HUMAN_TASK_TOKEN_SECRET` **never auto-provisions**, but terminal Human
  Tasks do not need it: they complete through terminal commands
  (`/complete-human-task`, `/block-task`, `/revise-task`). The secret only
  enables signed browser review links, so set a unique non-placeholder value
  of at least 32 characters only when serving those links.

Archived transcripts under `evidence/archive/` were captured with test values
set, so some show a real `Open` URL and signed approvals. That was a harness
choice for reproducibility, not a first-user requirement.

### The setup-and-staff pattern

Arturo will not create or run work for an Enterprise that is not set up and
staffed. Most scenarios therefore share the same opening shape:

```text
/enterprise create "<Co>" --mission "..."
/function create "<Function>" --objective "..."
/add-human-worker "<Approver>" --archetype guardian
/function start "<Function>"
/staff        # answer yes to each proposed Worker
```

Only then does `/task create` route to a staffed Worker. `/staff` also records
that sensitive work needs a human sign-off, so analysis/review Tasks land in
**Awaiting approval** until `/approve`, which is attributed to the registered
approver.

### Transcripts are historical captures, not instructions

Captured transcripts live under the repository's
[`evidence/`](../../../evidence/README.md) directory: historical wrapped
captures in `evidence/archive/`, public blueprint evidence in
`evidence/blueprints/`, and no raw captures beside these guides. The archived
captures are historical, pre-v1 — most are stamped `worker-cli@0.5.0` — and
none is the canonical instruction form. The scenario guide you are reading,
plus the harness plan for a scenario, is canonical; a transcript only shows
what one past run looked like.

Treat any transcript as dated evidence, and check its provenance before
drawing conclusions from it:

- **Date and version:** when was it captured, and against which Arturo
  version? A v0.5.0 capture does not describe current behaviour.
- **Model:** which local model produced the wording? Model output varies
  and is not verified fact.
- **Plan and guide:** which harness plan and scenario guide generated it?
  If they disagree with the transcript, the guide prevails.
- **Limits:** truncated output, expired human-task links, personal paths
  and control characters may be present in older captures. Do not copy
  commands or links out of a transcript; copy them from the guide.

Scenario 012 has no auto-captured transcript: it depends on a configured
Web Search provider and human-created design files, so it is run manually.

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

`src/ui/uiScenarioDocsConformance.test.ts` runs with the normal test suite and
keeps these documents honest as the terminal changes. It verifies that every
scenario:

- uses only commands in the primary terminal help catalog;
- uses only flags that each command's own `/help` usage documents, so a renamed
  or removed flag fails the build instead of silently misleading a reader;
- does not reintroduce removed low-level syntax;
- contains commands, a verification step, and a safe completion condition.

The same flag and command checks run across the whole of `cli/docs/`, together
with a relative-link check.

These are static checks. They prove a scenario is still *expressible* in the
current terminal; they do not execute it. Running a scenario end to end needs a
local model provider and human judgement about the result, so that stays a
manual exercise.

## Two ways Arturo creates work

- `/ask "<objective>"` plans bounded, one-off workflow work. Use it for a deliverable with a clear end. It stops at a plan; `/start <workflow-run-id>` creates the Tasks and begins execution.
- A running Function evaluates `/event publish ...` signals and may create Tasks. Use it for an enduring organisational responsibility.
- `/task create "<task>" [--job "<job>"]` directly creates one bounded Task. Arturo infers its Function only when one is clearly suitable, then uses that Function's staffed Worker capabilities.
- `/workflow create ... --step ...` saves an explicit multi-Worker sequence, and `/run <workflow>` starts it.

These are different operating modes. None of them implies access to websites, inboxes, repositories, databases, laboratory systems, business applications, or current records unless a connector has explicitly been configured.

## Evidence and safety rules

- `Unverified model synthesis` is a proposal, not established fact.
- Human-entered Memory is an assertion, not independent verification.
- Approval authorises execution; it does not certify the resulting answer.
- Worker chat is read-only. It cannot send email, change records, approve work, or execute tools.
- Registering a Human Worker does not prove identity, employment, qualifications, or legal authority.
- Do not place secrets, personal information, privileged material, health data, claim files, credentials, or live incident data into these synthetic exercises.
- High-impact decisions remain with properly authorised people using verified evidence.

## How to verify a scenario

Use the supported inspection surface:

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

For an enduring Function, also use:

```text
/function inspect "<job>"
/health "<job>"
/memory
```

Exact prose is model-generated, so verify lifecycle state, routing, evidence labels, approvals, and audit records rather than matching a sample paragraph word for word.

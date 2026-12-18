# Arturo book contents

This is the single contents page for the Arturo book. Chapters 1–2 are not
present in this repository (the book outline records them as documentation-site
pages); the stored sequence begins at Chapter 3. Chapter numbers 16, 21, 24
and 25 were retired in the Phase 3 documentation reconciliation when their
unique material was merged into Chapters 17, 10, 23 and 17 respectively.
Remaining chapters keep their original numbers, so gaps are expected.

Start with the [project README](../../README.md),
[Arturo in plain English](../START_HERE.md) and the
[first 15 minutes](../../cli/docs/first-15-minutes.md) guide if Arturo is new
to you. The [command reference](../../cli/docs/command-reference.md) and
`/help` in the running terminal are the authority for exact syntax.

## Operating journey

| Part | Chapters |
|---|---|
| Foundations | [3 — Your first Enterprise](03-your-first-enterprise.md) · [4 — Your first Business Function](04-your-first-business-function.md) |
| Execution | [5 — Bringing a Business Function to life](05-bringing-a-business-function-to-life.md) · [6 — Tasks](06-tasks.md) · [7 — Workers](07-workers.md) · [8 — Operational Memory](08-operational-memory.md) · [9 — Events](09-events.md) · [10 — Health](10-health.md) |
| Safe autonomy | [11 — Governance](11-governance.md) · [12 — Approvals](12-approvals.md) · [13 — Human Workers](13-human-workers.md) · [14 — Risk](14-risk.md) · [15 — Auditability](15-auditability.md) |
| Collaboration | [17 — Events as Organisational Communication](17-events-as-organisational-communication.md) · [18 — Delegation](18-delegation.md) · [19 — Shared Workers](19-shared-workers.md) · [20 — Collaboration Through Operational Memory](20-collaboration-through-operational-memory.md) · [22 — Conflict Resolution](22-conflict-resolution.md) · [23 — Multi-Enterprise Collaboration](23-multi-enterprise-collaboration.md) |
| Design and capstone | [26 — Designing an AI-Native Startup](26-designing-an-ai-native-startup.md) · [27 — Scaling an Enterprise](27-scaling-an-enterprise.md) · [28 — Designing AI-Native Products](28-designing-ai-native-products.md) · [29 — Designing Your Own Enterprise](29-designing-your-own-enterprise.md) |
| Artefacts | [40 — Artefacts](40-artefacts.md) |

Chapter 40 keeps its number and sits here, before the advanced chapters, so
the operating journey ends on a shipped capability. Its exercises are
supported; managed file storage, preview, delivery, access control and legal
lifecycle remain future work.

## Advanced target architecture

Chapters 30–38 are a fenced design treatise, not week-one reading and not a
description of the current product. Enter through the
[advanced door](./advanced/README.md): [30 — Enterprise Evolution](advanced/30-enterprise-evolution.md) · [31 — Versioning and Migration](advanced/31-versioning-and-migration.md) · [32 — Enterprise Simulation](advanced/32-enterprise-simulation.md) ·
[33 — Digital Twins](advanced/33-digital-twins.md) · [34 — Enterprise Optimisation](advanced/34-enterprise-optimisation.md) · [35 — Autonomous Strategy](advanced/35-autonomous-strategy.md) · [36 — Federated Enterprise Networks](advanced/36-federated-enterprise-networks.md) · [37 — Economic Modelling](advanced/37-economic-modelling.md) · [38 — Self-Improving Enterprises](advanced/38-self-improving-enterprises.md).

## Archive

- [39 — The Future of AI-Native Organisations](archive/39-the-future-of-ai-native-organisations.md) — roadmap, archived outside the operating journey.

## Current reality checkpoint (December 2026)

Use current commands to inspect what Arturo actually demonstrates:

```text
/overview
/enterprise list
/function list
/workers
/tasks
/governance
/governance policy list
/approvals
/human-tasks
/delegation list
/memory
/events
/timeline
/artefacts
/model-routing
```

These commands support a live demonstration of:

- persisted Enterprise identity and mission;
- Function definitions and Objectives;
- optional running Function operating states;
- global AI and Human Worker records;
- archetype-derived capabilities and guardrails;
- Task creation, routing, execution, lifecycle, and results;
- evidence-status labels;
- capability-based Governance policies;
- signed pre-execution approvals;
- post-output Human Task decisions;
- same-Enterprise Task-backed delegation;
- scoped Operational Memory with quarantine and eligibility labels;
- read-only Worker chat;
- operational Function Health; and
- Arturo-recorded Events and timeline entries.

That list is substantial. It should be presented without adding unsupported claims.

## Claims discipline

Use a three-column claim ledger:

| Category | Permitted wording | Example |
|---|---|---|
| Demonstrated now | “Arturo currently supports…” | capability-routed Tasks and pre-execution approval |
| Roadmap | “A proposed next capability is…” | Enterprise-scoped Workers and hard budgets |
| Research hypothesis | “We are exploring whether…” | validated autonomous improvement under bounded authority |

Avoid wording such as:

- “Arturo runs autonomous companies”;
- “fully compliant”;
- “regulator-ready audit”;
- “self-improving”;
- “Digital Twin”;
- “automatic cheapest-model routing”;
- “cross-company federation”;
- “physical Workers”; or
- “AI employees that can email and act”

unless the specific capability has been implemented, tested, secured, and demonstrated with evidence.
- versioned Artefact registry with exact-version Human review (Chapter 40); and
- opt-in local-first model routing with a session call cap.


## Old-to-new path mapping (Phase 3)

| Old path | New path |
|---|---|
| `docs/Chapter 11 Governance Keeping Humans in Control.md` | `docs/book/11-governance.md` |
| `docs/Chapter 12 Approvals Human Decisions in AI Native Enterprises.md` | `docs/book/12-approvals.md` |
| `docs/Chapter 13 Human Workers First Class Participants.md` | `docs/book/13-human-workers.md` |
| `docs/Chapter 14 Risk Managing Uncertainty.md` | `docs/book/14-risk.md` |
| `docs/Chapter 15 Auditability Building Trust.md` | `docs/book/15-auditability.md` |
| `docs/Chapter_10_Health_Models_Knowing_Whether_an_Organisation_Is_Succeeding.md` | `docs/book/10-health.md` |
| `docs/Chapter_16_Business_Function_Collaboration.md` | `docs/book/17-events-as-organisational-communication.md (merged)` |
| `docs/Chapter_17_Events_as_Organisational_Communication.md` | `docs/book/17-events-as-organisational-communication.md` |
| `docs/Chapter_18_Delegation.md` | `docs/book/18-delegation.md` |
| `docs/Chapter_19_Shared_Workers.md` | `docs/book/19-shared-workers.md` |
| `docs/Chapter_20_Collaboration_Through_Operational_Memory.md` | `docs/book/20-collaboration-through-operational-memory.md` |
| `docs/Chapter_21_Collaboration_Through_Health.md` | `docs/book/10-health.md (merged)` |
| `docs/Chapter_22_Conflict_Resolution.md` | `docs/book/22-conflict-resolution.md` |
| `docs/Chapter_23_Multi_Enterprise_Collaboration.md` | `docs/book/23-multi-enterprise-collaboration.md` |
| `docs/Chapter_24_Designing_Organisational_Ecosystems.md` | `docs/book/23-multi-enterprise-collaboration.md (merged)` |
| `docs/Chapter_25_Emergent_Behaviour.md` | `docs/book/17-events-as-organisational-communication.md (merged)` |
| `docs/Chapter_26_Designing_AI_Native_Startups.md` | `docs/book/26-designing-an-ai-native-startup.md` |
| `docs/Chapter_27_Scaling_Enterprises.md` | `docs/book/27-scaling-an-enterprise.md` |
| `docs/Chapter_28_Designing_AI_Native_Products.md` | `docs/book/28-designing-ai-native-products.md` |
| `docs/Chapter_29_Designing_Your_Own_Enterprise.md` | `docs/book/29-designing-your-own-enterprise.md` |
| `docs/Chapter_30_Enterprise_Evolution.md` | `docs/book/advanced/30-enterprise-evolution.md` |
| `docs/Chapter_31_Versioning_and_Migration.md` | `docs/book/advanced/31-versioning-and-migration.md` |
| `docs/Chapter_32_Enterprise_Simulation.md` | `docs/book/advanced/32-enterprise-simulation.md` |
| `docs/Chapter_33_Digital_Twins.md` | `docs/book/advanced/33-digital-twins.md` |
| `docs/Chapter_34_Enterprise_Optimisation.md` | `docs/book/advanced/34-enterprise-optimisation.md` |
| `docs/Chapter_35_Autonomous_Strategy.md` | `docs/book/advanced/35-autonomous-strategy.md` |
| `docs/Chapter_36_Federated_Enterprise_Networks.md` | `docs/book/advanced/36-federated-enterprise-networks.md` |
| `docs/Chapter_37_Economic_Modelling.md` | `docs/book/advanced/37-economic-modelling.md` |
| `docs/Chapter_38_Self_Improving_Enterprises.md` | `docs/book/advanced/38-self-improving-enterprises.md` |
| `docs/Chapter_39_The_Future_of_AI_Native_Organisations.md` | `docs/book/archive/39-the-future-of-ai-native-organisations.md` |
| `docs/Chapter_3_Your_First_Enterprise.md` | `docs/book/03-your-first-enterprise.md` |
| `docs/Chapter_40_Artefacts.md` | `docs/book/40-artefacts.md` |
| `docs/Chapter_4_Your_First_Business_Function.md` | `docs/book/04-your-first-business-function.md` |
| `docs/Chapter_5_Bringing_a_Business_Function_to_Life.md` | `docs/book/05-bringing-a-business-function-to-life.md` |
| `docs/Chapter_6_Tasks.md` | `docs/book/06-tasks.md` |
| `docs/Chapter_7_Workers.md` | `docs/book/07-workers.md` |
| `docs/Chapter_8_Operational_Memory_How_Organisations_Learn.md` | `docs/book/08-operational-memory.md` |
| `docs/Chapter_9_Events_The_History_of_an_AI_Native_Enterprise.md` | `docs/book/09-events.md` |

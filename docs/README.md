# Arturo documentation and command guide

If Arturo is new to you, begin with the [project README](../README.md) and
[Arturo in plain English](./START_HERE.md). Keep the
[plain-language glossary](./GLOSSARY.md) open while reading.

For worked end-to-end demonstrations, begin with the [First 15 Minutes guide](../cli/docs/first-15-minutes.md), the [CLI scenario guide](../cli/docs/scenarios/README.md), and [Arturo Builds Arturo](./ARTURO_BUILDS_ARTURO.md), a clearly disclosed counterfactual reconstruction based on real development experiences.

This folder has beginner lessons, advanced design chapters, and technical
architecture documents. They are not all command manuals.

**About the chapter numbering:** Chapters 1–2 are not present in this
repository; the book as stored here begins at Chapter 3. Whether Chapters
1–2 will be added, or the sequence renumbered, is still to be decided, so
the numbers below are the numbers the files actually carry. Chapters 3–28
are the hands-on operating journey. Chapter 29 is a capstone design
exercise, Chapters 30–38 are advanced target architecture, Chapter 39 is a
roadmap, and Chapter 40 covers Artefacts — a shipped capability whose final
placement in the sequence is still pending. Do not read the advanced
chapters as a description of the current product.

- Use `../cli/docs/getting_started.md`, `../cli/docs/mvp-happy-path.md`, and `/help` for current executable CLI behavior.
- Command transcripts in Chapters 3–10 are maintained teaching examples, but output fields explicitly described as illustrative may change.
- Chapters describing simulation, digital twins, autonomous strategy, federation, economic modelling, and self-improvement are target architecture unless a current CLI command and test are linked from the chapter.
- `ANEA/` defines architectural concepts and conformance goals. It must not be read as a claim that every capability is implemented by the current MVP.

When implementation and architecture differ, the current CLI reference and tests describe software behavior; the architecture documents describe intended design.

## Current words and older chapter words

The terminal now uses simpler words:

| Current terminal word | Older architecture word | Meaning |
|---|---|---|
| Function | Business Function, Job | An ongoing responsibility the Enterprise must keep doing. |
| Task | Job | One bounded piece of work with a stopping point. |
| Function operating state | Runtime | The internal process behind a started Function. |

Older chapter filenames and internal TypeScript names are retained so links,
stored data, and architectural references do not break. New command examples
use `/function`, `/functions`, `/task`, and `/tasks`. Chapters written before
the rename use `/job` and `/jobs`, which Arturo still accepts as compatibility
aliases.

`/runtime` has been **removed**. It was an alias for the internal term, and a
Runtime is not something an operator names: use `/function start` to begin a
Function's operating state and `/function inspect` to see it.

The complete list of current commands is
[`../cli/docs/command-reference.md`](../cli/docs/command-reference.md); `/help`
in the running terminal is the authority when the two disagree.

## How to use this guide

Read the chapters in order for the full teaching journey, or use the part map below to enter at the topic you need.

| Part | Chapters | Question answered | Implementation character |
|---|---:|---|---|
| Foundations | 3–4 | What is the Enterprise and what capabilities does it need? | Hands-on current CLI |
| Execution | 5–10 | How does work run, learn, communicate, and report health? | Hands-on current CLI |
| Safe autonomy | 11–15 | How are AI actions constrained, approved, and audited? | Hands-on current CLI, with stated boundaries |
| Collaboration | 16–25 | How do Functions coordinate without losing ownership? | Mixed: current exercises and architectural patterns |
| Design | 26–28 | How should an AI-native Enterprise be designed? | Current construction exercises |
| Capstone | 29 | Can you design your own Enterprise from the supported building blocks? | Design exercise using current primitives |
| Advanced target architecture | 30–38 | How might an Enterprise evolve, simulate, optimise, federate, and improve? | Mostly target architecture; current approximations only where stated |
| Roadmap and Artefacts | 39–40 | Where is Arturo going, and how should durable work products be represented? | Chapter 39 roadmap; Chapter 40 shipped Artefact capability, placement pending |

Every chapter should identify whether a command is supported now, an approximation using current primitives, or proposed future syntax. Do not paste the illustrative `arturo ›` prompt. Replace values such as `<task-id>` with real identifiers from your own output.

## Chapters 3–15: current operating journey

Chapters 3–15 form the current hands-on Arturo journey. Each operational chapter contains copyable commands, an expected outcome, implementation boundaries, and a completion check. Enter commands without the illustrative `arturo ›` or `os>` prompt.

| Chapter | Practical outcome | Primary commands |
|---|---|---|
| [3 — Enterprise](./Chapter_3_Your_First_Enterprise.md) | Set up the business and inspect what it recorded | `/enterprise` |
| [4 — Business Function](./Chapter_4_Your_First_Business_Function.md) | Declare an ongoing responsibility and inspect it | `/function` |
| [5 — Bringing a Function to life](./Chapter_5_Bringing_a_Business_Function_to_Life.md) | Start a Function running and publish an Event it can react to | `/function`, `/event`, `/timeline` |
| [6 — Tasks](./Chapter_6_Tasks.md) | Ask for one bounded piece of work and learn why it needs a staffed Worker | `/tasks`, `/task` |
| [7 — Workers](./Chapter_7_Workers.md) | Add a Worker, assign it to the Function, and route the Task | `/archetypes`, `/add-ai-worker`, `/workers`, `/staff`, `/task` |
| [8 — Operational Memory](./Chapter_8_Operational_Memory_How_Organisations_Learn.md) | Write a note, choose what it applies to, read it back, and remove it | `/memory` |
| [9 — Events](./Chapter_9_Events_The_History_of_an_AI_Native_Enterprise.md) | Announce that something happened, watch a Function react, then have Arturo announce for you | `/event`, `/events`, `/timeline`, `/schedule` |
| [10 — Health](./Chapter_10_Health_Models_Knowing_Whether_an_Organisation_Is_Succeeding.md) | Read Arturo's operating picture of one Function, and what it does not measure | `/function`, `/health`, `/tasks`, `/events`, `/timeline` |
| [11 — Governance](<./Chapter 11 Governance Keeping Humans in Control.md>) | Add and verify an enforceable policy | `/governance`, `/governance policy add/list/inspect/remove`, `/task create` |
| [12 — Approvals](<./Chapter 12 Approvals Human Decisions in AI Native Enterprises.md>) | Approve or reject governed execution | `/approvals`, `/approve`, `/reject`, `/approval-status`, `/timeline` |
| [13 — Human Workers](<./Chapter 13 Human Workers First Class Participants.md>) | Add a person and record a decision an AI Worker may not make | `/add-human-worker`, `/workers`, `/create-human-task`, `/human-tasks`, `/complete-human-task` |
| [14 — Risk](<./Chapter 14 Risk Managing Uncertainty.md>) | Exercise the current risk-aware Governance boundary | `/governance policy add`, `/task create`, `/approvals`, `/approve`, `/timeline` |
| [15 — Auditability](<./Chapter 15 Auditability Building Trust.md>) | Reconstruct one governed Task end to end, and find where the trail stops proving anything | `/task`, `/approval-status`, `/governance`, `/timeline`, `/human-tasks` |

Use `/help` for the curated command map and `/help <command>` for exact syntax, examples, prerequisites, and safety boundaries. `/help all` is the separate low-level developer surface. Angle-bracket values such as `<task-id>` are placeholders that must be replaced; quote names and descriptions containing spaces.

## Chapters 16–25: collaboration

These chapters move from single-Function operation to organizational coordination.

| Chapter | Practical focus | Current evidence surface |
|---|---|---|
| [16 — Business Function Collaboration](./Chapter_16_Business_Function_Collaboration.md) | Preserve ownership while Functions cooperate | Design chapter; commands begin in Chapter 17 |
| [17 — Events as Communication](./Chapter_17_Events_as_Organisational_Communication.md) | Build a second Function and have the first one's finished work set it going | `/function`, `/staff`, `/event`, `/timeline` |
| [18 — Delegation](./Chapter_18_Delegation.md) | Delegate bounded work and inspect the receiving Job | `/delegation request/list/inspect`, `/job`, `/timeline` |
| [19 — Shared Workers](./Chapter_19_Shared_Workers.md) | Put one Worker behind two Functions, and see what is not shared | `/workers`, `/workers --capability`, `/staff`, `/function list` |
| [20 — Collaboration Through Memory](./Chapter_20_Collaboration_Through_Operational_Memory.md) | Give two Functions a shared standard while keeping private notes private | `/memory` |
| [21 — Collaboration Through Health](./Chapter_21_Collaboration_Through_Health.md) | Compare ongoing Job health without treating it as business truth | `/job inspect`, `/health`, `/jobs`, `/timeline` |
| [22 — Conflict Resolution](./Chapter_22_Conflict_Resolution.md) | Record a human adjudication and its rationale | `/create-human-task`, `/human-tasks`, `/complete-human-task`, `/human-task`, `/timeline` |
| [23 — Multi-Enterprise Collaboration](./Chapter_23_Multi_Enterprise_Collaboration.md) | Create a second Enterprise and verify the current boundary | `/enterprise create/list/inspect`, `/job create`, `/delegation request` |
| [24 — Organisational Ecosystems](./Chapter_24_Designing_Organisational_Ecosystems.md) | Design explicit ownership and loose coupling | Current inspection commands; ecosystem operations are conceptual |
| [25 — Emergent Behaviour](./Chapter_25_Emergent_Behaviour.md) | Observe interactions without claiming autonomous adaptation | `/event publish`, `/events`, `/timeline`, `/tasks` |

Cross-Enterprise delegation is not supported by the current CLI. A rejected attempt is evidence of that boundary, not a federation workflow.

## Chapters 26–29: design

Chapters 26–28 cover startup, scaling, and product design. Chapter 29 brings the supported building blocks together into a reusable Enterprise-design exercise.

- [Chapter 26 — Designing an AI-Native Startup](./Chapter_26_Designing_AI_Native_Startups.md)
- [Chapter 27 — Scaling an Enterprise](./Chapter_27_Scaling_Enterprises.md)
- [Chapter 28 — Designing AI-Native Products](./Chapter_28_Designing_AI_Native_Products.md)
- [Chapter 29 — Designing Your Own Enterprise](./Chapter_29_Designing_Your_Own_Enterprise.md) (capstone)

The six domain chapters that used to sit here — healthcare, financial services, manufacturing, government, education, and scientific research — have been removed. Each applied the same skeleton to a different synthetic industry, which made them tutorials rather than chapters, and none taught a command the operating journey had not already covered.

The domain chapters are demonstrations, not professional, regulatory, clinical, financial, scientific, or public-sector advice. They deliberately use fictional or synthetic inputs and retain human authority. A completed Job is not proof that its claims are correct.

## Chapters 30–38: evolution and advanced architecture

These chapters distinguish a supported present-day approximation from the richer architecture Arturo may eventually implement:

- [Chapter 30](./Chapter_30_Enterprise_Evolution.md) treats evolution as controlled organizational change.
- [Chapter 31](./Chapter_31_Versioning_and_Migration.md) models versioning and migration through additive, parallel structures.
- [Chapter 32](./Chapter_32_Enterprise_Simulation.md) uses bounded scenario analysis; it does not provide a simulation engine.
- [Chapter 33](./Chapter_33_Digital_Twins.md) reviews supplied snapshots; it does not provide synchronized Digital Twins.
- [Chapter 34](./Chapter_34_Enterprise_Optimisation.md) compares explicit candidates; it does not autonomously optimize an Enterprise.
- [Chapter 35](./Chapter_35_Autonomous_Strategy.md) generates governed strategic options; it does not grant autonomous strategic authority.
- [Chapter 36](./Chapter_36_Federated_Enterprise_Networks.md) tests federation boundaries; it does not implement a federated protocol.
- [Chapter 37](./Chapter_37_Economic_Modelling.md) separates deterministic arithmetic from model interpretation; it is not a financial ledger.
- [Chapter 38](./Chapter_38_Self_Improving_Enterprises.md) proposes evidence-gated improvements; it does not allow self-modifying production behavior.

## Chapters 39–40: product direction and Artefacts

- [Chapter 39 — The Future of AI-Native Organisations](./Chapter_39_The_Future_of_AI_Native_Organisations.md) is a product and architecture roadmap grounded in a current-reality checkpoint.
- [Chapter 40 — Artefacts](./Chapter_40_Artefacts.md) explains and demonstrates Arturo's current versioned Artefact registry, file hashes, Human Task attachments, exact-version Human review, and approval-gated downstream Jobs. Its final placement in the chapter sequence is still to be decided.

The current CLI records local-file or HTTPS references rather than managing file copies. It does not yet provide uploads, previews, access control, visual diffs, release delivery, retention rules, or a complete document-management lifecycle. Chapter 40 separates those future capabilities from the commands that work today.

## Current implementation boundaries

- Chapter 14 has no `/risk` command. Risk evaluation exists internally; the current exercise uses enforceable Governance, Jobs, Approvals, Events, and Timeline records.
- Chapter 15 has no `/audit export` command. Audit reconstruction uses the persistent views listed above.
- Chapters 16–25 discuss collaboration and organisational patterns. Current Delegation is within one Enterprise; cross-Enterprise collaboration remains unsupported.
- Chapters 26–29 combine executable construction with design exercises. They do not claim connection to real operational systems or authoritative evidence sources.
- [Chapter 30](./Chapter_30_Enterprise_Evolution.md) uses supported commands to rehearse controlled evolution; it does not provide native change proposals, versioned Enterprise definitions, or automated rollback.
- Chapters 31–38 are target architecture. Commands shown for contracts, migration, simulation, digital twins, optimisation, autonomous strategy, federation, economic modelling, and self-improvement are illustrative and are not supported unless `/help` lists them in a future build.
- Chapter 39 is a future-facing roadmap, not the final chapter or a CLI tutorial.
- Chapter 40 is the final numbered chapter in this repository. Its `/artefacts` and `/artefact` exercises are supported; managed file storage, preview, delivery, access control, and legal lifecycle remain future work.

Never infer implementation from command-like typography alone. A command is executable only when it is listed by `/help` and backed by current command handling and tests.

## Other documentation sets

- `START_HERE.md` explains the whole product in simple language.
- `GLOSSARY.md` defines Arturo words.
- `DOCUMENTATION_STYLE.md` sets the writing and accuracy rules.
- `../cli/docs/` is the closest documentation to current command behavior and installation workflows.
- `Arturo_Constitution.md` and `The_AI_Native_Enterprise.md` are project-wide product and operating-model documents.
- `architecture/` contains project-wide architectural rationale and clearly labelled historical kernel material.
- `ANEA/` defines the architecture, terminology, conformance goals, and worked architectural examples.
- `Worker_Chat.md` describes the current read-only Worker-chat boundary.
- `WORKER_SANDBOX.md` describes the current host-capability execution guard and the target sandbox architecture.
- `Model_Routing.md` describes the opt-in local-first router, deterministic escalation trigger, and hard session call cap.
- `Chapter_31_...` through `Chapter_38_...` describe future-facing ideas. Each chapter labels commands that are not implemented.
- `book_2_outline.md` is planning material, not a command reference or an implementation claim.

If two documents disagree about executable behavior, verify `/help`, the current handler, and its tests. Then correct the stale documentation rather than relying on the more ambitious claim.

## Documentation maintenance rule

For every new user-facing command or chapter exercise:

1. Add the exact, copyable syntax to the relevant chapter.
2. Include prerequisites, expected state change, verification, and recovery guidance.
3. Verify the command through a test or an existing tested handler.
4. Mark conceptual output as illustrative.
5. State explicitly when no CLI command exists.

This prevents the reader guide from drifting into unsupported product claims.

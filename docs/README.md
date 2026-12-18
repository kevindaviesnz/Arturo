# Arturo documentation and command guide

If Arturo is new to you, begin with the [project README](../README.md) and
[Arturo in plain English](./START_HERE.md). Keep the
[plain-language glossary](./GLOSSARY.md) open while reading.

For worked end-to-end demonstrations, begin with the [First 15 Minutes guide](../cli/docs/first-15-minutes.md), the [CLI scenario guide](../cli/docs/scenarios/README.md), and [Arturo Builds Arturo](./ARTURO_BUILDS_ARTURO.md), a clearly disclosed counterfactual reconstruction based on real development experiences.

This folder has beginner lessons, advanced design chapters, and technical
architecture documents. They are not all command manuals.

**About the chapter numbering:** Chapters 1–2 are not present in this repository; the book begins at Chapter 3 in [`book/`](./book/README.md). Numbers 16, 21, 24 and 25 were retired when those chapters were merged into Chapters 17, 10, 23 and 17. Chapter 40 (Artefacts) sits in the operating journey before the advanced chapters; Chapters 30–38 are advanced target architecture and Chapter 39 is an archived roadmap. Do not read the advanced chapters as a description of the current product.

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

Chapter files now live under `book/` with kebab-case names; internal TypeScript names are unchanged. New command examples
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

- **Book:** the [book contents](./book/README.md) is the single contents page
  for the operating journey (Chapters 3–29 and 40), the
  [advanced target architecture](./book/advanced/README.md) (Chapters 30–38)
  and the archived roadmap (Chapter 39). It also holds the current-reality
  checkpoint and the old-to-new path mapping.
- **Try it:** [first 15 minutes](../cli/docs/first-15-minutes.md),
  [tutorials](../cli/docs/tutorial.md) and the
  [scenario guide](../cli/docs/scenarios/README.md).
- **Evaluate:** the [fictional evaluation personas](./evaluation/personas/README.md)
  are synthetic role-play material, not customers or traction evidence;
  captured sessions are in [`../evidence/`](../evidence/README.md), labelled
  current vs historical.

Read the chapters in order for the full teaching journey, or enter through the
book contents at the topic you need. Every chapter should identify whether a
command is supported now, an approximation using current primitives, or
proposed future syntax. Do not paste the illustrative `arturo ›` prompt.
Replace values such as `<task-id>` with real identifiers from your own output.

Use `/help` for the curated command map and `/help <command>` for exact syntax, examples, prerequisites, and safety boundaries. `/help all` is the separate low-level developer surface. Angle-bracket values such as `<task-id>` are placeholders that must be replaced; quote names and descriptions containing spaces.

## Current implementation boundaries

- Chapter 14 has no `/risk` command. Risk evaluation exists internally; the current exercise uses enforceable Governance, Jobs, Approvals, Events, and Timeline records.
- Chapter 15 has no `/audit export` command. Audit reconstruction uses the persistent views listed above.
- The collaboration chapters discuss collaboration and organisational patterns. Current Delegation is within one Enterprise; cross-Enterprise collaboration remains unsupported.
- Chapters 26–29 combine executable construction with design exercises. They do not claim connection to real operational systems or authoritative evidence sources.
- [Chapter 30](./book/advanced/30-enterprise-evolution.md) uses supported commands to rehearse controlled evolution; it does not provide native change proposals, versioned Enterprise definitions, or automated rollback.
- Chapters 31–38 are target architecture. Commands shown for contracts, migration, simulation, digital twins, optimisation, autonomous strategy, federation, economic modelling, and self-improvement are illustrative and are not supported unless `/help` lists them in a future build.
- Chapter 39 is an archived future-facing roadmap, not a CLI tutorial.
- Chapter 40 keeps its number in the operating journey. Its `/artefacts` and `/artefact` exercises are supported; managed file storage, preview, delivery, access control, and legal lifecycle remain future work.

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
- `book/advanced/` Chapters 30–38 describe future-facing ideas. Each chapter labels commands that are not implemented.
- `evaluation/personas/` holds fictional evaluation personas, not customers.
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

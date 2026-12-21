# Arturo tutorial index

Start with [**First 15 Minutes with Arturo (Solo Professional Guide)**](./first-15-minutes.md) for the current end-to-end walkthrough. Do that first: these tutorials assume Arturo is installed, a local model is available, and you have already seen one governed Task through approval and sign-off. If the product ideas are new, read [Arturo in plain English](../../docs/START_HERE.md) before either. The [project README](../../README.md) covers installation, and the [command reference](./command-reference.md) is the authority for exact syntax.

## Before you run a tutorial

- **Audience:** a terminal-comfortable user who has finished the first-15-minutes guide and wants to isolate one behaviour at a time.
- **Time:** each tutorial is a short exercise — roughly 10–20 minutes once Arturo and a local model are running. Planner tutorials vary with model speed.
- **Throwaway directory, not `/reset`:** each tutorial starts Arturo in a new, empty `ARTURO_DATA_DIRECTORY` with `ARTURO_LLM_MODEL=qwen2.5:14b` set explicitly (macOS/Linux, PowerShell and cmd forms are printed in each tutorial), so no reset is needed and real data is untouched. If you reuse a directory instead, `/reset` permanently removes its Enterprises, Workers, Functions and records and cannot be undone: the owner signs in, Arturo offers a copy of signed records first (type `no copy` to skip it), and you confirm by typing each business name exactly as prompted — or `wipe everything` when there is no business. A bare `yes` deletes nothing.
- **Setup prerequisite:** Arturo will not create or run work until an Enterprise has a Function staffed with an AI Worker and a person who can sign off. Tutorials 01, 02, 03 and 05 therefore begin by creating and staffing a throwaway Enterprise and Function (`/enterprise` → `/function` → `/staff` → `/function start`); registering Workers alone does not staff a Function. Tutorial 04 is the exception: a standalone Human Task needs no Enterprise or Function.
- **Syntax note:** tutorial commands have been reconciled with the current terminal (including `/start … --type …`); the exercises themselves are single-behaviour drills in a throwaway data directory, not a setup path for real work. If a step here ever differs from the [command reference](./command-reference.md) or the first-15-minutes guide, follow those, and check the running terminal's help for the command before typing it.

## Recommended order

| Order | Tutorial | Topic |
|---|---|---|
| 1 | [01 — Your first capability Task](./tutorials/01-first-capability-task.md) | Direct capability Task |
| 2 | [03 — Deterministic approval gate](./tutorials/03-approval-gate.md) | Signed human decision before execution |
| 3 | [04 — Human Tasks and attribution](./tutorials/04-human-tasks.md) | Human Tasks and attribution |
| 4 | [02 — Planner workflow](./tutorials/02-planner-workflow.md) | One-off, multi-role and AI-review planned work (former Tutorials 002, 003 and 010) |
| 5 | [05 — Rejection and upstream revision](./tutorials/05-rejection-and-revision.md) | Rejection and upstream revision |

Email notification configuration (former Tutorial 007) now lives in the
[email guide](./email.md#email-notification-boundary-former-tutorial-007); it
configures an optional transport and is not needed to learn the governed core
loop.

## About the numbering

Tutorials were renumbered 01–05 in the Phase 3 documentation reconciliation. Former Tutorials 003 and 010 were merged into 02, and former Tutorial 007 was merged into the email guide; old numbers in external references map through that sentence.

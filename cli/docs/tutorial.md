# Arturo tutorial index

Start with [**First 15 Minutes with Arturo (Solo Professional Guide)**](./first-15-minutes.md) for the current end-to-end walkthrough. Do that first: these tutorials assume Arturo is installed, a local model is available, and you have already seen one governed Task through approval and sign-off. If the product ideas are new, read [Arturo in plain English](../../docs/START_HERE.md) before either. The [project README](../../README.md) covers installation, and the [command reference](./command-reference.md) is the authority for exact syntax.

## Before you run a tutorial

- **Audience:** a terminal-comfortable user who has finished the first-15-minutes guide and wants to isolate one behaviour at a time.
- **Time:** each tutorial is a short exercise — roughly 10–20 minutes once Arturo and a local model are running. Planner tutorials vary with model speed.
- **Reset warning:** most tutorials begin by resetting Arturo's local state, which permanently removes the active data directory's Enterprises, Workers, Functions and records. Run them in a throwaway data directory if you have real data you want to keep, and skip the reset step only if you understand what state the exercise then inherits.
- **Syntax note:** tutorial commands have been reconciled with the current terminal (including `/start … --type …`); the exercises themselves are single-behaviour drills in a throwaway data directory, not a setup path for real work. If a step here ever differs from the [command reference](./command-reference.md) or the first-15-minutes guide, follow those, and check the running terminal's help for the command before typing it.

## Recommended order

| Order | Tutorial | Topic |
|---|---|---|
| 1 | [001 — Your first capability Task](./tutorials/tutorial-001-basic-worker-task.md) | Direct capability Task |
| 2 | [004 — Deterministic approval gate](./tutorials/Tutorial-004-Human%20Approval%20Workflow.md) | Signed human decision before execution |
| 3 | [005 — Human Tasks and attribution](./tutorials/tutorial-005-human%20in%20the%20loop.md) | Human Tasks and attribution |
| 4 | [002 — One-off planner workflow](./tutorials/tutorial-002-deterministic-orchestrator-responder.md) | Planner-proposed bounded work |
| 5 | [003 — Multi-role planned work](./tutorials/tutorial-003-Planner-Driven%20Autonomous%20Workflows.md) | Multi-role planned work |
| 6 | [008 — Rejection and upstream revision](./tutorials/Tutorial-008-Reviewer%20Rejection%20and%20Revision%20Loop.md) | Rejection and upstream revision |
| 7 | [010 — AI review and revision planning](./tutorials/Tutorial-010-Adding%20a%20Feedback%20Loop.md) | AI review and revision planning |
| Optional | [007 — Email notification boundary](./tutorials/Tutorial-007-Email%20Notifications.md) | Optional email notification configuration |

Tutorials 007 and 008 cover optional email notification and revision-loop workflows in addition to primary terminal commands. Tutorial 007 configures an optional transport; it is not needed to learn the governed core loop.

## About the numbering

There are no tutorials 006 or 009 in this repository. The surviving numbers are kept for now so existing references do not break; renumbering into a clean sequence is a later phase of the documentation reconciliation, not something to infer missing material from.

# Tutorial 001 — Your first capability Task

## Outcome

Register an AI Worker, route a bounded Task by capability, and inspect its evidence-labelled result.

## Prerequisite

Finish the [first 15 minutes](../first-15-minutes.md) guide first: Arturo installed, a local model available, and one governed Task already seen through approval and sign-off. This exercise registers Workers directly in a throwaway data directory; it does not set up an ongoing Enterprise and Function for real work — use `/setup` for that, as the first-15 guide shows.

## Commands

*(Run in a throwaway `ARTURO_DATA_DIRECTORY` if you have real data you want to keep — `/reset` wipes the active directory.)*

```text
/reset
/add-ai-worker "Research Worker" --archetype researcher
/add-human-worker "Your Name" --archetype guardian --availability available
/workers
/task create "Explain, for a general audience, what evidence would be needed to compare two local transport options. Do not invent current prices or schedules." --type general
/tasks
/approve <task-id> --as "Your Name"
/tasks
/task inspect <task-id>
/signoff
/timeline
```

Replace `<task-id>` with the ID printed by Arturo, and `"Your Name"` with the human approver you added. `--type general` is the work type: every Task a person starts names one (or type `/task` to pick from a list). The first Task waits for a go-ahead, given with `/approve <task-id> --as "<your name>"` (or `/approve <task-id>` once signed in with `/sign-in`). After the local model finishes, inspect the full record via `/task` → `2` (**Look at one task in full**) or `/task inspect <task-id>`, then review and sign off (or set aside) via `/signoff`. A researcher archetype supplies the `research` capability; routing is based on capability rather than a famous name or model brand.

## Verify

- `/workers` identifies the Worker as AI.
- `/tasks` shows its lifecycle and selected Worker.
- `/task inspect` shows the complete output and evidence status.
- The answer does not claim external research occurred.

Task completion means execution finished. It does not establish that the prose is factually correct.

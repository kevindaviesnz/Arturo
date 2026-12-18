# Tutorial 002 — One-off planner workflow

## Outcome

Use `/ask` for a finite objective that may require multiple roles. The planner is model-based; deterministic runtime controls validate and route its proposed structure.

## Prerequisite

Finish the [first 15 minutes](../first-15-minutes.md) guide first: Arturo installed, a local model available, and one governed Task already seen through approval and sign-off. This exercise registers Workers directly in a throwaway data directory; it does not set up an ongoing Enterprise and Function for real work — use `/setup` for that, as the first-15 guide shows.

## Commands

*(Run in a throwaway `ARTURO_DATA_DIRECTORY` if you have real data you want to keep — `/reset` wipes the active directory, including sign-offs and history, and cannot be undone.)*

```text
/reset
/add-ai-worker "Evidence Researcher" --archetype researcher
/add-ai-worker "Briefing Writer" --archetype creator
/add-ai-worker "Quality Reviewer" --archetype reviewer
/ask "Prepare a short decision briefing comparing three hypothetical community-event formats. Identify assumptions, accessibility considerations, evidence gaps, and a recommendation that remains conditional on supplied evidence."
/tasks
```

`/ask` stops at a plan (even if a local model replies in plain prose, Arturo
falls back cleanly to a single-step plan). Read it, then start it with the
workflow run ID `/ask` printed:

```text
/start <workflow-run-id> --type general
/tasks
/timeline
```

Wait until each Task finishes, then inspect every material Task via `/task` → `2`
(**Look at one task in full**) or directly:

```text
/task inspect <task-id>
```

## Deterministic versus model behaviour

- The model interprets the objective and proposes work.
- Arturo validates the plan schema and Worker fields.
- Capability matching, policy evaluation, lifecycle state, and audit recording are deterministic runtime behaviour.
- Worker conclusions are model output, not hardcoded answers or verified evidence.

Use `/task create` instead when one known capability and one bounded Task are sufficient.

# Tutorial 003 — Multi-role planned work

## Outcome

Observe a planner coordinate organisational roles without confusing Worker names with people, model providers, or guarantees of expertise.

## Prerequisite

Finish the [first 15 minutes](../first-15-minutes.md) guide first: Arturo installed, a local model available, and one governed Task already seen through approval and sign-off. This exercise registers Workers directly in a throwaway data directory; it does not set up an ongoing Enterprise and Function for real work — use `/setup` for that, as the first-15 guide shows.

## Commands

*(Run in a throwaway `ARTURO_DATA_DIRECTORY` if you have real data you want to keep — `/reset` wipes the active directory, including sign-offs and history, and cannot be undone.)*

```text
/reset
/add-ai-worker "Market Evidence Researcher" --archetype researcher
/add-ai-worker "Launch Plan Writer" --archetype planner
/add-ai-worker "Launch Risk Reviewer" --archetype reviewer
/workers
/ask "Create a cautious launch-options briefing for a fictional educational product. Research requirements, planning assumptions, review criteria, uncertainty, and the human decisions still required must be explicit."
/tasks
```

`/ask` drafts the plan without executing it. Review the steps, then start the
run using the workflow run ID `/ask` printed:

```text
/start <workflow-run-id> --type general
/tasks
/timeline
```

Wait until each Task finishes, then inspect each Task ID via `/task` → `2`
(**Look at one task in full**) or directly:

```text
/task inspect <task-id>
```

## Verify

- The planner uses registered Workers when their capabilities fit.
- Tasks preserve routing reasons and evidence labels.
- No Worker claims to have contacted customers, searched the web, or launched a product.
- The workflow ends; it does not create an ongoing Function.

For continuous Event-driven operation, create an Enterprise and a Function, then start that Function as shown in the [terminal happy path](../mvp-happy-path.md) (the filename keeps its historical “MVP” name; it describes the shipped terminal).

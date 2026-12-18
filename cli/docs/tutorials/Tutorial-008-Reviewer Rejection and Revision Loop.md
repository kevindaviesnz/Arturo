# Tutorial 008 — Rejection and upstream revision

## Outcome

Create a planned workflow with a Human Task linked to an upstream AI Task, request revision, and inspect the new revision Task.

`/revise-task` cannot revise a standalone task created with `/create-human-task`; it requires a source Task and previous workflow step.

## Prerequisite

Finish the [first 15 minutes](../first-15-minutes.md) guide first: Arturo installed, a local model available, and one governed Task already seen through approval and sign-off. This exercise registers Workers directly in a throwaway data directory; it does not set up an ongoing Enterprise and Function for real work — use `/setup` for that, as the first-15 guide shows.

## Commands

*(Run in a throwaway `ARTURO_DATA_DIRECTORY` if you have real data you want to keep — `/reset` wipes the active directory, including sign-offs and history, and cannot be undone.)*

```text
/reset
/add-ai-worker "Draft Writer" --archetype creator
/add-ai-worker "Draft Reviewer" --archetype reviewer
/add-human-worker "Publication Lead" --archetype guardian --availability available
/ask "Have the Draft Writer prepare a short fictional product announcement, have the Draft Reviewer check unsupported claims, then require the Publication Lead to review before completion."
/tasks
```

`/ask` stops at a plan, so no Human Task exists yet. Read the plan, then start
the run with the workflow run ID `/ask` printed:

```text
/start <workflow-run-id> --type general
/tasks
/human-tasks
/human-task <human-task-id>
```

The planner is model-based. Continue only if it created an open Human Task with a source Task. Otherwise the requested human-review step was not created; do not substitute a standalone Human Task and pretend it supports upstream revision.

Request revision:

```text
/revise-task <human-task-id> "Remove unsupported performance claims, label assumptions, and add a pre-publication evidence checklist."
/tasks
/timeline
```

Wait until the revision Task finishes, then inspect it (using `/task` → `2` or
`/task inspect <revision-task-id>`) and any new review task:

```text
/task inspect <revision-task-id>
/human-tasks
/human-task <new-human-task-id>
```

Complete or block the new task as the registered Human Worker:

```text
/complete-human-task <new-human-task-id> "Accepted as a fictional draft only; publication remains outside Arturo." --as "Publication Lead"
```

## Verify

The original review, revision instructions, upstream revision Task, new review state, attribution, and Timeline must remain distinguishable. Revision does not prove the new content is correct.

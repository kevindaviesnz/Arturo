# Tutorial 04 — Human Tasks and attribution

## Outcome

Create a standalone decision for an accountable Human Worker and preserve the notes and attribution.

## Prerequisite

Finish the [first 15 minutes](../first-15-minutes.md) guide first: Arturo installed, a local model available, and one governed Task already seen through approval and sign-off. This exercise registers Workers directly in a throwaway data directory; it does not set up an ongoing Enterprise and Function for real work — use `/setup` for that, as the first-15 guide shows.

## Commands

*(Run in a throwaway `ARTURO_DATA_DIRECTORY` if you have real data you want to keep — `/reset` wipes the active directory.)*

```text
/reset
/add-human-worker "Operations Lead" --archetype guardian --availability available
/create-human-task "Choose the next test" "Review the synthetic findings and record which test should happen next, why, and what evidence is still missing."
/human-tasks
/human-task <human-task-id>
/complete-human-task <human-task-id> "Run the accessibility test next; participant criteria and success measures must be agreed first." --as "Operations Lead"
/human-task <human-task-id>
/timeline
```

To exercise another terminal state on a new task:

```text
/block-task <human-task-id> "Required external evidence is unavailable."
```

## Boundary

Registration does not verify the person's identity, employment, qualifications, or authority. `/create-human-task` creates a standalone task; it has no upstream workflow Task, so `/revise-task` is not valid for it. [Tutorial 05](./05-rejection-and-revision.md) covers a workflow-linked revision.

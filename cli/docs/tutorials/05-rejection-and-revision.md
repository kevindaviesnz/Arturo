# Tutorial 05 — Rejection and upstream revision

## Outcome

Create a planned workflow with a Human Task linked to an upstream AI Task, request revision, and inspect the new revision Task.

`/revise-task` cannot revise a standalone task created with `/create-human-task`; it requires a source Task and previous workflow step.

## Prerequisite

Finish the [first 15 minutes](../first-15-minutes.md) guide first: Arturo
installed, a local model available, and one governed Task already seen
through approval and sign-off. The planner refuses until a business is set
up and staffed, so this exercise creates its own throwaway Enterprise and
Function first, with the Publication Lead as signer; for real work, use
`/setup` as the first-15 guide shows.

Start Arturo from `cli/` in a new, empty throwaway data directory, with the
recommended model selected explicitly until the runtime default is aligned:

```bash
# macOS / Linux
ARTURO_DATA_DIRECTORY=.data/tutorial-05 ARTURO_LLM_MODEL=qwen2.5:14b npm run ui
```

```powershell
# Windows PowerShell
$env:ARTURO_DATA_DIRECTORY='.data/tutorial-05'; $env:ARTURO_LLM_MODEL='qwen2.5:14b'; npm run ui
```

```bat
:: Windows cmd
set ARTURO_DATA_DIRECTORY=.data\tutorial-05 && set ARTURO_LLM_MODEL=qwen2.5:14b && npm run ui
```

Check Arturo reports `Local only (qwen2.5:14b)` — on the startup governance
line once a business exists, or under `/governance`. On a
smaller machine, pull `llama3.2:latest` instead and set
`ARTURO_LLM_MODEL=llama3.2:latest` in the same place.

Do not run `/reset` in a new, empty throwaway directory — there is nothing to
wipe. If you reuse a directory instead, `/reset` is destructive and cannot be
undone: the owner signs in, Arturo offers a copy of signed records first
(type `no copy` to skip it), and you confirm by typing each business name
exactly as prompted — or `wipe everything` when there is no business. A bare
`yes` deletes nothing.

## Set up and staff the Function

Arturo will not create or run work until an Enterprise has a Function staffed
with an AI Worker **and** a person who can sign off. Registering Workers on
their own does not staff a Function — `/staff` does. Type each command on its
own; answers are shown in order after the arrow.

```text
/enterprise          → "Tutorial Practice"
                       · "Demonstrate governed synthetic work."
                       · q
/function            → 1 · "Publication"
                       · "Draft and review fictional announcements; nothing is published."
                       · skip
/staff               → 2 (Add a person) · "Publication Lead"
                       · 1 (Sign off work and give go-aheads)
                       → 7 (Have AI workers suggested)
                       · yes to each Worker it proposes
/function start "Publication"
/workers
```

`q` leaves the setup wizard once the business record exists; the steps below
finish the setup by hand. The AI Worker names `/staff` proposes are
model-generated, so they differ every run — accept what it offers. Wait for
**Staffing applied** before continuing.

## Commands

```text
/add-ai-worker "Draft Writer" --archetype creator
/add-ai-worker "Draft Reviewer" --archetype reviewer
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

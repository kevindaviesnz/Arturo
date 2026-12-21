# Tutorial 04 — Human Tasks and attribution

## Outcome

Create a standalone decision for an accountable Human Worker and preserve the notes and attribution.

## Prerequisite

Finish the [first 15 minutes](../first-15-minutes.md) guide first: Arturo
installed, a local model available, and one governed Task already seen
through approval and sign-off. A standalone Human Task needs no Enterprise
or Function, so this is the one tutorial that registers a Human Worker
directly; for real work, use `/setup` as the first-15 guide shows.

Start Arturo from `cli/` in a new, empty throwaway data directory, with the
recommended model selected explicitly until the runtime default is aligned:

```bash
# macOS / Linux
ARTURO_DATA_DIRECTORY=.data/tutorial-04 ARTURO_LLM_MODEL=qwen2.5:14b npm run ui
```

```powershell
# Windows PowerShell
$env:ARTURO_DATA_DIRECTORY='.data/tutorial-04'; $env:ARTURO_LLM_MODEL='qwen2.5:14b'; npm run ui
```

```bat
:: Windows cmd
set ARTURO_DATA_DIRECTORY=.data\tutorial-04 && set ARTURO_LLM_MODEL=qwen2.5:14b && npm run ui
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

## Commands

```text
/add-human-worker "Operations Lead" --archetype guardian --availability available
/create-human-task "Choose the next test" "Review the synthetic findings and record which test should happen next, why, and what evidence is still missing."
/human-tasks
/human-task <human-task-id>
/complete-human-task <human-task-id> "Run the accessibility test next; participant criteria and success measures must be agreed first." --as "Operations Lead"
/human-task <human-task-id>
/timeline
```

To exercise another terminal state, create a second Human Task the same way
and block that one (a completed task cannot be blocked):

```text
/block-task <new-human-task-id> "Required external evidence is unavailable."
```

## Boundary

Registration does not verify the person's identity, employment, qualifications, or authority. `/create-human-task` creates a standalone task; it has no upstream workflow Task, so `/revise-task` is not valid for it. [Tutorial 05](./05-rejection-and-revision.md) covers a workflow-linked revision.

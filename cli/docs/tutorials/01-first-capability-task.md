# Tutorial 01 — Your first capability Task

## Outcome

Set up and staff a Function, route a bounded Task to its AI Worker, approve
it to run, and inspect and sign off its evidence-labelled result.

## Prerequisite

Finish the [first 15 minutes](../first-15-minutes.md) guide first: Arturo
installed, a local model available, and one governed Task already seen
through approval and sign-off. This exercise creates its own throwaway
Enterprise and Function; for real work, use `/setup` as the first-15 guide
shows.

Start Arturo from `cli/` in a new, empty throwaway data directory, with the
recommended model selected explicitly until the runtime default is aligned:

```bash
# macOS / Linux
ARTURO_DATA_DIRECTORY=.data/tutorial-01 ARTURO_LLM_MODEL=qwen2.5:14b npm run ui
```

```powershell
# Windows PowerShell
$env:ARTURO_DATA_DIRECTORY='.data/tutorial-01'; $env:ARTURO_LLM_MODEL='qwen2.5:14b'; npm run ui
```

```bat
:: Windows cmd
set ARTURO_DATA_DIRECTORY=.data\tutorial-01 && set ARTURO_LLM_MODEL=qwen2.5:14b && npm run ui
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
/function            → 1 · "Research"
                       · "Compare options using supplied evidence only."
                       · skip
/staff               → 2 (Add a person) · "Your Name"
                       · 1 (Sign off work and give go-aheads)
                       → 7 (Have AI workers suggested)
                       · yes to each Worker it proposes
/function start "Research"
/workers
```

`q` leaves the setup wizard once the business record exists; the steps below
finish the setup by hand. The AI Worker names `/staff` proposes are
model-generated, so they differ every run — accept what it offers. Wait for
**Staffing applied** before continuing.

## Create, approve and sign off the Task

```text
/task create "Explain, for a general audience, what evidence would be needed to compare two local transport options. Do not invent current prices or schedules." --job "Research" --type general
/tasks
/approve <task-id> --as "Your Name"
/tasks
/task inspect <task-id>
/signoff
/timeline
```

Replace `<task-id>` with the ID printed by Arturo, and `"Your Name"` with the
signer you added. `--job "Research"` names the staffed Function and
`--type general` is the work type: every Task a person starts names one (or
type `/task` to pick from a list).

The first Task at a business waits for a go-ahead: `/tasks` shows
**Blocked — awaiting approval** until you approve it. Approving authorises
the Task to **run**; it is not approval of what the model writes. Wait until
`Status` shows **Completed**, read the full record with
`/task inspect <task-id>`, then run `/signoff`: pick the Task by number, read
it, and pick yourself by number as the signer (sign-in is off in this
throwaway directory) only if the exact text is good enough — or set it aside
with a reason instead.
Routing is based on the staffed Worker's capability rather than a famous
name or model brand.

## Verify

- `/workers` identifies the AI Worker(s) `/staff` added and you as the signer.
- `/tasks` shows the Task lifecycle and selected Worker.
- `/task inspect` shows the complete output and evidence status.
- The answer does not claim external research occurred.

Task completion means execution finished. It does not establish that the
prose is factually correct.

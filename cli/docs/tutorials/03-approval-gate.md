# Tutorial 03 — Deterministic approval gate

## Outcome

Require a signed human decision before an analysis Task may execute.

## Prerequisite

The local approval signing key auto-provisions in Arturo's data directory on
first run. For explicit server or CI control, you may optionally set a unique
`APPROVAL_SIGNING_SECRET` of at least 32 non-placeholder characters in the
untracked local environment, or configure `APPROVAL_SIGNING_SECRET_FILE`,
then restart Arturo.

Finish the [first 15 minutes](../first-15-minutes.md) guide first (Arturo
installed, local model available). This exercise creates its own throwaway
Enterprise and Function; for real work, use `/setup`.

Start Arturo from `cli/` in a new, empty throwaway data directory, with the
recommended model selected explicitly until the runtime default is aligned:

```bash
# macOS / Linux
ARTURO_DATA_DIRECTORY=.data/tutorial-03 ARTURO_LLM_MODEL=qwen2.5:14b npm run ui
```

```powershell
# Windows PowerShell
$env:ARTURO_DATA_DIRECTORY='.data/tutorial-03'; $env:ARTURO_LLM_MODEL='qwen2.5:14b'; npm run ui
```

```bat
:: Windows cmd
set ARTURO_DATA_DIRECTORY=.data\tutorial-03 && set ARTURO_LLM_MODEL=qwen2.5:14b && npm run ui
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
/enterprise          → "Approval Tutorial"
                       · "Demonstrate controlled execution using synthetic work."
                       · q
/function            → 1 · "Analysis"
                       · "Compare project options using fictional inputs and identify missing evidence."
                       · skip
/staff               → 2 (Add a person) · "Accountable Reviewer"
                       · 1 (Sign off work and give go-aheads)
                       → 7 (Have AI workers suggested)
                       · yes to each Worker it proposes
/function start "Analysis"
/workers
```

`q` leaves the setup wizard once the business record exists; the steps below
finish the setup by hand. The AI Worker names `/staff` proposes are
model-generated, so they differ every run — accept what it offers. Wait for
**Staffing applied** before continuing.

## Add the approval policy, then create the Task

```text
/governance policy add "Analysis requires approval" --effect require-approval --capability "analysis"
/governance policy inspect "Analysis requires approval"
/task create "Analyse two fictional project options and identify what is missing before a decision." --job "Analysis" --type general
/tasks
/approvals
/approval-status <task-id>
/approve <task-id> --as "Accountable Reviewer"
/tasks
/task inspect <task-id>
/signoff
/timeline
```

The word **Analyse** matters: Arturo infers the Task's `analysis` capability
from the instruction, and the policy matches that capability. The matching
Task waits before execution — `/tasks` shows **Blocked — awaiting approval**,
including the second Task below, after the first-task go-ahead is spent. Inspect the decision chain with
`/approvals` and `/approval-status <task-id>` before approving. Approval
authorises execution; it does not verify the model result. Wait until
`Status` shows **Completed** before reading the full output, then review and
sign off (or set aside) the draft with `/signoff` — pick the Task by
number, read it, then pick yourself by number as the signer.

To exercise rejection, create a second Task the same way, wait until it is
**Blocked — awaiting approval**, and use:

```text
/reject <task-id> "Decision criteria are incomplete." --as "Accountable Reviewer"
```

## Verify

The matching Task waits before execution, the decision is signed and
audited, and approval releases only that Task.

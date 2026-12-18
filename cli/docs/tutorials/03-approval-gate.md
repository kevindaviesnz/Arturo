# Tutorial 03 — Deterministic approval gate

## Outcome

Require a signed human decision before an analysis Task may execute.

## Prerequisite

The local approval signing key auto-provisions in Arturo's data directory on first run.
For explicit server or CI control, you may optionally set a unique
`APPROVAL_SIGNING_SECRET` of at least 32 non-placeholder characters in the
untracked local environment, or configure `APPROVAL_SIGNING_SECRET_FILE`, then
restart Arturo.

Finish the [first 15 minutes](../first-15-minutes.md) guide first (Arturo installed, local model available). This exercise creates its own Enterprise in a throwaway data directory; it does not create an ongoing Function — use `/setup` for real work.

## Commands

*(Run in a throwaway `ARTURO_DATA_DIRECTORY` if you have real data you want to keep — `/reset` wipes the active directory.)*

```text
/reset
/enterprise create "Approval Tutorial" --mission "Demonstrate controlled execution using synthetic work."
/add-ai-worker "Analysis Worker" --archetype analyst
/add-human-worker "Accountable Reviewer" --archetype guardian --availability available
/governance policy add "Analysis requires approval" --effect require-approval --capability "analysis"
/governance policy inspect "Analysis requires approval"
/task create "Using fictional inputs only, compare two project options and identify missing evidence." --type general
/tasks
/approvals
/approval-status <task-id>
/approve <task-id> --as "Accountable Reviewer"
/tasks
/task inspect <task-id>
/signoff
/timeline
```

Wait until `Status` finishes before reading the full output (using `/task` → `2`
or `/task inspect <task-id>`), then review and sign off (or set aside) the draft
with `/signoff`.

To exercise rejection, create a second Task and use:

```text
/reject <task-id> "Decision criteria are incomplete." --as "Accountable Reviewer"
```

## Verify

The matching Task waits before execution, the decision is signed and audited, and approval releases only that Task. Approval authorises execution; it does not verify the model result.

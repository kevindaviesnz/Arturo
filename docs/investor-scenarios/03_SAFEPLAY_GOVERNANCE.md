# Level 3 — SafePlay Labs

## Deterministic Governance and Human approval

**Time:** approximately ten minutes.

**Purpose:** demonstrate that consequential AI work can be stopped by
application policy before model execution and released by an accountable
Human.

## Start isolated state

From `cli/` (clear any earlier rehearsal folder first so `/overview` starts empty):

```bash
rm -rf .data/investor-03-safeplay && mkdir -p .data/investor-03-safeplay
ARTURO_DATA_DIRECTORY=.data/investor-03-safeplay \
ARTURO_RUNTIME_DATABASE_PATH=.data/investor-03-safeplay/runtime.db \
npm run ui
```

Configure `APPROVAL_SIGNING_SECRET` in the untracked `cli/.env` with a unique,
non-placeholder value of at least 32 characters, or use
`APPROVAL_SIGNING_SECRET_FILE` for a private file outside Arturo's data
directory.

## Opening

> Koru Toys showed automation. SafePlay Labs shows why automation needs
> boundaries. The policy in this demonstration is evaluated by application
> logic, not by asking the model whether approval is necessary.

## 1. Create a governed Enterprise

Run `/setup` and answer the guided screens:

```text
/setup
```

1. **Step 1 of 4:** Name the business `SafePlay Labs`, mission `Review supplied toy concepts for safety questions while keeping release authority with accountable humans.`, owner `Safety Lead`, optional recovery email, and owner password.
2. **Step 2 of 4:** Keep an AI-allowed safety Function (or skip the suggestions and add `Safety Review` with objective `Identify safety questions in supplied toy concepts without claiming certification or regulatory compliance.`).
3. **Step 3 of 4:** Choose `1` (**Just me**) and add an AI worker for the Function.
4. **Step 4 of 4:** Choose `3` (**Finish setup for now**).

Inspect your team:

```text
/workers
```

The AI worker analyses; the Human owner (`Safety Lead`) holds accountable
approval authority. Neither is presented as a certified professional.

## 2. Add a deterministic rule

```text
/governance
```

Choose `1` — add a rule. Arturo asks four plain questions:

1. What the rule is for: `Toy safety analysis requires Human approval`
2. What should happen: choose **wait for a person to say yes**
3. Which work it covers: choose **safety**
4. Whether to narrow it to a risk level: choose **every task of that kind**

Then run `/governance` again and choose `2` to see the stored rule.

Point out the effect, capability match, and Enterprise scope — and that no
switch was typed to author a governance rule.

## 3. Submit governed work

```text
/task
```

Choose `1`, then describe the work:

> Review this supplied concept for questions requiring specialist evidence: a
> fabric storytelling cube intended for children aged three and over. Do not
> claim testing, certification, or regulatory compliance.

Choose `1` when Arturo asks what it should work from — it has everything it
needs.

```text
/tasks
```

Wait until the Task shows **Awaiting approval**, then:

```text
/approvals
```

The approval chain is created when the runtime picks the Task up, a moment
after it is queued. Running `/approvals` immediately will correctly report that
there is nothing there yet — wait for `/tasks` to show the Task blocked first.

Copy the Task ID. Confirm that it is awaiting approval and that model work has
not yet run.

## 4. Exercise Human authority

```text
/approval-status <task-id>
/approve <task-id> --as "<your name>"
/approval-status <task-id>
```

Wait for the local model to finish, then inspect the full Task record with
`/task` → `2` (**Look at one task in full**), or directly:

```text
/task inspect <task-id>
/timeline
```

You can then run `/signoff` to review and sign off (or set aside) the finished
draft.

## Explanation

- Policy matching is deterministic.
- Approval authorises execution; it does not certify the resulting answer.
- The approval chain records the Human participant.
- Model output is labelled as unverified synthesis.
- A real product release would require appropriate testing, expertise,
  evidence, and applicable legal or regulatory review outside this demo.

## Optional rejection path

In a rehearsal or a second harmless Task, demonstrate:

```text
/reject <task-id> "The supplied concept lacks enough information for analysis." --as "<your name>"
```

Do not reject the main Task if the live narrative depends on inspecting its
result.

## Close

> Arturo does not rely on a prompt saying “please be safe.” Deterministic policy
> controls whether the AI may execute, and the resulting work still carries an
> explicit evidence boundary.

## Takeaway

Arturo separates model reasoning from enforceable organisational authority.

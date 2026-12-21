# Scenario 009 — Retail feature assessment

## Goal

Northstar Outfitters is a fake outdoor shop. It is thinking about a new
feature. The feature would suggest hiking gear for a customer. It would use
the trip, the activity, the weather, and the budget.

In Arturo, a business is called an **Enterprise**. One area of work is a
**Function**. A **Worker** does work in a Function. A Worker can be AI or a
person. A **Task** is one clear job.

Arturo will write a short review of the idea. A named person must sign it
off. “Sign off” means the person reads the finished work and accepts it. The
final product choice goes in a **Human Task**. A Human Task is a job for a
person, not for AI. That record shows who made the choice.

Arturo cannot see the shop's code here. It cannot see the product list. It
cannot call a weather service. It will not change code or run tests. It will
not launch software.

Use fake details only. Do not paste real customer details.

## Why the setup comes first

Arturo will not make work for a business that is not set up. The business
also needs Workers in place. A bare `/task create` will refuse. It will say
*“No Functions are available”*. A Function with no Worker will also refuse.
It will say it *“has no Worker assigned … /staff does that”*.

So the order is always the same. Make the Enterprise. Make the Function. Add
the person who signs off. Start the Function. Then run `/staff`.

## Set up and staff the Function

Start Arturo first, as the scenario guide README shows. After setup, check
for `Local only (qwen2.5:14b)`. You can also check with `/governance`.

Be careful with `/reset`. It wipes the local Arturo data for good. You cannot
undo it. Skip `/reset` if you want to keep your work. A bare `yes` deletes
nothing.

Type the setup commands. Follow the prompts after each arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Northstar Outfitters"
                       · "Recommend the right outdoor gear using evidence, not guesswork, with a person accountable for every launch decision."
                       · skip
/function            → 1 · "Product Assessment"
                       · "Produce bounded assessments of proposed product features and prepare an accountable launch decision."
                       · skip
/add-human-worker    → "Product Owner" · 1 (signs off sensitive work) · skip
/function start "Product Assessment"
/staff               → yes to each Worker it proposes
```

`/staff` suggests AI Workers for the Function. It shows them one at a time.
Reply `yes` to add each one. This is called staffing the Function.

`/staff` also records a safety rule. Sensitive work needs a human sign-off.
That is why the review below waits for approval. “Approval” is the go-ahead
to run.

## Create and approve the assessment

Make the Task:

```text
/task                → 1 · "Assess a proposed hiking-gear recommendation feature. Identify user value, required inputs, privacy risks, failure modes, accessibility concerns, evidence gaps, and a smallest testable version. Do not claim access to catalogue, weather, customer, or repository data." · 1 (nothing to work from)
/tasks
```

The Task goes to a staffed Worker. It then waits for approval. Wait until
`/tasks` shows **Blocked — awaiting approval**. Arturo needs a moment to set
up the approval record. If you approve too soon, it may say there is nothing
to approve yet.

Then approve the Task. Use the ID from `/tasks`. Read the result:

```text
/approve <task-id> --as "<your name>"
/task inspect <task-id>
```

Your approval lets the Task **run**. It does not mean the result is right.
Check the finished result. It should say `Unverified model synthesis`. That
means the AI wrote a draft. No one has checked the facts yet.

## Create an accountable product decision

Now record the product choice. Put it in a Human Task. The Product Owner
owns that Human Task:

```text
/create-human-task "Decide whether to prototype gear recommendations" "Review the Arturo assessment. Decide whether to prototype, return for revision, or stop. Record required evidence, privacy constraints, accessibility requirements, and the next authorised action."
/human-tasks
/human-task <human-task-id>
/complete-human-task <human-task-id> "Proceed only to a synthetic prototype after catalogue coverage, privacy, accessibility, and weather-data requirements are documented." --as "Product Owner"
```

Do not use `/revise-task` for this Human Task. It will not work here. That
command is for a different kind of work. It needs a Human Task linked to a
source workflow Function. A workflow is a set of steps in order. Scenarios 006 and 003 show
that loop.

## Verify

```text
/human-task <human-task-id>
/timeline
/overview
```

Check each point:

- The AI Task shows `Completed`. Its evidence label is
  `Unverified model synthesis`.
- `/approvals` and `/approval-status` name `Product Owner` for the sign-off.
- The Human Task records a decision.
- Nothing changed code. Nothing launched software.


## Research stop rules (from old Scenario 005)

- Set stop criteria before research starts: what evidence would change the decision, and what would end the work.
- Expert Human Task records the choice. AI framing does not make the decision.

## Safe completion condition

You are done when two records exist. One is the short AI draft. The other is
the Human Task with the decision.

Building the real feature needs more than this. It needs approved access to
the code. It needs tests and a code review. It needs an approved launch
process.

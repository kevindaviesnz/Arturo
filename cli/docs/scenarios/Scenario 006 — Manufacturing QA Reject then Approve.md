# Scenario 006 — Manufacturing QA: reject, then approve a corrected task

## Goal and boundary

Ironbark Manufacturing is a fake business. In Arturo, a business is called an
**Enterprise**. QA means quality assurance: checking work is good enough, and
this scenario shows both sides of one gate. The gate is deterministic, and that
means it follows set rules every time. The AI does not get to bend them.

First, you reject a weak Task. You reject it for a real flaw. Then you approve a
fixed Task. The fixed Task may then run.

Use synthetic assumptions only. “Synthetic” means fake, and an assumption is
something taken as true for now. No real batch data is connected, and a batch is
one group of parts made together. No real drawings are connected. No real
measurements are connected. Do not paste them in.

## Set up and staff the Function

Start Arturo first, as the scenario README shows. Check that it says `Local only
(qwen2.5:14b)`.

A **Function** is one area of work. Here, it is Quality Review, and a **Worker**
does work in a Function. A Worker can be AI or a person. A **Task** is one clear
job.

Each scenario may start with `/reset`. This wipes your local Arturo data for
good, and you cannot undo it. Skip `/reset` if you want to keep your work. A
bare `yes` deletes nothing.

Type the setup commands. Follow the prompts shown after each arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Ironbark Manufacturing"
                       · "Ship quality product with evidence-led checks and accountable sign-off."
                       · skip
/function            → 1 · "Quality Review"
                       · "Frame quality-review checklists and route them to an accountable quality manager."
                       · skip
/add-human-worker    → "Quality Manager" · 1 (signs off sensitive work) · skip
/function start "Quality Review"
/staff               → yes to each Worker it proposes
```

Say `yes` to each Worker Arturo proposes. This is called staffing the Function,
and it gives the Function Workers who can do the Tasks.

## Add deterministic governance

“Governance” means the rules and records that control the work. Add one rule
now. The rule says analysis needs a go-ahead before it runs. Then list the rules
to check it:

```text
/governance policy add "Quality analysis requires manager sign-off" --effect require-approval --capability "analysis"
/governance policy list
```

Check `/governance policy list`. It should show your new rule, and the rule
applies to analysis work. It does not judge the result. It only holds the Task
until a person decides.

## Reject a deficient draft, then approve a corrected one

Now make the first Task. It asks for a checklist. But it names no batch size,
and it names no quality level. So reject it before it runs. Give the reason in
plain words.

Then make a fixed Task. This one names a 500-unit batch, and it names AQL 1.0.
AQL means accepted quality level, and it sets how many faults are allowed.
Approve the fixed Task to run. Then read the result:

```text
/task                → 1 · "Using synthetic assumptions only, draft an incoming-goods inspection checklist for a batch of aluminium fittings: sampling approach, dimensions to verify, surface-defect criteria, documentation needed, and reasons a human must sign off a rejection. Do not claim access to real batch data." · 1 (nothing to work from)
/approval-status <task-id>
/reject <task-id> "Sampling plan is not tied to a batch size or an accepted quality level." --as "<your name>"
/task                → 1 · "Revised: draft an incoming-goods inspection checklist for a 500-unit batch of aluminium fittings at AQL 1.0, listing sample size, dimensions to verify, surface-defect criteria, documentation, and human sign-off points. Synthetic assumptions only." · 1 (nothing to work from)
/approve <task-id> --as "<your name>"
/task inspect <task-id>
/timeline
```

Wait first. Run `/tasks` until the Task says **Blocked — awaiting approval**.
Only then reject or approve it. Arturo needs a moment to set up the approval
record. If you act too soon, it may say there is nothing to approve yet.

Copy each Task ID from Arturo's output. Use it in place of `<task-id>`. Read the
full result with `/task inspect <task-id>`.

Rejection records your reason, and it also stops the Task from running. The
fixed Task is a new record. Each record is governed on its own. “Governed” means
Arturo kept the approval and check records.

Your approval is a go-ahead, and it lets the fixed Task **run**. It does not
prove the checklist is correct, and it is not a sign-off either. Sign-off means
a named person reads finished work and accepts it. Here, the Quality Manager
signs off sensitive work.

Check the checklist:

- It should state a sample size. A sample is the part you check to judge
  the whole batch.
- It should list sizes to verify.
- It should list surface faults to look for.
- It should list papers needed.
- It should name sign-off points for a person.
- It must not claim it saw real batch data.


## Gate checks (from old Scenarios 003, 004 and 011)

- A require-approval gate can hold analysis before the model is called. Rejection should give a reason a person can act on.
- Health and Memory inspection do not prove a contract, claim or strategy is right.
- Revision loop: rejected draft, reason, revised Task and sign-off are four separate records.

## Safe completion condition

Check the **Timeline**. The Timeline is Arturo's record of what happened, in
order. It should show the rejection and its reason, and it should show the later
approved Task. That Task should be complete.

A qualified quality professional stays responsible, and they must use the real
standard. They must use the real drawings. They must check the real batch. Only
then can they accept or reject parts.

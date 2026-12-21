# Scenario 022 — University research administration

## Goal and boundary

Kauri University Research Office is a fake office. In Arturo, a business is
an **Enterprise**. One named person must answer for each submission choice.
That person is the **principal** for this exercise. Here, the Research
Office Manager holds that duty.

A grant is money given for research. The office wants grant-readiness
checks. “Readiness” means whether an application is fit to send. Arturo
should list gaps. It should not fill gaps with guesses.

Use fake facts only. “Synthetic” means fake. Arturo has no real
applications here. It has no ethics records. It has no budgets. Nothing is
submitted in this scenario.

Treat this as a sandbox. A sandbox is a safe practice copy. It is not a real
university system. Do not paste a real application or budget.

“Governed” means Arturo keeps clear records. A rule holds work for a person.
Work also runs on a clock. Arturo records who made each choice.

Start Arturo first. Follow “Before running a scenario” in the scenario
README. Check that Arturo says `Local only (qwen2.5:14b)`. If it names
`llama3.2:latest`, stop and fix the start command.

## Set up and staff the Function

A **Function** is one area of work. Here, it is Grant Readiness. A **Worker**
does work in a Function. A Worker can be AI or a person. A **Task** is one
clear job.

Be careful with `/reset`. It wipes local Arturo data for good. You cannot
undo it. Skip it if you want to keep your work. Type each business name
exactly as asked. A bare `yes` deletes nothing.

Type these commands. Follow the prompts after each arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Kauri University Research Office"
                       · "Support sound research administration with accountable human decisions on every submission."
                       · skip
/function            → 1 · "Grant Readiness"
                       · "Frame grant-readiness checks and route submission decisions to an accountable officer."
                       · skip
/add-human-worker    → "Research Office Manager" · 1 (signs off sensitive work) · skip
/function start "Grant Readiness"
/staff               → yes to each Worker it proposes
```

Say `yes` to each Worker Arturo proposes. This is called staffing the
Function. It gives the Function Workers who can do Tasks.

Check the names as you go. The Enterprise should be Kauri University
Research Office. The Function should be Grant Readiness. The human Worker
should be Research Office Manager. That person can sign off sensitive work.
Sign-off comes later. A named person reads finished work and accepts it.

## Add governance, a house rule, and a weekly deadline review

Now add a rule. Analysis work must wait for a person. Then save a house
rule. Arturo calls a saved note **Memory**. A person typed the note. That
does not make it proof. It is a rule to follow, not a fact.

Last, add a weekly review. Work on a clock is a **Schedule**. This Schedule
runs each week at 9:00am. It lists grants near their deadline. A deadline is
the last time to send something.

The house rule names four gap types. Eligibility means who may apply. Ethics
approval means formal permission for the research. A data-management plan
says how data will be kept safe. Budget justification explains why each cost
is needed.

Type these commands:

```text
/governance policy add "Grant analysis requires manager sign-off" --effect require-approval --capability "analysis"
/memory add "Flag eligibility, ethics approval, data-management, and budget-justification gaps explicitly; never assume approvals exist." --scope "Grant Readiness"
/schedule add "List grant applications approaching their deadline and the readiness gaps still open, labelling assumptions." --every weekly --at "09:00" --timezone "Pacific/Auckland" --function "Grant Readiness"
/schedule list
```

Check `/schedule list` when you finish. It should show the weekly review. It
should show the time zone too.

## Draft, approve, and decide

Now make the checklist Task. It uses fake facts only. Arturo must not claim
it can see a real application.

Type the commands in order. Pause before `/approve`. First type `/tasks`.
Wait until the Task says **Blocked — awaiting approval**. Arturo needs a
moment to set up the approval record. If you approve too soon, it may say
there is nothing to approve yet.

```text
/task                → 1 · "Using synthetic assumptions only, draft a grant-readiness checklist for a research funding application: eligibility, ethics approval status, data-management plan, budget justification, and named gaps that must be resolved before submission. Do not claim access to a real application." · 1 (nothing to work from)
/approve <task-id> --as "<your name>"
/task inspect <task-id>
/create-human-task "Submission go/no-go" "Decide whether the application is ready to submit or what must be resolved first. Do not submit anything."
/complete-human-task <human-task-id> "Not ready: ethics approval and the data-management plan are outstanding; resubmit for review once both are attached." --as "Research Office Manager"
/human-task <human-task-id>
/timeline
```

Use the IDs Arturo shows. Do not guess an ID. The rule's name uses the words
“sign-off”. But `/approve` is only a go-ahead. It lets the Task run. It does
not accept the finished words. It does not submit anything.

Read the full result with `/task inspect <task-id>`. Check it with care:

- It should cover eligibility and ethics approval.
- It should cover the data-management plan.
- It should cover budget justification.
- It should name each gap still open.
- It must not assume any approval exists.

Then record the manager's choice. A **Human Task** is a job for a person,
not for AI. “Go/no-go” means send it or do not send it. Here, the answer is
no-go. Ethics approval is still missing. The data plan is still missing too.

Check the Human Task record when you finish. It should say what must be
fixed first. Check `/timeline` to see the choices in order.

## Safe completion condition

You have finished safely when:

- the checklist was held for a go-ahead;
- the weekly Schedule is recorded;
- the house rule shaped the checklist;
- a manager recorded a go/no-go choice; and
- nothing was submitted.

A qualified research officer remains responsible. That officer must check
real records before any real submission.

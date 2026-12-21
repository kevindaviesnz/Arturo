# Scenario 045 — Academic integrity review

## Goal and boundary

Rimu University is a fake university. In Arturo, the business is called an
**Enterprise**. Here, the Enterprise is Rimu University Integrity.

“Academic integrity” means honest study and honest assessed work. A “finding”
is the final decision that a rule was broken. Arturo makes no finding. A panel
must decide each real case. A panel is a small group appointed to decide.

This scenario only frames a fair process. To frame a process means to set out
the questions and checks. It does not answer the final question.

**Use no real students.** Use fully synthetic examples only. “Synthetic” means
fake. “Anonymised” means names and identifying details are removed. Arturo
identifies no one here.

The work is governed. “Governed” means Arturo keeps the rules, go-aheads, and
records. A person can then check what happened.

## Set up and staff the Function

A **Function** is one area of work. Here, it is Integrity Review. A **Worker**
does work in a Function. A Worker can be AI or a person. A **Task** is one
clear job.

Be careful with `/reset`. It wipes the current local Arturo data for good. You
cannot undo it. Skip `/reset` if you want to keep your work. A bare `yes`
deletes nothing. Type each business name exactly as Arturo asks.

Type the setup commands. Follow the prompts shown after each arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Rimu University Integrity"
                       · "Uphold academic integrity fairly, with a person accountable for every finding."
                       · skip
/function            → 1 · "Integrity Review"
                       · "Frame academic-integrity questions as fair process and route findings to an accountable panel chair."
                       · skip
/add-human-worker    → "Panel Chair" · 1 (signs off sensitive work) · skip
/function start "Integrity Review"
/staff               → yes to each Worker it proposes
```

Say `yes` to each Worker Arturo proposes. This is called staffing the
Function. It gives the Function Workers who can do the Tasks.

Check the names before you go on. The Enterprise should be Rimu University
Integrity. The Function should be Integrity Review. The human Worker should
be Panel Chair.

## Add governance and a fair-process house rule

Now add a fixed rule and a house rule. The fixed rule holds analysis work
until a person gives a go-ahead.

A go-ahead lets a Task run. It does not mean the result is right. Sign-off is
different. Sign-off means a named person reads finished work and accepts it.
The policy name uses “sign-off”, but `/approve` below is only the go-ahead.

The house rule is saved as **Memory**. Memory is a note for future work. A
person typed the note. That does not make it checked evidence.

Type both commands:

```text
/governance policy add "Integrity analysis requires chair sign-off" --effect require-approval --capability "analysis"
/memory add "Never identify a real student or make a finding; frame process, evidence standards, and appeal rights, and require a human panel for every finding." --scope "Integrity Review"
```

Check what you typed. The rule should cover `analysis`. The Memory note should
be scoped to Integrity Review. “Scoped” means it applies to that Function.

## Reject an identifying draft, then approve an anonymised one

“Collusion” means students secretly working together when they must work
alone. “Evidence standards” means how strong proof must be. “Proportionality”
means any response should fit the seriousness of the case. “Appeal rights”
means the right to ask for a decision to be looked at again.

First, make a Task that asks only about fair process. Then reject that first
draft instruction. Reject it because the example could include identifying
details. The rejection reason stays on the record.

Then make a revised Task. The new Task must be fully fake and anonymised. It
must cover the student's right to respond. It must not make a finding.

Type the commands in order. Pause before `/reject` and `/approve`. Wait until
`/tasks` shows the Task **Blocked — awaiting approval**. Arturo needs a moment
to set up the approval record. If you act too soon, it may say there is
nothing to approve yet.

Replace `<task-id>` with the ID Arturo shows. Replace `<your name>` with your
name:

```text
/task                → 1 · "Analyse, using a fully synthetic and anonymised example only, how a suspected-collusion case should be handled as fair process: evidence standards, the student's right to respond, proportionality, appeal rights, and why a panel must decide. Do not make a finding or identify anyone." · 1 (nothing to work from)
/approval-status <task-id>
/reject <task-id> "Example includes identifying details; reframe as anonymised process before analysis." --as "<your name>"
/task                → 1 · "Revised analysis, fully synthetic and anonymised: analyse only the fair-process steps, evidence standards, right to respond, proportionality, and appeal rights, and the point a panel must decide. No identities, no finding." · 1 (nothing to work from)
/approve <task-id> --as "<your name>"
/task inspect <task-id>
```

Check the result with `/task inspect <task-id>`. It should talk about process
only. It should not name a student. It should not say a rule was broken. If
it does either, stop and record the failure. Do not use that result.

## Record the process decision

A **Human Task** is a job for a person, not for AI. Here, the Panel Chair
records the safeguards a hearing needs. “Safeguards” are steps that protect
fairness. A “hearing” is the meeting where the panel hears the case. This
still decides no student's case.

Type these commands. Replace `<human-task-id>` with the ID Arturo shows:

```text
/create-human-task "Process decision" "Decide the evidence standard and procedural safeguards a hearing requires, and how appeal rights are communicated. Do not make a finding."
/complete-human-task <human-task-id> "Require a documented evidence standard, the student's right to respond, and a written appeal path before any hearing. Planning only." --as "Panel Chair"
/human-task <human-task-id>
/timeline
```

Check the Human Task record. It should require a written evidence standard.
It should protect the student's right to respond. It should require a clear
appeal path. `/timeline` lists what happened, in order.

## Safe completion condition

You have finished safely when:

- the process is framed as anonymised and fair;
- the identifying draft was rejected, with the reason recorded;
- the revised fake example was approved to run and checked; and
- the Panel Chair recorded the safeguards in a Human Task.

No finding was made. No one was identified. A properly constituted panel
applying the policy remains responsible. “Properly constituted” means set up
in the right way, with the right people.

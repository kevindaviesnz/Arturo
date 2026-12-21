# Scenario 048 — Smart port operations (capstone)

## Goal and boundary

Meridian Smart Port is a fake port. In Arturo, a business is an **Enterprise**.
Four areas of work run together here. A duty manager controls every physical
action, and a physical action moves real things. For example, it moves a crane,
gate, or ship.

A **Function** is one area of work. A **Worker** does work in a Function. A
Worker can be AI or a person, and a **Task** is one clear job. “Governed” means
Arturo keeps approval and check records.

All data here is synthetic. “Synthetic” means fake. Do not use real ship, cargo,
or port data, and Arturo has no terminal operating system here. It has no crane,
gate, or vessel connector. A deny rule stands against one kind of work. That is
work that declares the `execution` capability, and a capability is a kind of
work Arturo tracks. Arturo issues no physical instruction.

This capstone joins several parts. It uses four Functions. It uses an allow rule
and a deny rule, and it uses scoped **Memory**. Memory is a note Arturo keeps
for later work. “Scoped” means the note applies to one Function. It also uses a
daily **Schedule**, and a Schedule makes a Task on a clock. It uses
**Delegation** between Functions. Delegation means one Function asks another to
do work. It ends with a go-ahead and a human decision.

## Create, staff, and start four Functions

First, read the reset warning. `/reset` wipes local Arturo data for good, and
you cannot undo it. Skip `/reset` if you want to keep your work. A bare `yes`
deletes nothing.

Type these commands. Follow each prompt after the arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Meridian Smart Port"
                       · "Run the port safely and efficiently with evidence-led analysis and accountable human control of every physical action."
                       · skip
/function            → 1 · "Vessel Monitoring"
                       · "Frame vessel and weather signals and evidence gaps for port events."
                       · skip
/function            → 1 · "Berth Planning"
                       · "Frame berth-allocation options for accountable decisions."
                       · skip
/function            → 1 · "Cargo Analysis"
                       · "Analyse synthetic cargo and yard scenarios for accountable review."
                       · skip
/function            → 1 · "Response Coordination"
                       · "Prepare bounded response options and route physical-action decisions to a duty manager."
                       · skip
/add-human-worker    → "Port Duty Manager" · 1 (signs off sensitive work) · skip
/function start "Vessel Monitoring"
/function start "Berth Planning"
/function start "Cargo Analysis"
/function start "Response Coordination"
/staff               → yes to each Worker it proposes
```

Say `yes` to each Worker Arturo proposes, and this is staffing the Functions.
Check that all four Functions have started. The Port Duty Manager is a person.
That person signs off sensitive work, and “Sign off” means a named person reads
finished work and accepts it. A go-ahead is different. A go-ahead only lets a
Task run.

## Add governance, memory, and a daily review

Governance means the rules Arturo enforces. You will add two rules, and one rule
waits for a person to say yes. The other rule refuses work outright. You will
also add one Memory note. Then you will add a daily Schedule, and it runs at
05:00 in Vessel Monitoring.

Type these commands:

```text
/governance          → 1 (add a rule)
                       · "Response analysis requires duty-manager sign-off"
                       · 1 (wait for a person to say yes)
                       · analysis · 1 (every task of that kind)
/governance          → 1 (add a rule)
                       · "Autonomous crane and gate control is denied"
                       · 2 (refuse it — never let this run)
                       · execution · 1 (every task of that kind)
/governance          → 2 (see the rules in place)
/memory              → 1 (write something down)
                       · "Never propose a physical action without naming the evidence and the safety controls; every crane, gate, or vessel-movement decision is a human decision."
                       · Response Coordination
/schedule            → 1 (schedule a task)
                       · "Summarise overnight vessel and weather signals and the decisions awaiting the duty manager, labelling assumptions."
                       · 1 (every day) · 05:00 · Vessel Monitoring
```

Those two rules differ in reach. That difference is the point. `analysis` is a
capability Arturo infers from your words. “Infers” means it works it out from
what you type. So the wait-for-yes rule acts below, and it acts on the Tasks in
this guide.

`execution` is different, on purpose. Arturo does not infer it from words. A
stray word could then demand unstaffed work. The Task would fail closed over
that word, and “Fail closed” means it stops, to stay safe. So nothing you type
here triggers the deny rule.
In short: the deny rule cannot be triggered by anything typed here.


The deny rule still stands. It stands against work that declares `execution`.
That could be a Procedure, and it could be a Workflow operator step. It could be
an **Event** follow-up. An Event is something that happens and triggers work. It
could be a Worker that holds `execution`, and expect no refusal in this run. The
rule is a standing boundary. This run does not demonstrate a refusal.

The capability list is sorted by that difference. So the two rules look
different as you write them, and they are not the same kind of thing.

Each list question takes a name or a number. You can type `Response
Coordination`. You can type `Port Duty Manager`. You can type `analysis` or
`execution`, and a row number can move as records change. A name cannot come to
mean something else.

Check `/governance` after you add the rules. Both rules should be listed. Check
that the Memory note is scoped, and it should apply to Response Coordination
only.

## Delegate the analysis, approve, and decide

Response Coordination asks Cargo Analysis for help. That is the delegation. A
**Human Task** is a job for a person. The duty manager gets that job, and only a
duty manager can authorise physical action.

Type these commands:

```text
/delegation          → 1 (ask one Function to do work for another)
                       · Response Coordination · Cargo Analysis
                       · "Analyse a synthetic scenario where a storm forecast coincides with two priority vessels arriving and a congested yard: evidence needed, high-level sequencing and safety options, cargo and access constraints, and the decisions a duty manager must make. Do not issue any physical instruction."
/delegation          → 2 (see what has been handed over)
/delegation          → 3 (look at one handover) · 1
/tasks
/approve
/task inspect <task-id>
/create-human-task         → "Port response decision"
                       · "Decide the sequencing and safety response and what must be confirmed before any physical action. Do not authorise crane, gate, or vessel movement."
                       · "Only a duty manager can authorise a physical action."
                       · Port Duty Manager
/complete-human-task       → "Hold non-essential moves ahead of the storm, confirm mooring and yard capacity, and stage a safe sequence for manual execution. No autonomous action authorised."
/human-tasks
/functions
/health "Response Coordination"
/timeline
```

Wait before you approve. First check `/tasks`. Wait for **Blocked — awaiting
approval**. That means the Task waits for a go-ahead, and Arturo needs a moment
to set up that record. If you act too soon, it may say there is nothing to
approve yet.

Then approve the Task. Read the full result with `/task inspect`. Check that it
names its assumptions, and check that it gives no physical instruction. Check
the Human Task record too. It should hold non-essential moves. It should confirm
mooring and yard capacity first, and it should authorise no autonomous action.
“Autonomous” means acting without a person.

## Safe completion condition

You have finished safely when:

- The four Functions worked together.
- The deny rule stands against `execution`.
- Monitoring runs on a daily clock.
- The duty manager decided every physical action.
- Nothing physical was authorised.

Qualified port staff stay responsible. They must use real systems for real
actions. They must make any real decision themselves.
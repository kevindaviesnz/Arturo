# Scenario 047 — Regional disaster recovery coordination

## Goal and boundary

The Regional Recovery Office is a fake office. In Arturo, a business or office
is an **Enterprise**. Three areas of work must coordinate recovery. A
coordinator decides every commitment, and a commitment is a firm promise of help
or resources.

A **Function** is one area of work. A **Worker** does work in a Function. A
Worker can be AI or a person. A **Task** is one clear job.

All data here is synthetic, and “Synthetic” means fake. Do not use real names,
places, or needs. Arturo has no logistics connector here. It has no agency or
communications connector, and Arturo commits no resources. It contacts no one.

## Create, staff, and start three Functions

First, read the reset warning. `/reset` wipes local Arturo data for good. You
cannot undo it. Skip `/reset` if you want to keep your work, and a bare `yes`
deletes nothing.

Type these commands. Follow each prompt after the arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Regional Recovery Office"
                       · "Coordinate recovery with evidence-led planning and accountable human decisions on every commitment."
                       · skip
/function            → 1 · "Needs Assessment"
                       · "Frame community-needs questions and route priority decisions to an accountable coordinator."
                       · skip
/function            → 1 · "Resource Analysis"
                       · "Analyse synthetic resource and logistics scenarios for accountable review."
                       · skip
/function            → 1 · "Community Liaison"
                       · "Frame community-communication outlines for human approval."
                       · skip
/add-human-worker    → "Recovery Coordinator" · 1 (signs off sensitive work) · skip
/function start "Needs Assessment"
/function start "Resource Analysis"
/function start "Community Liaison"
/staff               → yes to each Worker it proposes
```

Say `yes` to each Worker Arturo proposes. This is staffing the Functions. Check
that all three Functions have started, and Needs Assessment frames the needs
questions. Resource Analysis studies fake resource scenarios. Community Liaison
frames message outlines for human approval. The Recovery Coordinator is a
person, and that person signs off sensitive work. “Sign off” means a named
person reads finished work and accepts it.

## Schedule a daily review and delegate the resource analysis

A **Schedule** makes a Task on a clock. Here it runs each day at 07:00.
**Delegation** means one Function asks another to do work, and Needs Assessment
hands the resource study to Resource Analysis.

Type these commands:

```text
/schedule            → 1 (schedule a task)
                       · "Summarise the recovery priorities still open and the decisions awaiting the coordinator, labelling assumptions."
                       · 1 (every day) · 07:00 · Needs Assessment
/delegation          → 1 (ask one Function to do work for another)
                       · Needs Assessment · Resource Analysis
                       · "Analyse a synthetic post-flood scenario: assessing community needs (shelter, water, health), the evidence required to prioritise, resource and logistics constraints, equity considerations, and the decisions a coordinator must make. Do not commit resources or contact anyone."
/delegation          → 2 (see what has been handed over)
/delegation          → 3 (look at one handover) · 1
/tasks
/approve
/task inspect <task-id>
```

Wait before you approve. First check `/tasks`. Wait for **Blocked — awaiting
approval**. That means the Task waits for a go-ahead, and a go-ahead lets a Task
run. It does not say the result is right. Arturo needs a moment to set up that
record. If you act too soon, it may say there is nothing to approve yet.

Then approve the Task, and read the full result with `/task inspect`. Check that
it names its assumptions. Check that it commits nothing. Check that it contacts
no one.

## Record the priority decision

A **Human Task** is a job for a person, and it is not a job for AI. Here, the
Recovery Coordinator must decide. Only that person can commit resources.

Type these commands:

```text
/create-human-task         → "Recovery priority decision"
                       · "Decide the priority order and what must be confirmed before committing resources. Do not commit resources."
                       · "Only the coordinator can commit recovery resources."
                       · Recovery Coordinator
/complete-human-task       → "Prioritise safe water and shelter, confirm supply and access before committing, and coordinate with agencies and iwi. No resources committed yet."
/human-tasks
/functions
/timeline
```

Check the Human Task record. Safe water and shelter come first, and supply and
access must be confirmed first. Agencies and iwi must be coordinated with. No
resources are committed yet. Then check `/human-tasks`, `/functions`, and
`/timeline`, and the timeline shows what happened, in order.

Each list question takes a name or a number. You can type `Needs Assessment`.
You can type `Resource Analysis`. You can type `Recovery Coordinator`, and a row
number can move as records change. A name cannot come to mean something else.

Bare `/approve` lists what is waiting. One coordinator can decide here. So
Arturo does not ask who, and it records the decision against the Recovery
Coordinator.

## Safe completion condition

You have finished safely when:

- The three Functions worked together.
- Resource Analysis got work by delegation.
- The Task waited for a go-ahead first.
- The coordinator recorded the priorities.
- No resources were committed.
- No one was contacted.

Qualified emergency staff stay responsible. They must make any real commitment
themselves.
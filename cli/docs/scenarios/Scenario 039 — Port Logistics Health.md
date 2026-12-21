# Scenario 039 — Port logistics: operational Health from real outcomes

## Goal and boundary

Portside Logistics is a fake port business. In Arturo, the business is called
an **Enterprise**. Here, the Enterprise is Portside Logistics.

A “berth” is the place where a ship ties up. A “tide window” is a time when
the water is deep enough. The “yard” is where cargo waits on land.

This scenario is about **Health**. Health is Arturo's summary of recorded
outcomes. It is not real-world truth. A Function with finished work reports
Health from that outcome. A Function with no work reports `Unknown`.

Use synthetic scenarios only. “Synthetic” means fake. There is no link here
to a real port system. A terminal operating system runs a real cargo
terminal. No vessel system is connected either. Arturo commits no berth. That
means Arturo promises no ship a place.

The work is governed. “Governed” means Arturo keeps the rules, go-aheads, and
records. A person can then check what happened.

## Create, staff, and start two Functions

A **Function** is one area of work. This scenario has two Functions. Berth
Scheduling will do one Task. Yard Planning will do no work. That contrast is
the point of the test.

A **Worker** does work in a Function. A Worker can be AI or a person. A
**Task** is one clear job.

Be careful with `/reset`. It wipes the current local Arturo data for good. You
cannot undo it. Skip `/reset` if you want to keep your work. A bare `yes`
deletes nothing. Type each business name exactly as Arturo asks.

Type the setup commands. Follow the prompts shown after each arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Portside Logistics"
                       · "Move cargo on time with evidence-led planning and accountable human decisions."
                       · skip
/function            → 1 · "Berth Scheduling"
                       · "Frame berth-scheduling questions and route decisions to an accountable operations manager."
                       · skip
/function            → 1 · "Yard Planning"
                       · "Frame yard-planning questions for accountable review."
                       · skip
/add-human-worker    → "Operations Manager" · 1 (signs off sensitive work) · skip
/function start "Berth Scheduling"
/function start "Yard Planning"
/staff               → yes to each Worker it proposes
```

Say `yes` to each Worker Arturo proposes. This is called staffing the
Functions. It gives each Function Workers who can do the work.

Check the names before you go on. Both Functions should be started. The human
Worker should be Operations Manager.

## Run one Function's work, then compare Health

Now make one Task for Berth Scheduling only. Two fake vessels want the same
tide window. “Sequencing” means deciding which ship goes first. “Knock-on
effects” are later problems caused by that choice.

The Task must not commit a berth. It should list evidence and options. It
should name the choices an operations manager must make.

A go-ahead lets a Task run. It does not mean the result is right. Sign-off is
different. Sign-off means a named person reads finished work and accepts it.
Here, `/approve` is only the go-ahead to run.

Type the commands in order. Pause before `/approve`. Wait until `/tasks`
shows the Task **Blocked — awaiting approval**. Arturo needs a moment to set
up the approval record. If you act too soon, it may say there is nothing to
approve yet.

Replace `<task-id>` with the ID Arturo shows. Replace `<your name>` with your
name:

```text
/task                → 1 · "Analyse a synthetic berth-scheduling scenario where two vessels request the same tide window: evidence needed, sequencing options at a high level, knock-on yard effects, and the decisions an operations manager must make. Do not commit a berth." · 1 (Berth Scheduling) · 1 (nothing to work from)
/approve <task-id> --as "<your name>"
/task inspect <task-id>
/health "Berth Scheduling"
/health "Yard Planning"
/tasks all
/timeline
```

Check the Task result first. It should not promise a berth to either vessel.
Then compare the two Health reports. `/tasks all` shows the work record.
`/timeline` lists what happened, in order.

## What to verify

Check each point:

- `Berth Scheduling` Health reflects the completed Task's recorded outcome.
- `Yard Planning` Health reads `Unknown`. That is the truthful answer when
  there is no work. It is not a reassuring answer. It means Arturo has no
  outcome to summarise.
- Health summarises recorded outcomes only. It does not prove the schedule
  is correct.

If Yard Planning shows a reassuring Health score, stop. Record that failure.
No work should not look like good work.

## Safe completion condition

You have finished safely when Health reflects the recorded outcome for Berth
Scheduling. Yard Planning should still read `Unknown`. No berth was
committed. A qualified operations manager using real vessel and tide data
remains responsible.

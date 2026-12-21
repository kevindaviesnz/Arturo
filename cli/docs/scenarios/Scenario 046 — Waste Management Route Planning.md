# Scenario 046 — Waste management route planning

## Goal and boundary

Greenline Waste is a fake waste business. In Arturo, a business is an
**Enterprise**. One route may now have too much work. The team must frame that
problem first, and an operations lead decides any route change.

A **Function** is one area of work. This guide uses two Functions. A **Worker**
does work in a Function. A Worker can be AI or a person, and a **Task** is one
clear job.

All data here is synthetic. “Synthetic” means fake. Do not use real route, crew,
or customer data. Arturo has no fleet connector here, and it has no routing or
telematics connector either. “Telematics” means live vehicle data. Arturo
commits no route change. It changes no real route.

## Create, staff, and start two Functions

First, read the reset warning. `/reset` wipes local Arturo data for good, and
you cannot undo it. Skip `/reset` if you want to keep your work. A bare `yes`
deletes nothing.

Type these commands. Follow each prompt after the arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Greenline Waste"
                       · "Collect efficiently with evidence-led planning and accountable human decisions on every route change."
                       · skip
/function            → 1 · "Route Planning"
                       · "Frame route-planning questions and route change decisions to an accountable operations lead."
                       · skip
/function            → 1 · "Demand Analysis"
                       · "Analyse synthetic collection-demand scenarios for accountable review."
                       · skip
/add-human-worker    → "Operations Lead" · 1 (signs off sensitive work) · skip
/function start "Route Planning"
/function start "Demand Analysis"
/staff               → yes to each Worker it proposes
```

Say `yes` to each Worker Arturo proposes, and this is staffing the Functions. It
gives each Function Workers for its Tasks. Check that both Functions have
started. Route Planning frames the route questions, and Demand Analysis studies
the fake demand. The Operations Lead is a person. That person signs off
sensitive work. “Sign off” means a named person reads finished work and accepts
it.

## Schedule a review and delegate the demand analysis

A **Schedule** makes a Task on a clock, and here it runs each Monday. It runs at
06:00. **Delegation** means one Function asks another to do work. Route Planning
hands the demand study to Demand Analysis, and the first Function still owns the
question. The second Function does the study.

Type these commands:

```text
/schedule            → 1 (schedule a task)
                       · "List the routes under pressure this week and the changes awaiting an operations decision, labelling assumptions."
                       · 2 (once a week) · monday · 06:00 · Route Planning
/delegation          → 1 (ask one Function to do work for another)
                       · Route Planning · Demand Analysis
                       · "Analyse a synthetic scenario where a growing suburb pushes one collection route over capacity: evidence needed, high-level rebalancing options, service and cost trade-offs, and the decisions an operations lead must make. Do not commit a route change."
/delegation          → 2 (see what has been handed over)
/delegation          → 3 (look at one handover) · 1
/tasks
/approve
/task inspect <task-id>
```

Wait before you approve. First check `/tasks`. Wait for **Blocked — awaiting
approval**, and that means the Task waits for a go-ahead. A go-ahead lets a Task
run. It does not say the result is right. Arturo needs a moment to set up that
record, and if you act too soon, it may say there is nothing to approve yet.

Then approve the Task. Read the full result with `/task inspect`. Check that it
names its assumptions. Check that it commits no route change.

A weekly Schedule asks which day, and so you cannot leave the day unsaid. The
switch form took `--every weekly`. Arturo refused that form. It said to use
daily or a weekday, and a menu does not let you write that error.

Each list question takes a name or a number. You can type `monday`. You can type
`Route Planning`. You can type `Demand Analysis`, and you can type `Operations
Lead`. Names stay clear if row numbers move.

## Record the route-change decision

A **Human Task** is a job for a person. It is not a job for AI. Here, the
Operations Lead must decide, and only that person can commit a route change.

Type these commands:

```text
/create-human-task         → "Route change decision"
                       · "Decide whether a route change proceeds and what must be confirmed first. Do not commit a change."
                       · "Only the operations lead can commit a route change."
                       · Operations Lead
/complete-human-task       → "Trial a split on the affected route after confirming crew, vehicle, and cost limits; review service impact before making it permanent. No change committed."
/human-tasks
/timeline
```

Check the Human Task record. It should name the trial split. It should name
crew, vehicle, and cost checks first. It should say no change is committed, and
then check `/human-tasks` and `/timeline`. The timeline is the record of what
happened, in order.

## Safe completion condition

You have finished safely when:

- Demand Analysis got the work by delegation.
- The Task waited for a go-ahead first.
- The Operations Lead recorded the route decision.
- No route change was committed.

A real operations team stays responsible. It must use real fleet and demand
data. It must make any real route change itself.
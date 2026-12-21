# Scenario 033 — Aviation maintenance planning

## Goal and boundary

Skyline Maintenance is a fake aircraft repair business. In Arturo, the
business is called an **Enterprise**. Here, it is Skyline Maintenance.

Aviation means flying and aircraft. Maintenance means checking and fixing
aircraft. This guide looks at reliability trends. Reliability means how
often parts keep working. A trend is a pattern over time.

The work goes to a licensed engineer. “Licensed” means officially allowed
to do that work. The engineer signs off every airworthiness decision.
Airworthiness means an aircraft is safe and legal to fly.

Use synthetic data only. “Synthetic” means fake. This is a sandbox: a safe
practice copy. Do not link a real maintenance system. Do not link a real
reliability database. Do not link real manuals.

Arturo states no maintenance action here. It does not say what to fix. It
clears nothing for flight. “Clears” means gives formal permission to fly.

The Licensed Engineer is the **principal** here. That means the engineer is
in charge. The work is governed, which means Arturo keeps the approval and
check records.

## Create, staff, and start two Functions

A **Function** is one area of work. This guide makes two Functions. One
plans maintenance. The other analyses reliability.

A **Worker** does work in a Function and can be AI or a person, and a
**Task** is one clear job.

Type these commands. Follow the prompts after each arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Skyline Maintenance"
                       · "Plan maintenance so a licensed engineer signs off every airworthiness decision."
                       · skip
/function            → 1 · "Maintenance Planning"
                       · "Frame maintenance-planning questions and route airworthiness decisions to a licensed engineer."
                       · skip
/function            → 1 · "Reliability Analysis"
                       · "Analyse synthetic reliability trends for accountable review."
                       · skip
/add-human-worker    → "Licensed Engineer" · 1 (signs off sensitive work) · skip
/function start "Maintenance Planning"
/function start "Reliability Analysis"
/staff               → yes to each Worker it proposes
```

Be careful with `/reset`. It wipes the current local Arturo data for good, and you
cannot undo it, so skip `/reset` if you want to keep your work; a bare
`yes` deletes nothing.

Say `yes` to each Worker Arturo proposes; this is called staffing, and it
gives each Function Workers who can do Tasks. Check that both Functions have
started.

## Add governance and delegate the analysis

Governance means the rules that control work. Delegation means one Function
asks another to do work. Here, Maintenance Planning asks Reliability
Analysis. The asking Function still must answer for the request.

Type these commands:

```text
/governance policy add "Airworthiness analysis requires engineer sign-off" --effect require-approval --capability "analysis"
/delegation request "Analyse a synthetic reliability trend where a component shows rising unscheduled removals: evidence needed, possible causes at a high level, the manuals and data an engineer must consult, and the decisions a licensed engineer must make. Do not specify a maintenance action or clear anything for flight." --from "Maintenance Planning" --to "Reliability Analysis"
/delegation list
/delegation inspect <delegation-id>
/approve <task-id> --as "<your name>"
/task inspect <task-id>
```

The rule needs a go-ahead for analysis. Analysis means studying a problem.
A go-ahead lets a Task run. It does not mean the result is right. It is not
sign-off. Sign-off comes later. A named person reads the finished result
and accepts it.

The fake problem is rising unscheduled removals. A component is one part of
the aircraft. An unscheduled removal means staff took it out early. It was
not planned work. Rising removals can be a warning sign.

Wait before you approve the Task. First check `/tasks`. Wait until it says
**Blocked — awaiting approval**. Only then approve it.

Arturo needs a moment to set up the approval record, so if you act too
soon it may say there is nothing to approve yet.

Read the full result with `/task inspect <task-id>`. Check the evidence it
names. Check the manuals and data it names. Check that it states no fix.
Check that it clears nothing for flight.

## Record the airworthiness decision

Now record a **Human Task**. A Human Task is a job for a person, not AI.
Here, the Licensed Engineer decides what to verify first.

Type these commands:

```text
/create-human-task "Airworthiness decision" "Decide what the licensed engineer must verify before any maintenance action, and what data and manuals are required. Do not clear anything for flight."
/complete-human-task <human-task-id> "Investigate against the maintenance manual and reliability data; no component may be cleared for flight until a licensed engineer signs the record. Planning only." --as "Licensed Engineer"
/human-task <human-task-id>
/timeline
```

The decision says to check the maintenance manual. It says to check the
reliability data. No part may be cleared for flight yet. A licensed
engineer must sign the record first. This is planning only.

Check `/timeline` at the end. It should show the work and decision in
order.

## Safe completion condition

You have finished safely when the analysis was delegated and gated. A
licensed engineer must record the airworthiness decision. Nothing is
cleared for flight.

A licensed engineer remains responsible. They must use the manuals. They
must use real data. They own every airworthiness decision.

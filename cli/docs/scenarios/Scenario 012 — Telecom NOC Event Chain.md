# Scenario 012 — Telecom NOC: one completed analysis triggers the next stage

## Goal and boundary

Meridian Telecom NOC is a fake network team. In Arturo, the business is
called an **Enterprise**. Here, the Enterprise is Meridian Telecom NOC.

Telecom means phone and internet networks. NOC means Network Operations
Centre. That is the team that watches the network. A fault is a problem in
the network.

The team wants a clear hand-off. First, a fault analysis Task ends. Then
Arturo posts a note for the change team. That note is called an **Event**.
An Event says that something happened. Other work can watch for it. Here,
the Event says `Fault analysed`.

The hand-off is deterministic. That means Arturo follows a fixed rule. The
same finished Task gives the same Event. The AI model does not choose to
post it. The model cannot post the Event itself.

Use synthetic scenarios only. “Synthetic” means fake. This is a sandbox: a
safe practice copy. Do not link a real network management system. Do not
link a real change system.

Arturo issues no network change here. It does not reroute traffic. It does
not change settings. A person still decides any real change.

The Shift Lead is the **principal** here. That means the lead is in charge
for that shift. The work is governed. That means Arturo keeps the approval
and check records.

## Create, staff, and start two Functions

A **Function** is one area of work. This guide makes two Functions. One
analyses faults. The other coordinates changes. “Coordinates” means it
plans who does what, and when.

A **Worker** does work in a Function and can be AI or a person, and a
**Task** is one clear job.

Type these commands. Follow the prompts after each arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Meridian Telecom NOC"
                       · "Keep the network up with evidence-led analysis and accountable human control of every change."
                       · skip
/function            → 1 · "Fault Analysis"
                       · "Analyse synthetic network faults and prepare an accountable recommendation."
                       · skip
/function            → 1 · "Change Coordination"
                       · "Prepare change options once a fault is analysed, for human approval."
                       · skip
/add-human-worker    → "Shift Lead" · 1 (signs off sensitive work) · skip
/function start "Fault Analysis"
/function start "Change Coordination"
/staff               → yes to each Worker it proposes
```

Be careful with `/reset`. It wipes the current local Arturo data for good, and you
cannot undo it, so skip `/reset` if you want to keep your work; a bare
`yes` deletes nothing.

Say `yes` to each Worker Arturo proposes; this is called staffing, and it
gives each Function Workers who can do Tasks. Check that both Functions have
started.

## Add a deterministic event rule

Now add the fixed rule. Type the commands:

```text
/event rule add --when task.completed --job "Fault Analysis" --publish "Fault analysed"
/event rule list
```

The rule watches for one thing. It watches for a finished Task. The Task
must be in Fault Analysis. Then Arturo posts `Fault analysed`.

Check the rule list. It should show that rule. Arturo applies the rule once
for each finished Task that fits. It does not apply the rule again and
again for the same Task.

## Run the analysis and see the Event

Now make the analysis Task. Type the commands:

```text
/task                → 1 · "Analyse a synthetic scenario where a regional link shows rising packet loss during peak hours: evidence needed, likely causes at a high level, customer-impact questions, and the change decisions a shift lead must make. Do not issue a network change." · 1 (Fault Analysis) · 1 (nothing to work from)
/approve <task-id> --as "<your name>"
/task inspect <task-id>
/events
/timeline
```

The fake problem is rising packet loss. Data travels in small packets. Loss
means some packets do not arrive. Peak hours are the busiest times. A link
is a connection that carries data. A regional link serves one area.

Wait before you approve the Task. First check `/tasks`. Wait until it says
**Blocked — awaiting approval**. Only then approve it.

Arturo needs a moment to set up the approval record, so if you act too
soon it may say there is nothing to approve yet.

Approval is a go-ahead that lets the Task run, but it does not mean the
result is right; sign-off comes later, when a named person reads the
finished result and accepts it.

Read the full result with `/task inspect <task-id>`. Check the evidence it
names. Check the customer-impact questions. Check that it issues no change.

When the Task ends, check `/events`. It should show the new Event. The Event
should say `Fault analysed`. Then check `/timeline`. It should show the
steps in order.

Change Coordination watches Events. It may make its own work. It may make
no work. That depends on what it judges is needed. Do not treat new work
as approval for a change.


## Event variants (from old Scenarios 007 and 028)

- A fixed rule, not the model, publishes the next Event when a Task completes.
- An Event may create no Task. Record that outcome instead of forcing work.

## Safe completion condition

You have finished safely when:

- the fake analysis Task has finished;
- Arturo posted one `Fault analysed` Event by the fixed rule; and
- a person still owns the change decision.

No network change was issued. Qualified engineers remain responsible.

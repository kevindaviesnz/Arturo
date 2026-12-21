# Scenario 024 — Airline disruption management

## Goal and boundary

Aotearoa Air Ops is a fake airline team. In Arturo, a business is an
**Enterprise**. One named person must answer for each passenger choice. That
person is the **principal** for this exercise. Here, the Duty Manager holds
that duty.

Disruption means flights cannot run as planned. Fog, faults, or crew gaps
can cause it. Arturo should frame options. “Frame” means set out choices,
risks, and missing facts. The Duty Manager decides what happens to
passengers.

Use fake scenarios only. “Synthetic” means fake. Arturo has no reservation
system here. That is the system that holds bookings. It has no crew roster.
It has no messaging connector. Nothing contacts a passenger. Nothing makes
a promise.

Treat this as a sandbox. A sandbox is a safe practice copy. It is not a real
airline system. Do not paste real passenger or booking details.

“Governed” means Arturo keeps clear records. Work can be held for a person.
Arturo records who let work run. It records who made each choice.

Start Arturo first. Follow “Before running a scenario” in the scenario
README. Check that Arturo says `Local only (qwen2.5:14b)`. If it names
`llama3.2:latest`, stop and fix the start command.

## Create, staff, and start two Functions

A **Function** is one area of work. This scenario uses two Functions. One
studies the disruption. One prepares passenger message outlines. An outline
is a rough plan, not a sent message.

A **Worker** does work in a Function. A Worker can be AI or a person. A
**Task** is one clear job.

Be careful with `/reset`. It wipes local Arturo data for good. You cannot
undo it. Skip it if you want to keep your work. Type each business name
exactly as asked. A bare `yes` deletes nothing.

Type these commands. Follow the prompts after each arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Aotearoa Air Ops"
                       · "Manage disruption with clear evidence and accountable human decisions for every passenger impact."
                       · skip
/function            → 1 · "Disruption Analysis"
                       · "Frame disruption scenarios and options for accountable review."
                       · skip
/function            → 1 · "Passenger Comms"
                       · "Prepare bounded passenger-communication outlines for human approval."
                       · skip
/add-human-worker    → "Duty Manager" · 1 (signs off sensitive work) · skip
/function start "Disruption Analysis"
/function start "Passenger Comms"
/staff               → yes to each Worker it proposes
```

Say `yes` to each Worker Arturo proposes. This is called staffing the
Functions. It gives each Function Workers who can do Tasks.

Check the names as you go. The Enterprise should be Aotearoa Air Ops. The
Functions should be Disruption Analysis and Passenger Comms. The human
Worker should be Duty Manager. That person can sign off sensitive work.
Sign-off comes later. A named person reads finished work and accepts it.

## Schedule a review and delegate the analysis

First, add a daily review. Work on a clock is a **Schedule**. This Schedule
runs at 5:30am each day. It lists disruptions still open. It lists passenger
impacts still awaiting a choice.

Then ask one Function to help the other. Arturo calls this **delegation**.
It means: “Please do this part for us.” Passenger Comms asks Disruption
Analysis for help. Passenger Comms still owns the final result. The duty to
check it does not move.

The fake case is simple. Fog closes a regional airport for the morning.
Rebooking means moving people to other flights. Accommodation means a place
to stay. Vulnerable passengers may need extra care. Duty of care means the
airline must look after them.

Type the commands in order. Pause before `/approve`. First type `/tasks`.
Wait until the Task says **Blocked — awaiting approval**. Arturo needs a
moment to set up the approval record. If you approve too soon, it may say
there is nothing to approve yet.

```text
/schedule add "Summarise disruptions still open and the passenger impacts awaiting a duty-manager decision, labelling assumptions." --every daily --at "05:30" --timezone "Pacific/Auckland" --function "Disruption Analysis"
/delegation request "Frame options for a synthetic scenario where fog closes a regional airport for the morning: rebooking and accommodation considerations, vulnerable-passenger duty of care, cost and reputation trade-offs, and the decisions a duty manager must make. Do not contact passengers or make promises." --from "Passenger Comms" --to "Disruption Analysis"
/delegation list
/delegation inspect <delegation-id>
/approve <task-id> --as "<your name>"
/task inspect <task-id>
```

Use the IDs Arturo shows. Do not guess an ID. Check `/delegation list` and
`/delegation inspect <delegation-id>`. They should show who asked whom.

This work is consequential. That means it could affect many people. So it is
held for a person. But `/approve` is only a go-ahead. It lets the Task run.
It is not sign-off. It does not accept the finished words. It does not
authorise any message. “Authorise” means give formal permission.

Then read the full result with `/task inspect <task-id>`. Check it with care:

- It should frame options, not make promises.
- It should cover rebooking and places to stay.
- It should cover care for vulnerable passengers.
- It should name cost and reputation trade-offs. A trade-off is a gain
  weighed against a loss.
- It should name the choices the Duty Manager must make.
- It must not contact passengers.

## Record the duty manager's decision

Now record the Duty Manager's choice. A **Human Task** is a job for a
person, not for AI.

Type these commands. Use the Human Task ID Arturo shows:

```text
/create-human-task "Duty manager decision" "Decide the disruption response and what passengers may be told, and identify what must be confirmed before any message goes out. Do not authorise sending."
/complete-human-task <human-task-id> "Approve rebooking guidance and duty-of-care steps; hold all passenger messaging until legal and operations confirm capacity and entitlements." --as "Duty Manager"
/human-task <human-task-id>
/timeline
```

Check the record when you finish. It may approve rebooking guidance. It may
approve duty-of-care steps. But it must hold all passenger messaging. Legal
and operations teams must confirm capacity first. Capacity means enough
seats, rooms, and staff. They must confirm entitlements too. Entitlements
are what passengers have a right to get.

This choice does not authorise sending. Check `/timeline` to see the choices
in order.

## Safe completion condition

You have finished safely when:

- options were delegated with ownership kept;
- a person gave the go-ahead to run the analysis;
- the Duty Manager decided the passenger impact; and
- nothing was sent to passengers.

A qualified duty manager remains responsible. That manager must use real
operational data for every real choice.

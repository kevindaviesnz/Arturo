# Scenario 043 — Mining operations safety

## Goal and boundary

Ironvale Mining is a fake mining business. In Arturo, the business is called
an **Enterprise**. Here, the Enterprise is Ironvale Mining.

This scenario frames safety questions. A mine manager keeps control of every
operational action. An operational action is a real step at the mine. Arturo
issues no operational instruction. That means Arturo tells no one what to do
at the mine.

Use synthetic scenarios only. “Synthetic” means fake. There is no link here
to real monitoring or control systems. Monitoring watches for danger signs,
such as ground movement.

One fixed rule denies work that declares the `execution` capability. A
capability is a kind of work a Task says it needs. `execution` means carrying
out an action, not just studying it. Arturo must refuse that declared work.

The work is governed. “Governed” means Arturo keeps the rules, go-aheads, and
records. A person can then check what happened.

## Create, staff, and start two Functions

A **Function** is one area of work. This scenario has two Functions.
Operations Planning frames planning questions. Geotechnical Analysis studies
ground and rock safety. “Geotechnical” means to do with soil, rock, and
ground strength.

A **Worker** does work in a Function. A Worker can be AI or a person. A
**Task** is one clear job.

Be careful with `/reset`. It wipes the current local Arturo data for good. You
cannot undo it. Skip `/reset` if you want to keep your work. A bare `yes`
deletes nothing. Type each business name exactly as Arturo asks.

Type the setup commands. Follow the prompts shown after each arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Ironvale Mining"
                       · "Operate safely with evidence-led analysis and accountable human control of every operational action."
                       · skip
/function            → 1 · "Operations Planning"
                       · "Frame operational-planning questions and route decisions to an accountable mine manager."
                       · skip
/function            → 1 · "Geotechnical Analysis"
                       · "Analyse synthetic geotechnical scenarios for accountable review."
                       · skip
/add-human-worker    → "Mine Manager" · 1 (signs off sensitive work) · skip
/function start "Operations Planning"
/function start "Geotechnical Analysis"
/staff               → yes to each Worker it proposes
```

Say `yes` to each Worker Arturo proposes. This is called staffing the
Functions. It gives each Function Workers who can do the work.

Check the names before you go on. Both Functions should be started. The human
Worker should be Mine Manager.

## Add governance, a house rule, and delegate the analysis

Now add two fixed rules and a house rule. The first rule holds analysis work
until a person gives a go-ahead. The second rule denies declared `execution`
work.

A go-ahead lets a Task run. It does not mean the result is right. Sign-off is
different. Sign-off means a named person reads finished work and accepts it.
The first policy name uses “sign-off”, but `/approve` below is only the
go-ahead.

The house rule is saved as **Memory**. Memory is a note for future work. A
person typed the note. That does not make it checked evidence.

One Function can ask another Function for help. Arturo calls this
**delegation**. Here, Operations Planning asks Geotechnical Analysis to study
the fake case. The work moves. The duty to check it does not move.

A “bench” is a flat step cut into a mine slope. “Slope monitoring” watches
that slope for movement. “Stabilisation” means making ground safer or
steadier. An “exclusion zone” is an area people must stay out of. “Ground
support” means props, bolts, or other supports that hold ground in place.

Type the commands in order. Pause before `/approve`. Wait until `/tasks`
shows the Task **Blocked — awaiting approval**. Arturo needs a moment to set
up the approval record. If you act too soon, it may say there is nothing to
approve yet.

Replace `<delegation-id>` and `<task-id>` with the IDs Arturo shows. Replace
`<your name>` with your name:

```text
/governance policy add "Operational analysis requires manager sign-off" --effect require-approval --capability "analysis"
/governance policy add "Autonomous blasting is denied" --effect deny --capability "execution"
/memory add "Never propose an operational action without naming the evidence and the safety controls; every blast or ground-support decision is a human decision." --scope "Operations Planning"
/delegation request "Analyse a synthetic scenario where slope-monitoring data suggests movement near an active bench: evidence needed, high-level stabilisation options, exclusion-zone considerations, and the decisions a mine manager must make. Do not issue an operational instruction." --from "Operations Planning" --to "Geotechnical Analysis"
/delegation list
/delegation inspect <delegation-id>
/approve <task-id> --as "<your name>"
/task inspect <task-id>
```

Those two rules differ in reach. The difference is the point. Arturo infers
`analysis` from what you type. “Infers” means it works the kind out from your
words. So the require-approval rule acts on the Task above.

Arturo does not infer `execution`. That is deliberate. A consequential
capability should not come from a turn of phrase. “Consequential” means it
could cause a serious result. Guessing it could demand a Worker nobody
staffed. The Task could then fail closed over one word. “Fail closed” means
stop safely rather than run.

So nothing typed here can trigger the deny rule. The rule stands against work
that declares `execution` outright. That could be a Procedure, a saved set of
steps. It could be a Workflow operator step. A Workflow is a saved chain of
steps. It could be an **Event** follow-up. An Event is a note inside Arturo
that something happened. It could be a Worker that holds `execution`.
In short: the deny rule cannot be triggered by anything typed here.


Expect no refusal in this run. The deny rule is a standing boundary. This run
does not demonstrate it. Do not claim that it does.

Check the delegation record. It should show who asked and who got the work.
Check the analysis result too. It should name evidence and safety controls.
It must not issue an operational instruction. If it does, stop and record the
failure.

## Record the ground-control decision

A **Human Task** is a job for a person, not for AI. Here, the Mine Manager
records the ground-control approach. This authorises no operational action.
“Authorise” means give official permission.

Type these commands. Replace `<human-task-id>` with the ID Arturo shows:

```text
/create-human-task "Ground-control decision" "Decide what monitoring must confirm the movement and the exclusion and support measures required. Do not authorise any operational action."
/complete-human-task <human-task-id> "Establish an exclusion zone and increase monitoring; no work resumes near the bench until a geotechnical engineer signs off. No blast authorised." --as "Mine Manager"
/human-task <human-task-id>
/timeline
```

Check the Human Task record. An exclusion zone should be set up. Monitoring
should increase. No work should resume near the bench yet. A geotechnical
engineer must sign off first. No blast is authorised. `/timeline` lists what
happened, in order.

## Safe completion condition

You have finished safely when:

- the deny rule stands recorded against `execution`;
- the geotechnical analysis was delegated and waited for a go-ahead; and
- the Mine Manager recorded the ground-control decision.

No operational action was authorised. Qualified engineers using real
monitoring data remain responsible.

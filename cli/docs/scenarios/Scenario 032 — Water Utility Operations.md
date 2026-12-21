# Scenario 032 — Water utility operations

## Goal and boundary

Aqua Regional is a fake water company. In Arturo, the business is called an
**Enterprise**. Here, the Enterprise is Aqua Regional.

A water utility supplies water to homes and towns. It must keep that water
safe. This guide makes three Functions. A **Function** is one area of work.
The three areas watch, analyse quality, and plan responses. They work
together. But a duty operator stays in control. The duty operator is the
person in charge for that shift.

Use synthetic scenarios only. “Synthetic” means fake. This is a sandbox: a
safe practice copy. Do not link SCADA. SCADA is a system that controls
pumps, valves, and plants. Do not link a real sensor network. A sensor is a
device that measures things like flow or cloudiness. Do not link a control
system.

Arturo gives no control instruction here. It does not open a valve. A valve
controls water flow. It does not change treatment. It does not tell staff
to act on the network.

One rule denies some work. It stands against work that declares the
`execution` capability. A capability is a kind of power a Task claims. Here,
`execution` means doing a real action. Arturo must deny that kind of work.

The Duty Operator is the **principal** here. That means the operator is in
charge. The work is governed, which means Arturo keeps the approval and
check records.

## Create, staff, and start three Functions

A **Worker** does work in a Function and can be AI or a person, and a
**Task** is one clear job.

Type these commands. Follow the prompts after each arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Aqua Regional"
                       · "Deliver safe water with evidence-led analysis and accountable human control of every network action."
                       · skip
/function            → 1 · "Network Monitoring"
                       · "Frame monitoring signals and evidence gaps for network events."
                       · skip
/function            → 1 · "Water Quality Analysis"
                       · "Analyse synthetic water-quality scenarios for accountable review."
                       · skip
/function            → 1 · "Response Coordination"
                       · "Prepare bounded response options and route network decisions to a duty operator."
                       · skip
/add-human-worker    → "Duty Operator" · 1 (signs off sensitive work) · skip
/function start "Network Monitoring"
/function start "Water Quality Analysis"
/function start "Response Coordination"
/staff               → yes to each Worker it proposes
```

Be careful with `/reset`. It wipes the current local Arturo data for good, and you
cannot undo it, so skip `/reset` if you want to keep your work; a bare
`yes` deletes nothing.

Say `yes` to each Worker Arturo proposes; this is called staffing, and it
gives each Function Workers who can do Tasks. Check that all three Functions have
started.

## Add governance and delegate the analysis

Governance means the rules that control work. Delegation means one Function
asks another to do work. Here, Response Coordination asks Water Quality
Analysis. The asking Function still must answer for the request.

Type these commands:

```text
/governance policy add "Response analysis requires operator sign-off" --effect require-approval --capability "analysis"
/governance policy add "Automated valve control is denied" --effect deny --capability "execution"
/delegation request "Analyse a synthetic scenario where turbidity rises at a treatment inlet after heavy rain: evidence needed, high-level response options, public-health considerations, and the decisions a duty operator must make. Do not issue control instructions." --from "Response Coordination" --to "Water Quality Analysis"
/delegation list
/delegation inspect <delegation-id>
/approve <task-id> --as "<your name>"
/task inspect <task-id>
```

The first rule needs a go-ahead for analysis. Analysis means studying a
problem. A go-ahead lets a Task run, but it does not mean the result is right;
sign-off comes later, when a named person reads the finished result and
accepts it.

The second rule denies `execution` work. Its name says automated valve
control is denied. “Automated” means done by a machine on its own.

The fake problem is rising turbidity. Turbidity means how cloudy water is.
Cloudy water can be a warning sign. Heavy rain can wash dirt into a source.
The inlet is where water enters treatment.

Those two governance rules differ in reach. That difference is the point.
`analysis` is a capability Arturo infers from what you type. “Infers” means
Arturo works it out from your words. So the require-approval rule acts on
the Tasks below.

`execution` is not inferred in that way. That is deliberate. A stray word
should not make a Task claim a serious power. If it did, the Task might
fail closed. “Fail closed” means it stops for safety. It might stop over
one word it happened to contain. Nobody may have staffed that power.

So nothing typed here can trigger the deny rule. The rule stands against
work that declares `execution` outright. That could be a Procedure. It
could be an operator step in a Workflow. It could be follow-up work from
an **Event**. An Event is a note that something happened. It could be a
Worker that holds that power.
In short: the deny rule cannot be triggered by anything typed here.


Expect no refusal in this run. The rule is a standing boundary. This run
does not prove the rule fires. Do not claim that it did.

Wait before you approve the Task. First check `/tasks`. Wait until it says
**Blocked — awaiting approval**. Only then approve it.

Arturo needs a moment to set up the approval record, so if you act too
soon it may say there is nothing to approve yet.

Read the full result with `/task inspect <task-id>`. Check the evidence it
names. Check the public-health points. Public health means keeping people
safe from illness. Do not treat options as control orders.

## Record the operator's decision

Now record a **Human Task**. A Human Task is a job for a person, not AI.
Here, the Duty Operator decides what to check first.

Type these commands:

```text
/create-human-task "Network response decision" "Decide whether a response is warranted, what monitoring must confirm it, and the public-health safeguards required. Do not authorise any network action."
/complete-human-task <human-task-id> "Increase sampling and confirm turbidity against a second sensor; prepare a boil-water-notice decision for public-health sign-off. No valve action authorised." --as "Duty Operator"
/human-task <human-task-id>
/timeline
```

The decision says to take more samples. A sample is a small amount of water
for testing. It says to confirm turbidity with a second sensor. It says to
prepare a boil-water-notice decision. That notice tells people to boil
water before drinking it. Public-health staff must sign that off.

No valve action is authorised. Check `/timeline` at the end. It should show
the work and the decision in order.

## Safe completion condition

You have finished safely when:

- the three Functions worked together;
- the deny rule stands recorded against `execution`;
- the analysis was delegated and gated; and
- a duty operator made the decision.

No network action is authorised. Qualified operators must use verified
telemetry. Telemetry is measured data sent from equipment. They remain
responsible for any real action.

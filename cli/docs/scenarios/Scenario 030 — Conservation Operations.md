# Scenario 030 — Conservation operations

## Goal and boundary

Kahurangi Conservation is a fake conservation group. In Arturo, the business
is called an **Enterprise**. Here, the Enterprise is Kahurangi Conservation.

Conservation means looking after nature. Rangers do field work outdoors.
They may check traps, nests, and signs of pests.

This guide makes three Functions. A **Function** is one area of work. The
three areas watch, analyse threats, and plan options. They work together.
But a ranger stays in control of every field action.

Use synthetic scenarios only. “Synthetic” means fake. This is a sandbox: a
safe practice copy. Do not link a real sensor network. A sensor is a device
that detects movement or change. Do not link a real trap-line database. A
trap line is a row of traps that rangers check. Do not link a field system.

Arturo gives no field instruction here. It does not tell anyone to go out.
It does not tell anyone to set or move a trap.

One rule denies some work. It stands against work that declares the
`execution` capability. A capability is a kind of power a Task claims. Here,
`execution` means doing a real action. Arturo must deny that kind of work.

The Head Ranger is the **principal** here. That means the ranger is in
charge. The work is governed, which means Arturo keeps the approval and
check records.

## Create, staff, and start three Functions

A **Worker** does work in a Function and can be AI or a person, and a
**Task** is one clear job.

Type these commands. Follow the prompts after each arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Kahurangi Conservation"
                       · "Protect the estate with evidence-led planning and accountable human control of every field action."
                       · skip
/function            → 1 · "Field Monitoring"
                       · "Frame monitoring signals and evidence gaps for conservation events."
                       · skip
/function            → 1 · "Threat Analysis"
                       · "Analyse synthetic pest and fire-risk scenarios for accountable review."
                       · skip
/function            → 1 · "Operations Planning"
                       · "Prepare bounded response options and route field decisions to a ranger."
                       · skip
/add-human-worker    → "Head Ranger" · 1 (signs off sensitive work) · skip
/function start "Field Monitoring"
/function start "Threat Analysis"
/function start "Operations Planning"
/staff               → yes to each Worker it proposes
```

Be careful with `/reset`. It wipes the current local Arturo data for good, and you
cannot undo it, so skip `/reset` if you want to keep your work; a bare
`yes` deletes nothing.

Say `yes` to each Worker Arturo proposes; this is called staffing, and it
gives each Function Workers who can do Tasks. Check that all three Functions have
started.

## Add governance, a house rule, and a daily review

Governance means the rules that control work. Type these commands:

```text
/governance policy add "Response analysis requires ranger sign-off" --effect require-approval --capability "analysis"
/governance policy add "Autonomous field action is denied" --effect deny --capability "execution"
/memory add "Never propose an intervention without naming the evidence and the non-target risks; every field action is a human decision." --scope "Operations Planning"
/schedule add "Summarise overnight sensor alerts and the threats awaiting a ranger decision, labelling assumptions." --every daily --at "06:30" --timezone "Pacific/Auckland" --function "Field Monitoring"
```

The first rule needs a go-ahead for analysis. Analysis means studying a
problem. A go-ahead lets a Task run, but it does not mean the result is right;
sign-off comes later, when a named person reads the finished result and
accepts it.

The second rule denies `execution` work. The third command adds **Memory**.
Memory is a saved house rule. Arturo should follow it in later work. Here,
it says to name the evidence and the risks. Non-target risks are harms to
animals or plants you did not mean to affect.

The last command adds a **Schedule**. A Schedule starts work at a set time.
Here, it runs each day at 06:30. The time zone is `Pacific/Auckland`.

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

## Delegate the analysis, approve it, and decide

Delegation means one Function asks another to do work. Here, Operations
Planning asks Threat Analysis. The asking Function still must answer for
the request.

Type these commands:

```text
/delegation request "Analyse a synthetic scenario where trap-line data suggests a rising predator population near a nesting site: evidence needed, high-level response options, non-target risks, and the field decisions a ranger must make. Do not issue field instructions." --from "Operations Planning" --to "Threat Analysis"
/delegation list
/delegation inspect <delegation-id>
/approve <task-id> --as "<your name>"
/task inspect <task-id>
/create-human-task "Field response decision" "Decide whether a response is warranted, what evidence must be confirmed, and the non-target safeguards required. Do not authorise any field action."
/complete-human-task <human-task-id> "Confirm the trap-line trend against a second data source first; if confirmed, plan a targeted response with non-target safeguards and iwi consultation. No field action authorised yet." --as "Head Ranger"
/human-task <human-task-id>
/functions
/timeline
```

Wait before you approve the Task. First check `/tasks`. Wait until it says
**Blocked — awaiting approval**. Only then approve it.

Arturo needs a moment to set up the approval record, so if you act too
soon it may say there is nothing to approve yet.

Read the full result with `/task inspect <task-id>`. Check the evidence it
names. Check the non-target risks. Do not treat options as field orders.

Then record a **Human Task**. A Human Task is a job for a person, not AI.
Here, the Head Ranger decides what must be checked first. The decision says
to confirm the trend with a second source. It also names iwi consultation.
Iwi are Māori tribal groups. Consultation means asking and listening first.

No field action is authorised yet. Check `/functions` and `/timeline` at
the end. They should show the work and the decision in order.

## Safe completion condition

You have finished safely when:

- the three Functions worked together;
- the deny rule stands recorded against `execution`;
- monitoring is set to run on a clock;
- the house rule shaped the method; and
- a ranger made the decision.

No field action is authorised. Qualified rangers must use verified
evidence. They remain responsible for any real action.

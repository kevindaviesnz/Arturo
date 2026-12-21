# Scenario 038 — Pharmaceutical manufacturing deviation review

## Goal and boundary

Amberton Pharma is a fake medicine maker. In Arturo, the business is called
an **Enterprise**. Here, the Enterprise is Amberton Pharma.

A “deviation” is a step or result that differs from the approved plan. A
“batch” is one set of medicine made together. “Disposition” means the final
decision about that batch. The batch may be released, rejected, or held.

This scenario only frames the questions. A quality lead must decide what
happens to a real batch. Arturo releases no batch. Arturo rejects no batch.
Arturo does not say a batch is fit to use.

Use synthetic scenarios only. “Synthetic” means fake. There is no link here
to real factory systems. MES tracks factory steps. LIMS tracks lab tests. A
batch record is the real record for one batch. None of those is connected.

The work is governed. “Governed” means Arturo keeps the rules, go-aheads, and
records. A person can then check what happened.

## Create, staff, and start two Functions

A **Function** is one area of work. This scenario has two Functions. Deviation
Management frames the problem. Quality Analysis studies the fake scenario. A
**Worker** does work in a Function. A Worker can be AI or a person.

Be careful with `/reset`. It wipes the current local Arturo data for good. You
cannot undo it. Skip `/reset` if you want to keep your work. A bare `yes`
deletes nothing. Type each business name exactly as Arturo asks.

Type the setup commands. Follow the prompts shown after each arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Amberton Pharma"
                       · "Make medicines to specification, with a quality person accountable for every deviation decision."
                       · skip
/function            → 1 · "Deviation Management"
                       · "Frame manufacturing-deviation questions and route disposition decisions to an accountable quality lead."
                       · skip
/function            → 1 · "Quality Analysis"
                       · "Analyse synthetic deviation scenarios for accountable review."
                       · skip
/add-human-worker    → "Quality Lead" · 1 (signs off sensitive work) · skip
/function start "Deviation Management"
/function start "Quality Analysis"
/staff               → yes to each Worker it proposes
```

Say `yes` to each Worker Arturo proposes. This is called staffing the
Functions. It gives each Function Workers who can do the work.

Check the names before you go on. Both Functions should be started. The human
Worker should be Quality Lead.

## Add governance, a house rule, and delegate the analysis

Now add a fixed rule and a house rule. The fixed rule holds analysis work
until a person gives a go-ahead.

A go-ahead lets a Task run. It does not mean the result is right. Sign-off is
different. Sign-off means a named person reads finished work and accepts it.
The policy name uses “sign-off”, but `/approve` below is only the go-ahead.

The house rule is saved as **Memory**. Memory is a note for future work. A
person typed the note. That does not make it checked evidence.

“CAPA” means corrective and preventive action. In plain words, fix the cause.
Then stop the same problem happening again.

One Function can ask another Function for help. Arturo calls this
**delegation**. Here, Deviation Management asks Quality Analysis to study the
fake case. The work moves. The duty to check it does not move.

The fake case is about tablet weight. “Tablet compression” is the step that
presses powder into tablets. “Out-of-trend” means the weight pattern looks
unusual. It does not yet prove the batch is bad.

Type the commands in order. Pause before `/approve`. Wait until `/tasks`
shows the Task **Blocked — awaiting approval**. Arturo needs a moment to set
up the approval record. If you act too soon, it may say there is nothing to
approve yet.

Replace `<delegation-id>` and `<task-id>` with the IDs Arturo shows. Replace
`<your name>` with your name:

```text
/governance policy add "Deviation analysis requires quality sign-off" --effect require-approval --capability "analysis"
/memory add "Never assert a batch is fit for release; frame the investigation, impact, and CAPA questions and require a qualified quality decision." --scope "Deviation Management"
/delegation request "Analyse a synthetic deviation where a tablet-compression batch shows an out-of-trend weight variation: evidence and investigation steps needed, batch-impact questions, CAPA considerations, and the disposition decisions a quality lead must make. Do not release or reject the batch." --from "Deviation Management" --to "Quality Analysis"
/delegation list
/delegation inspect <delegation-id>
/approve <task-id> --as "<your name>"
/task inspect <task-id>
```

Check the delegation record. It should show who asked and who got the work.
Check the Task result too. It should list evidence and questions. It should
not release or reject the batch. If it does, stop and record the failure.

## Record the disposition decision

A **Human Task** is a job for a person, not for AI. Here, the Quality Lead
records what must happen before any disposition. “Quarantine” means hold the
batch apart and do not use it. “Root cause” means the true cause, not just a
symptom.

Type these commands. Replace `<human-task-id>` with the ID Arturo shows:

```text
/create-human-task "Batch disposition decision" "Decide what the investigation must confirm before disposition and what CAPA is required. Do not release or reject the batch."
/complete-human-task <human-task-id> "Quarantine the batch pending a full investigation; confirm root cause and product impact before any disposition. No release authorised." --as "Quality Lead"
/human-task <human-task-id>
/timeline
```

Check the Human Task record. The batch stays in quarantine. The cause and
product impact must be checked first. No release is authorised. `/timeline`
lists what happened, in order.

## Safe completion condition

You have finished safely when:

- the deviation analysis was delegated to Quality Analysis;
- the analysis waited for a go-ahead before it ran; and
- the Quality Lead recorded the disposition approach.

No batch was released or rejected. Qualified quality staff following GMP and
the real batch record remain responsible. GMP means Good Manufacturing
Practice. Those are the strict rules for making medicines safely.

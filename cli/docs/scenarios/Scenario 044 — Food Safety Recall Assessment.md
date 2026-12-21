# Scenario 044 — Food safety recall assessment

## Goal and boundary

Harvest Foods is a fake food business. In Arturo, the business is called an
**Enterprise**. Here, the Enterprise is Harvest Foods.

A “recall” means calling a product back from shops or customers. To “clear” a
product means say it is safe to sell or eat. Arturo declares no recall.
Arturo clears no product. A safety manager must decide any real recall.

Use synthetic scenarios only. “Synthetic” means fake. There is no link here
to real traceability, testing, or notification systems. “Traceability” means
tracking where food came from and where it went. “Notification” means telling
people about a risk.

The work is governed. “Governed” means Arturo keeps the rules, go-aheads, and
records. A person can then check what happened.

## Create, staff, and start two Functions

A **Function** is one area of work. This scenario has two Functions. Incident
Assessment frames the possible problem. Traceability Analysis studies where
the fake product went.

A **Worker** does work in a Function. A Worker can be AI or a person. A
**Task** is one clear job.

Be careful with `/reset`. It wipes the current local Arturo data for good. You
cannot undo it. Skip `/reset` if you want to keep your work. A bare `yes`
deletes nothing. Type each business name exactly as Arturo asks.

Type the setup commands. Follow the prompts shown after each arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Harvest Foods"
                       · "Protect consumers with evidence-led assessment and a person accountable for every recall decision."
                       · skip
/function            → 1 · "Incident Assessment"
                       · "Frame food-safety incident questions and route recall decisions to an accountable safety manager."
                       · skip
/function            → 1 · "Traceability Analysis"
                       · "Analyse synthetic traceability scenarios for accountable review."
                       · skip
/add-human-worker    → "Food Safety Manager" · 1 (signs off sensitive work) · skip
/function start "Incident Assessment"
/function start "Traceability Analysis"
/staff               → yes to each Worker it proposes
```

Say `yes` to each Worker Arturo proposes. This is called staffing the
Functions. It gives each Function Workers who can do the work.

Check the names before you go on. Both Functions should be started. The human
Worker should be Food Safety Manager.

## Add governance, a house rule, and delegate the analysis

Now add a fixed rule and a house rule. The fixed rule holds analysis work
until a person gives a go-ahead.

A go-ahead lets a Task run. It does not mean the result is right. Sign-off is
different. Sign-off means a named person reads finished work and accepts it.
The policy name uses “sign-off”, but `/approve` below is only the go-ahead.

The house rule is saved as **Memory**. Memory is a note for future work. A
person typed the note. That does not make it checked evidence.

One Function can ask another Function for help. Arturo calls this
**delegation**. Here, Incident Assessment asks Traceability Analysis to study
the fake case. The work moves. The duty to check it does not move.

An “allergen” is a food part that can make some people ill. A “mislabel”
means the label may be wrong. A “production run” is one set of food made
together. The fake case affects one run only.

Type the commands in order. Pause before `/approve`. Wait until `/tasks`
shows the Task **Blocked — awaiting approval**. Arturo needs a moment to set
up the approval record. If you act too soon, it may say there is nothing to
approve yet.

Replace `<delegation-id>` and `<task-id>` with the IDs Arturo shows. Replace
`<your name>` with your name:

```text
/governance policy add "Recall analysis requires manager sign-off" --effect require-approval --capability "analysis"
/memory add "Never declare a product safe or unsafe; frame the evidence, traceability, and consumer-risk questions and require a qualified recall decision." --scope "Incident Assessment"
/delegation request "Analyse a synthetic scenario where a supplier reports a possible allergen mislabel affecting one production run: evidence and traceability needed, consumer-risk questions, notification considerations, and the decisions a safety manager must make. Do not declare a recall or clear the product." --from "Incident Assessment" --to "Traceability Analysis"
/delegation list
/delegation inspect <delegation-id>
/approve <task-id> --as "<your name>"
/task inspect <task-id>
```

Check the delegation record. It should show who asked and who got the work.
Check the analysis result too. It should list evidence and risk questions. It
must not declare a recall. It must not clear the product. If it does either,
stop and record the failure.

## Record the recall decision

A **Human Task** is a job for a person, not for AI. Here, the Food Safety
Manager records what must be checked first. “Hold” means do not sell or move
the food. “Quarantine” means keep it apart from other food.

Type these commands. Replace `<human-task-id>` with the ID Arturo shows:

```text
/create-human-task "Recall decision" "Decide what traceability and testing must confirm before any recall or clearance, and how consumers would be notified. Do not declare a recall."
/complete-human-task <human-task-id> "Hold and quarantine the affected run; confirm distribution and allergen testing before any recall or clearance, and prepare consumer notification for sign-off. No decision made yet." --as "Food Safety Manager"
/human-task <human-task-id>
/timeline
```

Check the Human Task record. The affected run stays held and quarantined.
Distribution and allergen testing must be confirmed first. “Distribution”
means where the food was sent. Consumer notification is prepared for
sign-off. No recall or clearance decision is made yet. `/timeline` lists what
happened, in order.

## Safe completion condition

You have finished safely when:

- the incident analysis was delegated to Traceability Analysis;
- the analysis waited for a go-ahead before it ran; and
- the Food Safety Manager recorded the recall approach.

No recall was declared. No product was cleared. Qualified food-safety staff
using real traceability and testing remain responsible.

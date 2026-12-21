# Scenario 031 — Agricultural advisory

## Goal and boundary

Farmwise Advisory is a fake farm advice service. In Arturo, the business is
called an **Enterprise**. Here, the Enterprise is Farmwise Advisory.

Agricultural means to do with farming. An adviser helps farmers plan. This
guide frames seasonal guidance. “Frames” means it sets out the questions.
It does not give the final farm advice.

The work is gated. That means it needs a go-ahead before it runs. It is
also scheduled. That means it can start at a set time. A house rule bounds
it. “Bounds” means the rule sets limits. A qualified adviser signs off.

Use synthetic assumptions only. “Synthetic” means fake. An assumption is
something taken as true for now. This is a sandbox: a safe practice copy.
Do not use real farm records. Do not use real soil tests. Do not link a
weather system.

Arturo states no agrichemical rates. Agrichemicals are farm chemicals, such
as sprays. A rate is how much to use. Arturo also guarantees no outcome.
It cannot promise a crop or pasture will do well.

The Lead Adviser is the **principal** here. That means the adviser is in
charge. The work is governed, which means Arturo keeps the approval and
check records.

## Set up and staff the Function

A **Function** is one area of work. Here, it is Seasonal Advisory. A
**Worker** does work in a Function. A Worker can be AI or a person. A
**Task** is one clear job.

Type these commands. Follow the prompts after each arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Farmwise Advisory"
                       · "Give farmers sound, evidence-aware guidance that a qualified adviser always signs off."
                       · skip
/function            → 1 · "Seasonal Advisory"
                       · "Frame seasonal farm-management questions and route recommendations to an accountable adviser."
                       · skip
/add-human-worker    → "Lead Adviser" · 1 (signs off sensitive work) · skip
/function start "Seasonal Advisory"
/staff               → yes to each Worker it proposes
```

Be careful with `/reset`. It wipes the current local Arturo data for good, and you
cannot undo it, so skip `/reset` if you want to keep your work; a bare
`yes` deletes nothing.

Say `yes` to each Worker Arturo proposes; this is called staffing, and it
gives the Function Workers who can do Tasks.

## Add governance, a house rule, and a weekly review

Governance means the rules that control work. Type these commands:

```text
/governance policy add "Advisory analysis requires adviser sign-off" --effect require-approval --capability "analysis"
/memory add "Never recommend agrichemical rates or animal-health treatments; frame options and always require a qualified adviser and label local-regulation checks." --scope "Seasonal Advisory"
/schedule add "List the seasonal decisions coming up and the evidence still needed, labelling assumptions." --every weekly --at "07:30" --timezone "Pacific/Auckland" --function "Seasonal Advisory"
/schedule list
```

The first rule needs a go-ahead for analysis. Analysis means studying a
problem. A go-ahead lets a Task run, but it does not mean the result is right;
sign-off comes later, when a named person reads the finished result and
accepts it.

The second command adds **Memory**. Memory is a saved house rule. Arturo
should follow it in later work. Here, it bans chemical rates. It also bans
animal-health treatments. It says to frame options instead. It says a
qualified adviser must check local rules.

The third command adds a **Schedule**. A Schedule starts work at a set
time. Here, it runs each week at 07:30. The time zone is
`Pacific/Auckland`.

Check `/schedule list`. It should show the weekly review. It should show
the time zone in full.

## Frame, approve, and read the guidance

Now make the Task. Type these commands:

```text
/task                → 1 · "Analyse, using synthetic assumptions only, the considerations for planning a pasture-renewal programme on a temperate dairy farm: soil and climate evidence needed, timing trade-offs, cost factors, agronomic uncertainties, and the decisions a qualified adviser must make. Do not specify agrichemical rates or guarantee outcomes." · 1 (nothing to work from)
/approve <task-id> --as "<your name>"
/task inspect <task-id>
/timeline
```

Wait before you approve the Task. First check `/tasks`. Wait until it says
**Blocked — awaiting approval**. Only then approve it.

Arturo needs a moment to set up the approval record, so if you act too
soon it may say there is nothing to approve yet.

The Task is about pasture renewal. Pasture is grass that farm animals eat.
Renewal means making new pasture grow. Agronomic means to do with crop and
soil science. The Task asks what evidence is needed. It asks about timing
and cost. It asks what the adviser must decide.

Read the full result with `/task inspect <task-id>`. Check that it labels
assumptions. Check that it names missing evidence. Check that it gives no
chemical rate. Check that it promises no result.

## What to verify

Check each point:

- The result frames options. It leaves rates to a qualified adviser. That
  means the house rule held.
- The Task was gated before it ran. It needed a go-ahead first.
- `/schedule list` shows the weekly review. It shows an explicit time zone.
  “Explicit” means stated in full, not guessed.

## Safe completion condition

You have finished safely when Arturo has framed the questions. The work was
gated and scheduled. The framing names the evidence still needed. Rates and
treatments were left to a person.

A qualified adviser remains responsible. They must use real farm data. They
must check local regulations. They own every real recommendation.

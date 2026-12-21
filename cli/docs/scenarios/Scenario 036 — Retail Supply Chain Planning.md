# Scenario 036 — Retail supply chain planning

## Goal and boundary

Kea Retail Supply is a fake retail supply business. In Arturo, the business
is called an **Enterprise**. Here, the Enterprise is Kea Retail Supply.

Retail means selling goods to shoppers. A supply chain is how goods get to
shelves. It covers suppliers, storage, transport, and shops. A supplier is
a business that provides goods.

This guide analyses demand and suppliers. Demand means how much shoppers
may buy. The work goes to a planner. The planner decides every order.

Use synthetic scenarios only. “Synthetic” means fake. This is a sandbox: a
safe practice copy. Do not link an ERP system. ERP software tracks stock,
orders, and money. Do not link real inventory. Inventory is stock on hand.
Do not link a real supplier system.

Arturo places no order here. It buys nothing. It commits no money.

The Supply Planner is the **principal** here. That means the planner is in
charge. The work is governed, which means Arturo keeps the approval and
check records.

## Create, staff, and start two Functions

A **Function** is one area of work. This guide makes two Functions. One
plans demand. The other analyses suppliers.

A **Worker** does work in a Function and can be AI or a person, and a
**Task** is one clear job.

Type these commands. Follow the prompts after each arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Kea Retail Supply"
                       · "Keep shelves stocked with evidence-led planning and accountable human decisions on every order."
                       · skip
/function            → 1 · "Demand Planning"
                       · "Frame demand-planning questions and route ordering decisions to an accountable planner."
                       · skip
/function            → 1 · "Supplier Analysis"
                       · "Analyse synthetic supplier and lead-time scenarios for accountable review."
                       · skip
/add-human-worker    → "Supply Planner" · 1 (signs off sensitive work) · skip
/function start "Demand Planning"
/function start "Supplier Analysis"
/staff               → yes to each Worker it proposes
```

Be careful with `/reset`. It wipes the current local Arturo data for good, and you
cannot undo it, so skip `/reset` if you want to keep your work; a bare
`yes` deletes nothing.

Say `yes` to each Worker Arturo proposes; this is called staffing, and it
gives each Function Workers who can do Tasks. Check that both Functions have
started.

## Schedule a review and delegate the supplier analysis

A **Schedule** starts work at a set time. Here, it runs each week at 08:00.
The time zone is `Pacific/Auckland`. It lists SKUs at risk of stockout. A
SKU is a code for one product type. Stockout means the product runs out.

Delegation means one Function asks another to do work. Here, Demand
Planning asks Supplier Analysis. The asking Function still must answer for
the request.

Type these commands:

```text
/schedule add "List SKUs at risk of stockout this week and the ordering decisions awaiting a planner, labelling assumptions." --every weekly --at "08:00" --timezone "Pacific/Auckland" --function "Demand Planning"
/delegation request "Analyse a synthetic scenario where a key supplier's lead time doubles before a seasonal peak: evidence needed, alternative-sourcing options at a high level, cost and service trade-offs, and the ordering decisions a planner must make. Do not place an order." --from "Demand Planning" --to "Supplier Analysis"
/delegation list
/delegation inspect <delegation-id>
/approve <task-id> --as "<your name>"
/task inspect <task-id>
```

The fake problem is a doubled lead time. Lead time is the wait for goods to
arrive. It doubles before a seasonal peak. A seasonal peak is a busy time
of year. Alternative sourcing means finding another supplier.

Wait before you approve the Task. First check `/tasks`. Wait until it says
**Blocked — awaiting approval**. Only then approve it.

Arturo needs a moment to set up the approval record, so if you act too
soon it may say there is nothing to approve yet.

Approval is a go-ahead that lets the Task run, but it does not mean the
result is right; sign-off comes later, when a named person reads the
finished result and accepts it.

Read the full result with `/task inspect <task-id>`. Check the evidence it
names. Check the cost and service trade-offs. A trade-off means gaining one
thing may lose another. Check that it places no order.

## Record the ordering decision

Now record a **Human Task**. A Human Task is a job for a person, not AI.
Here, the Supply Planner decides the ordering response.

Type these commands:

```text
/create-human-task "Ordering decision" "Decide the sourcing and ordering response and what must be confirmed before any purchase order. Do not place an order."
/complete-human-task <human-task-id> "Hold a bridging order pending a second supplier quote; confirm cash and storage limits before committing. No order placed." --as "Supply Planner"
/human-task <human-task-id>
/timeline
```

The decision holds a bridging order. A bridging order is a small stopgap
order. It covers the gap until normal supply returns. The hold waits for a
second supplier quote. A quote is a stated price. Cash and storage limits
must be checked first.

No order was placed. Check `/timeline` at the end. It should show the work
and decision in order.

## Safe completion condition

You have finished safely when the supplier analysis was delegated and
gated. A planner must record the ordering decision. No order was placed.

A qualified planner remains responsible. They must use real inventory data.
They must use real supplier data. They own every real order.

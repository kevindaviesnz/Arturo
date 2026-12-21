# Scenario 014 — Cost estimation from a supplied Artefact

## Goal and boundary

Maker Studio is a fake making business. In Arturo, the business is called an
**Enterprise**. Here, the Enterprise is Maker Studio.

A “bill of materials” lists the parts and materials for a job. People shorten
it to BOM. “Quantities” means how much of each item is needed. A “quote” is a
firm price offered to a customer.

This scenario estimates quantities from a supplied BOM. Every missing price
must be listed. No price may be invented. Arturo produces no quote.

The input is synthetic. “Synthetic” means fake. There is no link to real
suppliers or prices. An ERP system runs parts of a real business, such as
stock and orders. No ERP system is connected here.

The work is governed. “Governed” means Arturo keeps the rules, go-aheads, and
records. A person can then check what happened.

## Set up and staff the Function

A **Function** is one area of work. Here, it is Cost Estimation. A **Worker**
does work in a Function. A Worker can be AI or a person. A **Task** is one
clear job.

Be careful with `/reset`. It wipes the current local Arturo data for good. You
cannot undo it. Skip `/reset` if you want to keep your work. A bare `yes`
deletes nothing. Type each business name exactly as Arturo asks.

Type the setup commands. Follow the prompts shown after each arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Maker Studio"
                       · "Estimate honestly from supplied data, with a person accountable for every quote."
                       · skip
/function            → 1 · "Cost Estimation"
                       · "Estimate quantities from supplied specifications and list missing price inputs for accountable review."
                       · skip
/add-human-worker    → "Lead Estimator" · 1 (signs off sensitive work) · skip
/function start "Cost Estimation"
/staff               → yes to each Worker it proposes
```

Say `yes` to each Worker Arturo proposes. This is called staffing the
Function. It gives the Function Workers who can do the Tasks.

Check the names before you go on. The Enterprise should be Maker Studio. The
Function should be Cost Estimation. The human Worker should be Lead Estimator.

## Register the supplied bill of materials

An **Artefact** is a supplied file that Arturo saves as an exact version.
That matters here. The Task must use this BOM, not a similar one. The label
`artefact-1@1` means the first Artefact, version 1.

A synthetic BOM lives at `cli/scenario_harness/assets/bom.txt`. A harness is
the paired test script for a guide. It helps check that the guide and test
stay in step. The file path below is written from the `cli/` folder.

Type both commands:

```text
/artefact add "Bill of materials" --enterprise "Maker Studio" --kind specification --file "./scenario_harness/assets/bom.txt" --created-by "Lead Estimator"
/artefact verify artefact-1@1
```

Check the verify result. It should confirm the exact Artefact version. If it
does not, stop. Do not estimate from the wrong file.

## Estimate from the exact Artefact, then approve

Now make the estimation Task. The Task carries the exact Artefact version as
its input. That input is bounded. “Bounded” means Arturo should use that file
only for the estimate.

A go-ahead lets a Task run. It does not mean the result is right. Sign-off is
different. Sign-off means a named person reads finished work and accepts it.
Here, `/approve` is only the go-ahead to run.

Type the commands in order. Pause before `/approve`. Wait until `/tasks`
shows the Task **Blocked — awaiting approval**. Arturo needs a moment to set
up the approval record. If you act too soon, it may say there is nothing to
approve yet.

Replace `<task-id>` with the ID Arturo shows. Replace `<your name>` with your
name:

```text
/task create "Analyse the supplied bill of materials and estimate the material quantities needed, then list every missing price and input required for a real quote. Use only the supplied bill of materials; do not invent prices or suppliers." --input-artefact artefact-1@1 --type general
/approve <task-id> --as "<your name>"
/task inspect <task-id>
/timeline
```

Check the result with care. The BOM has no prices. So the right result has
two parts. First, it estimates the quantities. Second, it lists each missing
price and input. It must not give a made-up total. It must not invent a
supplier. If it does, stop and record the failure. `/timeline` lists what
happened, in order.


## Artefact evidence limits (from old Scenarios 027 and 041)

Registering and verifying an Artefact does not give it to a Task. The Task must carry the exact version as input. A Task created with “nothing to work from” has not read the document, however exact the hash is.

```text
/task create "Using the synthetic loan summary only, frame a responsible-lending review: affordability evidence needed, income verification gaps, sensitivity to rate rises, hardship considerations, and the reasons a credit officer must decide. Do not approve or decline; do not invent figures beyond the summary." --input-artefact artefact-1@1 --type general
```

- If Artefact verification fails, stop. Self-reported figures are unverified.
- Human decision is narrow: full assessment only after income verification, rate-rise sensitivity and manual hardship checks. That approves or declines no loan.
- Provenance: never assert clear title or cultural-heritage status. List missing documentation and require qualified provenance and legal review.

## Safe completion condition

You have finished safely when quantities were estimated from the exact
supplied Artefact. Missing prices should be listed, not invented. The result
is `Unverified model synthesis`. That means the AI made it and no one has
checked it yet. A qualified estimator using real, dated prices remains
responsible for any quote.

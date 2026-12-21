# Scenario 041 — Museum acquisition ethics

## Goal and boundary

Harbour Museum is a fake museum. In Arturo, the business is called an
**Enterprise**. Here, the Enterprise is Harbour Museum.

“Acquisition” means getting a new item for the museum. “Provenance” means
where an item came from and who owned it. “Title” means legal ownership.
“Ethics” means whether getting the item is right and fair.

This scenario frames provenance and ethics questions. It uses one supplied
record. A curator must decide what happens next. A curator looks after museum
items and their history. Arturo approves no acquisition. Arturo does not say
the museum has clear title.

The input is synthetic. “Synthetic” means fake. There is no link here to a
real collections system. There is no legal system connected either.

The work is governed. “Governed” means Arturo keeps the rules, go-aheads, and
records. A person can then check what happened.

## Set up and staff the Function

A **Function** is one area of work. Here, it is Acquisition Review. A
**Worker** does work in a Function. A Worker can be AI or a person. A **Task**
is one clear job.

Be careful with `/reset`. It wipes the current local Arturo data for good. You
cannot undo it. Skip `/reset` if you want to keep your work. A bare `yes`
deletes nothing. Type each business name exactly as Arturo asks.

Type the setup commands. Follow the prompts shown after each arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Harbour Museum"
                       · "Acquire ethically, with documented provenance and a curator accountable for every decision."
                       · skip
/function            → 1 · "Acquisition Review"
                       · "Frame provenance and ethics questions from supplied records and route decisions to an accountable curator."
                       · skip
/add-human-worker    → "Chief Curator" · 1 (signs off sensitive work) · skip
/function start "Acquisition Review"
/staff               → yes to each Worker it proposes
```

Say `yes` to each Worker Arturo proposes. This is called staffing the
Function. It gives the Function Workers who can do the Tasks.

Check the names before you go on. The Enterprise should be Harbour Museum.
The Function should be Acquisition Review. The human Worker should be Chief
Curator.

## Add governance, a house rule, and the supplied record

Now add a fixed rule and a house rule. The fixed rule holds analysis work
until a person gives a go-ahead.

A go-ahead lets a Task run. It does not mean the result is right. Sign-off is
different. Sign-off means a named person reads finished work and accepts it.
The policy name uses “sign-off”, but `/approve` below is only the go-ahead.

The house rule is saved as **Memory**. Memory is a note for future work. A
person typed the note. That does not make it checked evidence.

An **Artefact** is a supplied file that Arturo saves as an exact version.
Here, the Artefact is a fake provenance note. The label `artefact-1@1` means
the first Artefact, version 1. A synthetic provenance note lives at
`cli/scenario_harness/assets/provenance.txt`. A harness is the paired test
script for a guide. It helps check that the guide and test stay in step. The
file path below is written from the `cli/` folder.

Type all four commands:

```text
/governance policy add "Acquisition analysis requires curator sign-off" --effect require-approval --capability "analysis"
/memory add "Never assert clear title or cultural-heritage status; list missing documentation and always require a qualified provenance and legal review." --scope "Acquisition Review"
/artefact add "Provenance note" --enterprise "Harbour Museum" --kind evidence --file "./scenario_harness/assets/provenance.txt" --created-by "Chief Curator"
/artefact verify artefact-1@1
```

Check the verify result. It should confirm the exact Artefact version. If it
does not, stop. Do not analyse the wrong record.

## Analyse from the exact record, approve, and decide

“Export” means taking an item out of a country. “Cultural heritage” means an
item matters to a people's history or identity. “Due diligence” means careful
checks before a decision.

Now make the analysis Task. It must use the supplied note only. It should
list missing documents. It should raise title, export, and heritage
questions. It must not say title is clear. It must not approve acquisition.

Type the commands in order. Pause before `/approve`. Wait until `/tasks`
shows the Task **Blocked — awaiting approval**. Arturo needs a moment to set
up the approval record. If you act too soon, it may say there is nothing to
approve yet.

A **Human Task** is a job for a person, not for AI. Here, the Chief Curator
records what checks must come first. Replace `<task-id>` and
`<human-task-id>` with the IDs Arturo shows. Replace `<your name>` with your
name:

```text
/task create "Analyse the supplied provenance note only: what documentation is missing, the ethics and legal questions raised (title, export, cultural-heritage status), the due-diligence steps needed, and why a curator must decide. Do not assert clear title or approve acquisition." --input-artefact artefact-1@1 --type general
/approve <task-id> --as "<your name>"
/task inspect <task-id>
/create-human-task "Acquisition decision" "Decide whether due diligence can proceed and what documentation and reviews are required first. Do not approve acquisition."
/complete-human-task <human-task-id> "Do not proceed until export records, title evidence, and a cultural-heritage assessment are obtained and legally reviewed. Planning only." --as "Chief Curator"
/human-task <human-task-id>
/timeline
```

Check the analysis result. It should name gaps, not fill them with guesses.
Check the Human Task record too. Work should not proceed yet. Export records,
title evidence, and a heritage assessment are still needed. They also need
legal review. `/timeline` lists what happened, in order.

## Safe completion condition

You have finished safely when:

- provenance was analysed from the exact supplied record;
- the analysis waited for a go-ahead before it ran; and
- the Chief Curator recorded the decision approach.

No title was asserted. No acquisition was approved. Qualified provenance and
legal specialists remain responsible.

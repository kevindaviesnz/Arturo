# Scenario 049 — Integrated health system (capstone)

## Goal and boundary

Southern Health Network is a fake health network. In Arturo, an organisation is
an **Enterprise**. Four areas of work run together here. Clinicians stay
accountable for clinical decisions, and “Accountable” means a named person must
answer for the decision.

A **Function** is one area of work. A **Worker** does work in a Function. A
Worker can be AI or a person. A **Task** is one clear job, and “Governed” means
Arturo keeps approval and check records.

**Use no real patient data.** All data here is synthetic. “Synthetic” means
fake. Arturo has no PAS connector here. PAS means patient administration system,
and it has no EHR connector. EHR means electronic health record. It has no
bed-management connector. Arturo changes no pathway, and a pathway is the
planned route of care. Arturo asserts no clinical outcome. It does not claim a
patient will get better.

This capstone joins several parts. It uses four Functions, and it uses a
wait-for-approval rule. It uses scoped **Memory**. Memory is a note Arturo keeps
for later work. “Scoped” means the note applies to one Function, and it uses a
daily **Schedule**. A Schedule makes a Task on a clock. It uses an exact-version
**Artefact** review. An Artefact is a file Arturo records and checks, and it
uses **Delegation** between Functions. Delegation means one Function asks
another to do work. It ends with a go-ahead and a clinical decision.

## Create, staff, and start four Functions

First, read the reset warning. `/reset` wipes local Arturo data for good. You
cannot undo it, and skip `/reset` if you want to keep your work. A bare `yes`
deletes nothing.

Type these commands. Follow each prompt after the arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Southern Health Network"
                       · "Coordinate care safely with evidence-led analysis and clinicians accountable for every clinical decision."
                       · skip
/function            → 1 · "Demand Monitoring"
                       · "Frame demand and capacity signals and evidence gaps for system events."
                       · skip
/function            → 1 · "Capacity Planning"
                       · "Frame capacity-planning options for accountable decisions."
                       · skip
/function            → 1 · "Pathway Analysis"
                       · "Analyse synthetic patient-pathway scenarios for accountable review."
                       · skip
/function            → 1 · "Quality Review"
                       · "Review exact documents and record signed decisions before use."
                       · skip
/add-human-worker    → "Clinical Director" · 1 (signs off sensitive work) · skip
/function start "Demand Monitoring"
/function start "Capacity Planning"
/function start "Pathway Analysis"
/function start "Quality Review"
/staff               → yes to each Worker it proposes
```

Say `yes` to each Worker Arturo proposes. This is staffing the Functions, and
check that all four Functions have started. The Clinical Director is a person.
That person signs off sensitive work. “Sign off” means a named person reads
finished work and accepts it, and a go-ahead is different. A go-ahead only lets
a Task run.

Wait before you approve later work. Check `/tasks` for **Blocked — awaiting
approval**. That means the Task waits for a go-ahead, and Arturo needs a moment
to set up that record. If you act too soon, it may say there is nothing to
approve yet. Bare `/approve` lists what is waiting. One clinician can decide
here, and so Arturo does not ask who. It records the decision against the
Clinical Director. It does not record whoever typed the command.

## Add governance, memory, a schedule, and a document to review

Governance means the rules Arturo enforces. You will add one rule, and Pathway
analysis must wait for a person. You will add one Memory note. You will add a
daily Schedule at 06:30. Then you will attach a fake protocol file.

The fake protocol lives at
`cli/scenario_harness/assets/escalation-protocol.txt`, and a harness is the
paired test script for a guide. It helps check guide and test stay in step.

Type these commands:

```text
/governance          → 1 (add a rule)
                       · "Pathway analysis requires clinical sign-off"
                       · 1 (wait for a person to say yes)
                       · analysis · 1 (every task of that kind)
/governance          → 2 (see the rules in place)
/memory              → 1 (write something down)
                       · "Never assert clinical outcomes or identify a real patient; frame evidence, equity, and safety questions and require a clinician for every clinical decision."
                       · Pathway Analysis
/schedule            → 1 (schedule a task)
                       · "Summarise capacity pressures and the decisions awaiting the clinical director, labelling assumptions."
                       · 1 (every day) · 06:30 · Demand Monitoring
/artefact            → 1 (attach a file) · "Draft escalation protocol"
                       · 3 (specification)
                       · "./scenario_harness/assets/escalation-protocol.txt"
                       · Clinical Director
                       · "Received for clinical review; not produced by Arturo."
/artefact            → 7 (check a file still matches what Arturo recorded)
```

The rule is keyed on `analysis`. Arturo can recognise that in a typed Task. So
the rule acts on the delegated analysis below, and the capability list is sorted
by that difference. A capability is a kind of work Arturo tracks. A rule on a
lower group still holds. But it does not act on typed work here.

Each list question takes a name or a number, and you can type `Pathway
Analysis`. You can type `Clinical Director`. You can type `analysis`. A row
number can move as records change, and a name cannot come to mean something
else.

Check the Artefact check at the end. It should report the file still matches.
That checks the exact recorded version. It does not say the protocol is
clinically right.

## Delegate the analysis, approve, and decide

Capacity Planning asks Pathway Analysis for help, and that is the delegation. A
**Human Task** is a job for a person. The Clinical Director gets that job. Only
a clinician can decide a clinical escalation, and “Escalation” means raising the
level of response.

Type these commands:

```text
/delegation          → 1 (ask one Function to do work for another)
                       · Capacity Planning · Pathway Analysis
                       · "Analyse a synthetic winter-surge scenario where emergency demand exceeds inpatient capacity: evidence needed, high-level flow and escalation options, equity and safety considerations, and the decisions a clinical director must make. No real patient data; no clinical instructions."
/delegation          → 2 (see what has been handed over)
/tasks
/approve
/task inspect <task-id>
/create-human-task         → "Escalation decision"
                       · "Decide the escalation approach and what must be confirmed before any change, and whether the draft escalation protocol is fit to review. Do not change any pathway."
                       · "Only a clinician can decide a clinical escalation."
                       · Clinical Director · artefact-1@1
/complete-human-task       → "Confirm safe staffing and equity impact before escalating; send the draft protocol for exact-version clinical review. No pathway changed."
                       · 1 (no file produced)
/human-tasks
/functions
/timeline
```

Wait before you approve. First check `/tasks`. Wait for **Blocked — awaiting
approval**. Arturo needs a moment to set up that record, and if you act too
soon, it may say there is nothing to approve yet.

Then approve the Task. Read the full result with `/task inspect`. Check that it
names its assumptions. Check that it uses no real patient data, and check that
it gives no clinical instructions. Check the Human Task record too. Safe
staffing must be confirmed first. Equity impact must be checked first, and
“Equity” means fair effect on different groups. The draft protocol goes for
exact-version review. No pathway is changed.

## Safe completion condition

You have finished safely when:

- The four Functions worked together.
- Pathway analysis waited for a go-ahead.
- The protocol was recorded for exact-version review.
- The Clinical Director made the decision.
- No pathway was changed.
- No patient was identified.

Qualified clinicians stay responsible. They must use real systems for real care,
and they must make any real clinical decision themselves.
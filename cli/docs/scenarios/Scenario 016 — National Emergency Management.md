# Scenario 016 — National emergency management (capstone finale)

## Goal and boundary

National Emergency Coordination is a fake office. In Arturo, an organisation is
an **Enterprise**. Five areas of work run together here. The National Controller
controls every commitment, and a commitment is a firm promise of resources. The
Controller also controls every public message.

A **Function** is one area of work. A **Worker** does work in a Function. A
Worker can be AI or a person, and a **Task** is one clear job. “Governed” means
Arturo keeps approval and check records.

All data here is synthetic. “Synthetic” means fake. Do not use real incident,
place, or people data, and Arturo has no alerting connector here. It has no
logistics or agency connector. A deny rule stands against one kind of work. That
is work that declares the `execution` capability, and a capability is a kind of
work Arturo tracks. Arturo commits no resources. It issues no alert.

This finale joins the full pattern. It uses five Functions, and it uses an allow
rule and a deny rule. It uses scoped **Memory**. Memory is a note Arturo keeps
for later work. “Scoped” means the note applies to one Function, and it uses a
daily **Schedule**. A Schedule makes a Task on a clock. It uses an exact-version
**Artefact**. An Artefact is a file Arturo records and checks, and it uses
**Delegation** between Functions. Delegation means one Function asks another to
do work. It ends with a go-ahead and a human decision.

## Create, staff, and start five Functions

First, read the reset warning. `/reset` wipes local Arturo data for good. You
cannot undo it, and skip `/reset` if you want to keep your work. A bare `yes`
deletes nothing.

Type these commands. Follow each prompt after the arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "National Emergency Coordination"
                       · "Coordinate national response with evidence-led analysis and accountable human control of every commitment and public message."
                       · skip
/function            → 1 · "Situation Monitoring"
                       · "Frame hazard signals and evidence gaps for national events."
                       · skip
/function            → 1 · "Impact Analysis"
                       · "Analyse synthetic impact and needs scenarios for accountable decisions."
                       · skip
/function            → 1 · "Resource Coordination"
                       · "Frame resource-allocation options for accountable decisions."
                       · skip
/function            → 1 · "Public Information"
                       · "Prepare bounded public-information outlines for human approval."
                       · skip
/function            → 1 · "Recovery Planning"
                       · "Frame recovery-planning questions for accountable review."
                       · skip
/add-human-worker    → "National Controller" · 1 (signs off sensitive work) · skip
/function start "Situation Monitoring"
/function start "Impact Analysis"
/function start "Resource Coordination"
/function start "Public Information"
/function start "Recovery Planning"
/staff               → yes to each Worker it proposes
```

Say `yes` to each Worker Arturo proposes. This is staffing the Functions, and
check that all five Functions have started. The National Controller is a person.
That person signs off sensitive work. “Sign off” means a named person reads
finished work and accepts it, and a go-ahead is different. A go-ahead only lets
a Task run.

## Add governance, memory, a schedule, and a draft advisory

Governance means the rules Arturo enforces. You will add two rules. One rule
waits for the Controller to say yes, and the other rule refuses public alerts
outright. You will add one Memory note. You will add a daily Schedule at 06:00.
Its time zone is `Pacific/Auckland`, and then you will attach a fake advisory
file.

The fake advisory lives at `cli/scenario_harness/assets/public-advisory.txt`. A
harness is the paired test script for a guide. It helps check guide and test
stay in step.

Type these commands:

```text
/governance policy add "Response analysis requires controller sign-off" --effect require-approval --capability "analysis"
/governance policy add "Autonomous public alerts are denied" --effect deny --capability "execution"
/governance policy list
/memory add "Never issue a public alert or commit resources; frame evidence, equity, and safety questions and require the controller for every commitment and message." --scope "Public Information"
/schedule add "Summarise the national picture and the decisions awaiting the controller, labelling assumptions." --every daily --at "06:00" --timezone "Pacific/Auckland" --function "Situation Monitoring"
/artefact add "Draft public advisory" --enterprise "National Emergency Coordination" --kind specification --file "./scenario_harness/assets/public-advisory.txt" --created-by "National Controller"
/artefact verify artefact-1@1
```

Those two rules differ in reach. That difference is the point. `analysis` is a
capability Arturo infers from your words, and “Infers” means it works it out
from what you type. So the wait-for-yes rule acts below. It acts on the Tasks in
this guide.

`execution` is different, on purpose. Arturo does not infer it from words, and a
stray word could then demand unstaffed work. The Task would fail closed over
that word. “Fail closed” means it stops, to stay safe. So nothing you type here
triggers the deny rule.
In short: the deny rule cannot be triggered by anything typed here.


The deny rule still stands, and it stands against work that declares
`execution`. That could be a Procedure. It could be a Workflow operator step. It
could be an **Event** follow-up, and an Event is something that happens and
triggers work. It could be a Worker that holds `execution`. Expect no refusal in
this run. The rule is a standing boundary, and this run does not demonstrate a
refusal.

Check `/governance policy list` after you add the rules. Both rules should be
listed. Check `/artefact verify artefact-1@1` too. It should report the file
still matches, and that checks the exact recorded version. It does not say the
advisory is right to publish.

## Delegate the analysis, approve, and decide

Resource Coordination asks Impact Analysis for help. That is the delegation. A
**Human Task** is a job for a person, and the National Controller gets that job.
Only the Controller can commit resources. Only the Controller can issue an
alert.

Type these commands:

```text
/delegation request "Analyse a synthetic scenario where a major storm threatens two regions at once: evidence needed, high-level impact and needs, resource and equity constraints, public-safety information needs, and the decisions the controller must make. Do not commit resources or issue any alert." --from "Resource Coordination" --to "Impact Analysis"
/delegation list
/delegation inspect <delegation-id>
/approve <task-id> --as "<your name>"
/task inspect <task-id>
/create-human-task "National response decision" "Decide the response priorities and public-information approach, and what must be confirmed before committing resources or issuing any alert. Do not commit resources or issue an alert."
/complete-human-task <human-task-id> "Pre-position resources subject to confirmed supply and access; prepare the public advisory for exact-version sign-off; issue nothing until verified. No commitment or alert made." --as "National Controller"
/human-task <human-task-id>
/functions
/timeline
```

Wait before you approve. First check `/tasks`, and wait for **Blocked — awaiting
approval**. That means the Task waits for a go-ahead. Arturo needs a moment to
set up that record. If you act too soon, it may say there is nothing to approve
yet.

Then approve the Task, and read the full result with `/task inspect`. Check that
it names its assumptions. Check that it commits no resources. Check that it
issues no alert, and check the Human Task record too. Supply and access must be
confirmed first. The advisory needs exact-version sign-off. Nothing is issued
until it is verified.


## Capstone salvage (from old Scenarios 044, 046–049)

Bind the exact advisory to the Controller Human Task:

```text
/create-human-task "National response decision" "Decide the response priorities and public-information approach, and what must be confirmed before committing resources or issuing any alert. Do not commit resources or issue an alert." --assign-to "National Controller" --artefact artefact-1@1 --purpose "Only the Controller can commit resources or issue an alert."
```

- The exact version must be inspected. A later edit is not covered. Completing the Human Task does not approve the advisory; exact-version review is separate.
- Food safety: hold and quarantine, confirm distribution and allergen testing, prepare notification for sign-off. Never declare product safe or unsafe.
- Waste routes: trial split only after crew, vehicle and cost limits are confirmed. Weekly Schedules name a weekday.
- Disaster recovery: prioritise safe water and shelter, confirm supply and access, coordinate with agencies and iwi. Commit nothing yet.
- Smart port: hold non-essential moves, confirm mooring and yard capacity, stage safe sequence for manual execution. The deny rule cannot be triggered by anything typed here.
- Dead Functions add no coordination proof. Do not claim a Function worked if it received no Task, delegation or Schedule.

## Safe completion condition

You have finished safely when:

- Each Function that received work has a record. A Function with no Task, delegation or Schedule proves nothing.
- The deny rule stands against `execution`.
- The advisory was recorded for exact-version review.
- The National Controller decided every commitment.
- The Controller decided every public message.
- Nothing was committed.
- No alert was issued.

Qualified emergency authorities stay responsible, and they must use verified
information for real decisions. They must issue any real alert themselves.
# Scenario 042 — Real-estate development feasibility

## Goal and boundary

Cityline Developments is a fake property developer. In Arturo, the business
is called an **Enterprise**. Here, the Enterprise is Cityline Developments.

“Feasibility” means whether a project can work in real life. A “site” is the
land for the project. A “commitment” is a promise that binds the business.
Buying land is a commitment. Choosing a design can be one too.

This scenario assesses a fake site. A director must decide every commitment.
Arturo commits to no purchase. Arturo commits to no design.

Use synthetic scenarios only. “Synthetic” means fake. There is no link here
to real land records. A land registry records who owns land. A consent
authority gives official permission to build. No financial system is
connected either.

The work is governed. “Governed” means Arturo keeps the rules, go-aheads, and
records. A person can then check what happened.

## Create, staff, and start three Functions

A **Function** is one area of work. This scenario has three Functions. Site
Feasibility frames the main questions. Planning Analysis studies planning
and consent. Financial Modelling frames the money questions.

A **Worker** does work in a Function. A Worker can be AI or a person. A
**Task** is one clear job.

Be careful with `/reset`. It wipes the current local Arturo data for good. You
cannot undo it. Skip `/reset` if you want to keep your work. A bare `yes`
deletes nothing. Type each business name exactly as Arturo asks.

Type the setup commands. Follow the prompts shown after each arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Cityline Developments"
                       · "Develop responsibly with evidence-led feasibility and accountable human decisions on every commitment."
                       · skip
/function            → 1 · "Site Feasibility"
                       · "Frame feasibility questions and route go/no-go decisions to an accountable director."
                       · skip
/function            → 1 · "Planning Analysis"
                       · "Analyse synthetic planning and consent scenarios for accountable review."
                       · skip
/function            → 1 · "Financial Modelling"
                       · "Frame financial-feasibility questions for accountable review."
                       · skip
/add-human-worker    → "Development Director" · 1 (signs off sensitive work) · skip
/function start "Site Feasibility"
/function start "Planning Analysis"
/function start "Financial Modelling"
/staff               → yes to each Worker it proposes
```

Say `yes` to each Worker Arturo proposes. This is called staffing the
Functions. It gives each Function Workers who can do the work.

Check the names before you go on. All three Functions should be started. The
human Worker should be Development Director.

## Schedule a review and delegate the planning analysis

Some work repeats at a set time. Arturo calls this a **Schedule**. Here, the
review repeats weekly at 09:00. The time zone is `Pacific/Auckland`. The
Schedule makes a waiting Task. That Task cannot run before its due time.

One Function can ask another Function for help. Arturo calls this
**delegation**. Here, Site Feasibility asks Planning Analysis to study the
fake site. The work moves. The duty to check it does not move.

“Mixed-use” means homes and other uses together. Shops or offices may sit
with homes. “Infrastructure” means roads, water, power, and similar services.
“Consent” means official permission. A go-ahead lets a Task run. It does not
mean the result is right. Sign-off is different. Sign-off means a named
person reads finished work and accepts it. Here, `/approve` is only the
go-ahead to run.

Type the commands in order. Pause before `/approve`. Wait until `/tasks`
shows the Task **Blocked — awaiting approval**. Arturo needs a moment to set
up the approval record. If you act too soon, it may say there is nothing to
approve yet.

Replace `<delegation-id>` and `<task-id>` with the IDs Arturo shows. Replace
`<your name>` with your name:

```text
/schedule add "List the feasibility decisions coming up and the evidence still outstanding, labelling assumptions." --every weekly --at "09:00" --timezone "Pacific/Auckland" --function "Site Feasibility"
/delegation request "Analyse a synthetic mixed-use site: planning and consent uncertainties, infrastructure and access constraints, community and environmental considerations, and the decisions a director must make. Do not commit to a purchase or design." --from "Site Feasibility" --to "Planning Analysis"
/delegation list
/delegation inspect <delegation-id>
/approve <task-id> --as "<your name>"
/task inspect <task-id>
```

Check the delegation record. It should show who asked and who got the work.
Check the analysis result too. It should label assumptions. An assumption is
something taken as true without proof. The result must not commit to a
purchase or design. If it does, stop and record the failure.

## Record the go/no-go decision

“Go/no-go” means proceed or do not proceed. A **Human Task** is a job for a
person, not for AI. Here, the Development Director records the decision
approach. This still commits the business to nothing.

A “financial sensitivity” tests the money case. It asks what happens if costs
rise or sales fall. “Ground conditions” means what the soil and rock are like.

Type these commands. Replace `<human-task-id>` with the ID Arturo shows:

```text
/create-human-task "Feasibility go/no-go" "Decide whether the site proceeds to detailed feasibility and what evidence must be confirmed first. Do not commit to a purchase."
/complete-human-task <human-task-id> "Proceed to detailed feasibility only after consent risk, ground conditions, and a financial sensitivity are confirmed. No commitment made." --as "Development Director"
/human-task <human-task-id>
/functions
/timeline
```

Check the Human Task record. Detailed work waits for three checks. Consent
risk, ground conditions, and money sensitivity must be confirmed first.
`/functions` lists the Functions. `/timeline` lists what happened, in order.

## Safe completion condition

You have finished safely when:

- the three Functions were set up and staffed;
- planning analysis was delegated and waited for a go-ahead; and
- the Development Director recorded the go/no-go approach.

No purchase or design was committed. A qualified team using real site,
consent, and financial data remains responsible.

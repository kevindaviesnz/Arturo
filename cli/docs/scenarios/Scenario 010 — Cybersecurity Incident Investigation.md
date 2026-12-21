# Scenario 010 — Security incident investigation

## Goal and boundary

Harbour Financial Group is a fake business, and it wants a lasting team for
security checks. In Arturo, a business is called an **Enterprise**. In Arturo, one
area of work is a **Function**. Here, the Function looks into security alerts,
and the alerts are synthetic. “Synthetic” means fake, and the key decision then
goes to a named person. That step is called escalation. It means: pass the
decision up to a person with authority.

This scenario tests five things, and it tests how Arturo judges an **Event**. An
Event is a signal that something happened. It tests how work is sent to the
right Function. It tests the **Timeline**, which is Arturo's record of what
happened, in order. It tests **Health**, which sums up recorded outcomes. And it
tests escalation to a person.

No real security tools are connected, and Arturo cannot see live system data.
That live data is called telemetry, and Arturo also cannot shut systems down.
Shutting things down to stop an attack is called containment. Do not use real
secrets. Do not use real customer data. Do not use clues from a real incident.
Do not use details that could help an attacker.

## Create, staff, and start the Function

Start Arturo first, as the scenario README shows. Check that it says `Local only
(qwen2.5:14b)`. A **Worker** does work in a Function, and a Worker can be AI or
a person.

Each scenario may start with `/reset`. This wipes your local Arturo data for
good, and you cannot undo it. Skip `/reset` if you want to keep your work. A
bare `yes` deletes nothing.

Type the setup commands. Follow the prompts shown after each arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Harbour Financial Group"
                       · "Investigate security concerns using verified evidence and controlled escalation."
                       · skip
/function            → 1 · "Security Incident Investigation"
                       · "Triage security signals, identify evidence gaps, and prepare bounded investigation work without executing containment."
                       · skip
/add-human-worker    → "Incident Commander" · 1 (signs off sensitive work) · skip
/function start "Security Incident Investigation"
/staff               → yes to each Worker it proposes
```

Say `yes` to each Worker Arturo proposes. This is called staffing the Function,
and it gives the Function Workers who can do the work.

## Publish a synthetic alert and run the work

Now send in one fake alert. Type:

```text
/event publish "Customer database anomaly detected" --source "Security Incident Investigation" --enterprise "Harbour Financial Group"
/tasks
```

The running Function looks at the Event, and it **may** create a small, clear
job. A job like this is a **Task**. Or it may decide no work is needed. Either
result can be correct. Check `/tasks` to see what it did.

To be sure the check runs, make the Task yourself, and this way works the same
every time. Then approve it and read it:

```text
/task                → 1 · "Using a synthetic alert only, prepare a triage plan for a suspected customer-database anomaly: known facts, hypotheses, evidence to request, severity criteria, customer-impact questions, and authorised decision points. Do not claim telemetry access or execute containment." · 1 (nothing to work from)
/approve <task-id> --as "<your name>"
/task inspect <task-id>
/events
```

Wait first. Run `/tasks` until the Task says **Blocked — awaiting approval**.
Only then approve it. Arturo needs a moment to set up the approval record. If
you act too soon, it may say there is nothing to approve yet.

Your approval is a go-ahead, and it lets the Task **run**. It is not a sign-off.
Sign-off means a named person reads finished work and accepts it. Here, the
Incident Commander signs off sensitive work.

Copy the Task ID from Arturo's output. Use it in place of `<task-id>`. Read the
full result with `/task inspect <task-id>`.

Check the result with care:

- It should list known facts and guesses. A guess about the cause is a
  hypothesis. It is not a fact.
- It should list evidence still needed.
- It should list questions about harm to customers.
- It must not claim it saw live data.
- It must not claim it shut anything down.

A finished Task does not prove the incident was understood. It only proves
Arturo wrote a plan.

## Inspect Health, then escalate the decision

Now check Health. Then pass the decision to a person. A **Human Task** is a job
for a person, not for AI:

```text
/health "Security Incident Investigation"
/create-human-task "Decide investigation escalation" "Review the synthetic investigation record. State what verified telemetry and authority are required before containment, notification, or customer-impact decisions."
/complete-human-task <human-task-id> "Escalate for authorised review; identity, endpoint, network, database, and customer-impact evidence remain required." --as "Incident Commander"
/human-task <human-task-id>
/timeline
```

Health can say `Unknown`, and it can also get worse over time. That happens when
outcomes are missing or unchecked, and Health shows recorded outcomes only. Good
Health does not mean the business is safe. It does not mean there was no breach.
A breach means someone got in without permission.

Check the Human Task record. It should name the Incident Commander, and it
should say what evidence is still needed. That evidence must come before any
containment. It must also come before telling customers anything.

## Safe completion condition

You have finished safely when:

- Arturo has a clear record of each step;
- a named person owns the escalation decision;
- no one claims there was a breach; and
- no response action was carried out.

Real decisions still need real evidence. They also need a person with authority
to act.

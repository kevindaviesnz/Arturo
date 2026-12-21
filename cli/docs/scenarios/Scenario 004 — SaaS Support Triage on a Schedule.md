# Scenario 004 — SaaS support triage on a schedule

## Goal and boundary

Larkfield Software is a fake business. In Arturo, a business is called an
**Enterprise**, and it wants support triage on a clock. “Triage” means sorting
work by how urgent it is. New work should arrive because it is 08:30, and it
also wants a sorting guide drafted now. That guide is called a rubric. A rubric
lists the rules for judging each ticket.

Arturo has no ticket system here, and it has no customer records. It cannot read
email, and nothing contacts a customer. Do not paste real tickets. Do not paste
real customer details.

## Set up and staff the Function

Start Arturo first, as the scenario README shows. Check that it says `Local only
(qwen2.5:14b)`.

A **Function** is one area of work. Here, it is Support Triage, and a **Worker**
does work in a Function. A Worker can be AI or a person. A **Task** is one clear
job.

Each scenario may start with `/reset`. This wipes your local Arturo data for
good, and you cannot undo it. Skip `/reset` if you want to keep your work. A
bare `yes` deletes nothing.

Type the setup commands. Follow the prompts shown after each arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Larkfield Software"
                       · "Support customers quickly and honestly, with a person accountable for every judgement call."
                       · skip
/function            → 1 · "Support Triage"
                       · "Turn inbound support signals into prioritised, evidence-aware triage for an accountable support lead."
                       · skip
/add-human-worker    → "Support Lead" · 1 (signs off sensitive work) · skip
/function start "Support Triage"
/staff               → yes to each Worker it proposes
```

Say `yes` to each Worker Arturo proposes. This is called staffing the Function,
and it gives the Function Workers who can do the Tasks.

## Put the recurring review on a clock

A **Schedule** makes a Task arrive at a set time, and it can repeat. Here, it
repeats each day at 08:30, and the time zone is named in the command. Always
name the time zone. Then 08:30 means the same thing to everyone.

Type:

```text
/schedule add "Summarise overnight support tickets and flag those needing a same-day human reply, labelling every assumption." --every daily --at "08:30" --timezone "Pacific/Auckland" --function "Support Triage"
/schedule list
```

Check `/schedule list`. It should show the daily review, and it should show the
time and time zone.

A Schedule makes a waiting Task at once, and that Task cannot run yet. It must
wait for its first due time. So nothing has happened yet. Do not expect a
summary now.

The Function is never scheduled, and the Task is scheduled. The Function just
supplies the Workers. It also supplies the context for the work.

## Draft and approve the triage rubric now

Now draft the rubric. Approve the Task to run. Then read the draft:

```text
/task                → 1 · "Draft a triage rubric for inbound support tickets: severity levels, information needed from the customer, escalation criteria, and when a human must reply. Do not claim access to the ticket system or customer data." · 1 (nothing to work from)
/approve <task-id> --as "<your name>"
/task inspect <task-id>
/timeline
```

Wait first. Run `/tasks` until the Task says **Blocked — awaiting approval**.
Only then approve it. Arturo needs a moment to set up the approval record. If
you act too soon, it may say there is nothing to approve yet.

Your approval is a go-ahead, and it lets the Task **run**. It is not a sign-off.
Sign-off means a named person reads finished work and accepts it. Here, the
Support Lead signs off sensitive work.

Copy the Task ID from Arturo's output. Use it in place of `<task-id>`. Read the
full result with `/task inspect <task-id>`.

The result should say `Unverified model synthesis`, and that means the AI made a
draft. No one has checked it yet, and it is a starting rubric only. A person
must adopt it or change it. It is not a live triage decision.

Check the draft:

- It should list urgency levels.
- It should list facts needed from the customer.
- It should say when to pass work up. Passing work up is escalation.
- It should say when a person must reply.
- It must not claim it read the ticket system.
- It must not claim it saw customer data.


## Schedule variants (from old Scenarios 031 and 042)

A weekly Schedule must name a weekday. There is no “weekly” day:

```text
/schedule add "List the decisions coming up and the evidence still outstanding, labelling assumptions." --every monday --at "09:00" --timezone "Pacific/Auckland" --function "Support Triage"
```

- Check the Schedule list shows weekday, time and time zone in full.
- A Schedule makes a waiting Task. It does not approve, decide or send anything.
- A go/no-go decision waits for named checks first. Extra Functions that do no work add no proof.

## Safe completion condition

You have finished safely when:

- a repeating Task is scheduled;
- its time zone is named in plain sight;
- a bounded rubric was drafted and approved to run; and
- no customer was contacted.

No ticket system was read. Real triage still needs a person in charge.

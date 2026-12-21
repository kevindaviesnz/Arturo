# Scenario 002 — A week in a sole legal practice

## Goal

Most scenarios stop soon after you make some work. This one asks a simple
question: **what can Arturo do in a normal working week?**

Harbour Legal is a fake law practice. It has one lawyer. It has no second
lawyer, legal helper, or office manager. The lawyer needs help with the same
jobs each week. Some jobs start at a set time. Some start when another job
ends. Some need the lawyer to make a choice. At the end of the week, the
lawyer needs a clear record of what happened.

This scenario uses fake data. It does not send email. It does not file papers.
It does not contact a client. It does not give legal advice. Each result is a
draft or a set of notes for a qualified person to check.

Some words in Arturo need a short meaning:

- An **Enterprise** is the business in Arturo. Here, it is Harbour Legal.
- A **Function** is one area of work, such as Client Intake.
- A **Worker** does work in a Function. A Worker can be AI or a person.
- A **Task** is one clear job for a Worker.
- An **approval**, or **go-ahead**, lets a Task run. It does not mean the
  result is right.
- A **sign-off** comes later. A named person reads the finished result and
  accepts it. This scenario focuses on the week. It does not ask you to sign
  off the draft.

## Before you start

This scenario uses Arturo's seeded demo. “Seeded” means Arturo makes the fake
business and fake data for you. It is a sandbox: a safe practice copy, not a
real client system.

Open a terminal in the `cli/` folder. Run the command for your computer:

```bash
npm run demo
# macOS / Linux — recommended model, until the runtime default is aligned
ARTURO_LLM_MODEL=qwen2.5:14b npm run ui
```

```powershell
# Windows PowerShell
$env:ARTURO_LLM_MODEL='qwen2.5:14b'; npm run ui
```

```bat
:: Windows cmd
set ARTURO_LLM_MODEL=qwen2.5:14b && npm run ui
```

Be careful. `npm run demo` wipes the local Arturo data. It then builds Harbour
Legal again from the start. Do not run it if you need to keep local work.

The demo setup does not need an AI model. The Tasks in this scenario do. Start
Ollama first. Ollama runs the local AI model. If it is not running, Tasks may
wait and never finish.

Check the first screen. It should say `Local only (qwen2.5:14b)`. If it says
`llama3.2:latest`, Arturo did not get the model setting. Stop and check the
command you used.

Now check the start point:

```text
/overview
/functions
/workers
```

You should see:

- four Functions;
- five AI Workers;
- one Human Worker, called Principal Lawyer; and
- one Task that is waiting for approval.

A rule says a person must approve that Task before it can run.

## Monday — the week starts itself

Some work starts because it is Monday. No one should have to remember it each
week. You can put that work on a clock. Arturo calls this a **Schedule**.

Type these commands:

```text
/schedule add "Review the overnight client enquiries and list which need a same-day reply, labelling every assumption." --every daily --at "08:30" --timezone "Pacific/Auckland" --function "Client Intake"
/schedule add "Summarise the matters that moved this week and list what is waiting on the principal." --every friday --at "16:00" --timezone "Pacific/Auckland" --function "Practice Administration"
/schedule list
```

You made two Schedules:

1. Check new client enquiries at 8:30am each day.
2. Sum up the week at 4:00pm each Friday.

Two points matter:

- Each Schedule makes a waiting Task now. The Task cannot run before its first
  due time. So no work has run yet.
- Arturo may be closed at 8:30am. If so, it will queue one missed run when it
  next starts. It will not skip that run in silence. It also will not replay a
  whole week of old runs.

The Schedule is for a Task, not for a whole Function. The Function tells Arturo
which Workers can do the Task. It also sets the kind of work they may do.

## Tuesday — a decision only the lawyer can make

Now make one clear review Task. First, start the Client Advice Function. A
fixed rule holds review work until a person gives a go-ahead.

```text
/governance policy list
/function start "Client Advice"
/task create "Review a synthetic draft advice note for a small business on a commercial contract question, and list what the principal must check before it goes to the client. Do not send anything." --job "Client Advice" --type general
/tasks
/approvals
```

“Synthetic” means fake. Do not use real client facts in this scenario.

The rule matches work marked `review`. The Task also needs `review`. That is
why Arturo holds it. A fixed rule made the choice. The AI model did not guess.

Look at the choice before you make it. Replace `<task-id>` with the ID shown by
`/approvals`:

```text
/approval-status <task-id>
/approve <task-id> --as "<your name>"
/approval-status <task-id>
```

Your approval lets the Task **run**. It does not approve the words the model
writes next. Read the result yourself:

```text
/tasks
/task inspect <task-id>
```

The result should say `Unverified model synthesis`. In plain words, the AI made
a draft and no one has checked it yet. It is not legal advice. A qualified
person must check it first.

If the Task should not run, reject it. Say why:

```text
/reject <task-id> "The draft assumes a settlement date that was never supplied." --as "<your name>"
```

## Wednesday — one thing finishing starts the next

Work often moves in steps. When advice is ready, the office team needs to know.
You can make Arturo send a note inside the system. Arturo calls that note an
**Event**.

```text
/event rule add --when task.completed --job "Client Advice" --publish "Advice ready for filing"
/event rule list
```

This is a fixed rule. Arturo uses it once for each Task that can trigger it.
The AI model cannot send the Event by itself.

A Function must be running if it is to act on Events. Start Practice
Administration:

```text
/function start "Practice Administration"
/function inspect "Practice Administration"
```

A running Function watches for Events. It may make its own Tasks. “May” is the
key word. If no Event fits, it does nothing. That is right. It is not a fault.

Check what happened:

```text
/events
/tasks
```

## Thursday — handing work between responsibilities

One team may need help from another team. Arturo calls this **delegation**.
It means: “Please do this part for us.”

Start Client Intake first. Then ask it to help Client Advice:

```text
/function start "Client Intake"
/delegation request "Prepare a plain-English summary of the supplied clauses for a client who is not a lawyer." --from "Client Advice" --to "Client Intake"
/delegation list
```

The receiving Function must be running first. If it cannot act, Arturo will
refuse the request. Client Advice still owns the final result. The work moves.
The duty to check it does not move.

You can also save a lesson for future work. Arturo calls this **Memory**:

```text
/memory add "Clients consistently misread the settlement-date clause; explain it in plain English every time." --scope "Harbour Legal"
/memory
```

A person typed this note. That does not make it a proven fact. Arturo keeps it
marked as a person's note. It does not turn it into checked evidence.

## Friday — what actually happened

At the end of the week, the lawyer needs to see what happened. One person
cannot hold all of that in their head.

```text
/overview
/health "Client Advice"
/timeline
/events
/approvals
```

`/timeline` lists the week in order. It shows Tasks, approvals, Events,
Schedules, and Memory changes.

Read `/health` with care. It only sums up results that Arturo recorded. A
healthy Function means its Tasks finished. It does not mean the advice was
right. It does not mean a client got good service. If no work finished, Health
may say `Unknown`. That is the honest answer.

## When the week does not go smoothly

If work seems stuck, look for the reason:

```text
/tasks all
/task inspect <task-id>
/timeline
```

A Task may wait for a long time for two common reasons:

- No Worker in the Function can do the kind of work the Task asks for.
- The local AI model is not running.

If a Function is no longer needed, you can remove it:

```text
/function remove "Practice Administration"
/workers remove "Matter Administrator"
```

Arturo will refuse if unfinished work still needs the Function or Worker.
Removal does not delete history. Old Tasks, approvals, Events, and Timeline
records stay. They still show who or what did the work.

If you no longer want a Schedule, remove it:

```text
/schedule list
/schedule remove <schedule-id>
```

This stops future runs. It keeps the record of past runs.

## Verify

Check each point:

- `/schedule list` shows both Schedules and their time zones.
- `/approvals` and `/approval-status` show who made each choice.
- `/task inspect` marks AI output as unchecked, not as a proven fact.
- `/event rule list` shows the fixed rule. `/events` shows what it sent.
- `/delegation list` shows Client Advice still owns the result.
- `/timeline` shows the week in order.
- No result claims that Arturo sent email, filed papers, contacted a client,
  or gave legal advice.


## Backup check

- A backup folder alone is not a complete backup. Copy the auto-provisioned `approval-signing-secret` separately, while Arturo is stopped.
- Restore database and secret as a pair, then verify. See [Backup and recovery](../../../docs/BACKUP_AND_RECOVERY.md).

## Safe completion condition

You have finished safely when you can see the whole week and check it later.
Work ran at set times. A person had to approve key work. One finished Task
could start the next step. Each AI result is marked as unchecked.

That does not make any result safe to use as legal advice. A qualified lawyer
must check each draft before a client sees it. Arturo helped organise the
week. It did not practise law. A finished Task is not a checked Task.

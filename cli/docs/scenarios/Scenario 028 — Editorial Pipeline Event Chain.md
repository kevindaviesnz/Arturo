# Scenario 028 — Editorial pipeline: one completed Task triggers the next

## Goal and boundary

Lumen Press is a fake publisher. In Arturo, the business is called an
**Enterprise**. Here, the Enterprise is Lumen Press.

A manuscript is a book draft. An author sends it to a publisher. An editor
then checks if it may fit. That check is called an assessment.

Lumen Press wants a clear hand-off. First, the assessment Task ends. Then
Arturo posts a note for the production team. Production means making the
book ready to print or share.

That note is called an **Event**. An Event says that something happened.
Other work can watch for it. Here, the Event says `Manuscript assessed`.

The hand-off is deterministic. That means Arturo follows a fixed rule. The
same finished Task gives the same Event. The AI model does not choose to
post it. The model cannot post the Event itself.

Use a synthetic proposal only. “Synthetic” means fake. Do not use a real
manuscript. Do not use a real author. Do not link a real publishing system.
This is a sandbox: a safe practice copy.

Arturo accepts nothing here. Arturo rejects nothing here. A person still
makes the editorial choice. The editor is the **principal** for that choice.
That means the editor is in charge and must answer for the result.

## Create, staff, and start two Functions

A **Function** is one area of work. This guide makes two Functions. One
assesses manuscripts. The other checks if production can start.

A **Worker** does work in a Function and can be AI or a person, and a
**Task** is one clear job.

Type these commands. Follow the prompts after each arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Lumen Press"
                       · "Publish carefully checked work, with an editor accountable for what runs."
                       · skip
/function            → 1 · "Manuscript Assessment"
                       · "Assess submitted manuscripts and prepare an accountable editorial recommendation."
                       · skip
/function            → 1 · "Production Readiness"
                       · "Prepare production-readiness checks once a manuscript is assessed."
                       · skip
/add-human-worker    → "Commissioning Editor" · 1 (signs off sensitive work) · skip
/function start "Manuscript Assessment"
/function start "Production Readiness"
/staff               → yes to each Worker it proposes
```

Be careful with `/reset`. It wipes the current local Arturo data for good, and you
cannot undo it, so skip `/reset` if you want to keep your work; a bare
`yes` deletes nothing.

Say `yes` to each Worker Arturo proposes; this is called staffing, and it
gives each Function Workers who can do Tasks.

Check that both Functions have started. One is Manuscript Assessment. The
other is Production Readiness.

## Add a deterministic event rule

Now add the fixed rule. Type the commands:

```text
/event rule add --when task.completed --job "Manuscript Assessment" --publish "Manuscript assessed"
/event rule list
```

The rule watches for one thing. It watches for a finished Task. The Task
must be in Manuscript Assessment. Then Arturo posts `Manuscript assessed`.

Check the rule list. It should show that rule. Arturo applies the rule once
for each finished Task that fits. It does not apply the rule again and
again for the same Task.

## Run the assessment and see the Event

Now make the assessment Task. Type the commands:

```text
/task                → 1 · "Assess a synthetic non-fiction manuscript proposal: audience fit, evidence and sourcing quality, structural issues, risks (legal, factual), and the editorial decisions a human must make. Do not accept or reject; synthetic proposal only." · 1 (Manuscript Assessment) · 1 (nothing to work from)
/approve <task-id> --as "<your name>"
/task inspect <task-id>
/events
/timeline
```

Wait before you approve the Task. First check `/tasks`. Wait until it says
**Blocked — awaiting approval**. Only then approve it.

Arturo needs a moment to set up the approval record, so if you act too
soon it may say there is nothing to approve yet.

Approval is a go-ahead that lets the Task run, but it does not mean the
result is right; sign-off comes later, when a named person reads the
finished result and accepts it.

This work is governed. That means Arturo keeps the approval and check
records. Read the full result with `/task inspect <task-id>`.

When the Task ends, check `/events`. It should show the new Event. The Event
should say `Manuscript assessed`. Then check `/timeline`. It should show
the steps in order.

Production Readiness watches Events. It may make its own work. It may make
no work. That depends on what it judges is needed. Do not treat new work
as proof that the book was accepted.

## Safe completion condition

You have finished safely when:

- the fake assessment Task has finished;
- Arturo posted one `Manuscript assessed` Event by the fixed rule; and
- a person still owns the editorial choice.

Nothing was accepted. Nothing was rejected. Nothing was published. A
qualified editor remains responsible.

# Scenario 007 — Climate evidence synthesis

## Goal and boundary

Pacific Climate Research Institute is a fake research institute. It wants a
lasting way to prepare briefing questions. The topic is coastal flooding in
New Zealand. “Synthesis” means bringing points together. Here, Arturo brings
questions together. It does not settle the science.

In Arturo, a business is called an **Enterprise**. One area of work is a
**Function**. A **Worker** does work in a Function. A Worker can be AI or a
person. A **Task** is one clear job.

Work can start from an **Event**. An Event is a signal that something
happened. For example, someone asked for a briefing.

Nothing real is connected here. No research papers. No maps or tide data. No
weather data. No government data. So Arturo cannot do a real review.

Use fake details only.

## Create, staff, and seed trusted context

“Seed” means add starting context. “Context” means background Arturo can use.
**Memory** is stored context. It can guide later work.

Start Arturo first, as the scenario guide README shows. After setup, check
for `Local only (qwen2.5:14b)`. You can also check with `/governance`.

Be careful with `/reset`. It wipes the local Arturo data for good. You cannot
undo it. Skip `/reset` if you want to keep your work. A bare `yes` deletes
nothing.

Type the setup commands. Follow the prompts after each arrow. The last two
commands add and show Memory:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Pacific Climate Research Institute"
                       · "Maintain useful, transparent, and uncertainty-aware climate evidence briefings."
                       · skip
/function            → 1 · "Climate Evidence Synthesis"
                       · "Frame coastal-risk evidence questions, distinguish supplied facts from uncertainty, and prepare work for scientific review."
                       · skip
/add-human-worker    → "Lead Scientist" · 1 (signs off sensitive work) · skip
/function start "Climate Evidence Synthesis"
/staff               → yes to each Worker it proposes
/memory add "Briefings must distinguish observed evidence, model projections, assumptions, and unresolved uncertainty." --scope "Climate Evidence Synthesis"
/memory
```

Reply `yes` to each Worker Arturo suggests. This is called staffing the
Function.

A person typed that Memory note. Arturo may use it as context. But it is
still an unchecked claim. It is not proof. It should guide the method. It
must not decide the science result in advance.

## Publish a briefing request

Now publish an Event. This tells Arturo a briefing was requested:

```text
/event publish "Coastal flooding briefing requested" --source "Climate Evidence Synthesis" --enterprise "Pacific Climate Research Institute"
/tasks
```

The Function is started and staffed. So Arturo checks the Event. It **may**
make a short Task. Or it may decide no Task is needed. That can be correct.
It is not a failure.

To make sure the briefing work happens, make the Task yourself. This is the
fixed, sure path.

Wait before you approve the Task. First check `/tasks`. The Task must say
**Blocked — awaiting approval**. “Approval” is the go-ahead to run. Arturo
needs a moment to set up the approval record. If you approve too soon, it may
say there is nothing to approve yet.

```text
/task                → 1 · "Frame the evidence questions for a coastal-flooding briefing for a specified New Zealand region: observed versus projected data needed, tide and storm-surge uncertainty, key assumptions, and what must be verified against primary sources. Do not invent figures or claim data access." · 1 (nothing to work from)
/approve <task-id> --as "<your name>"
/task inspect <task-id>
/events
```

Check the result. It should list evidence questions. It should list what is
still unknown. It must not invent figures. It must not claim Arturo read real
data.

## Inspect operations

```text
/health "Climate Evidence Synthesis"
/timeline
/memory
```

Check the Function's **Health**. Health shows how the work has gone so far.
It does not show that a climate claim is true.

The AI draft is unverified. Arturo must not learn from it on its own. A
person must check it first.

## Safe completion condition

You are done when Arturo makes a clear question list. The list must show gaps
in the proof. You must be able to trace how it was made.

Scientists must still do the real work. They must find the primary sources.
Primary sources are the original records. They must check and cite them.
They must review the briefing before anyone uses it.

# Scenario 001 — Solar customer education

## Goal

BrightSky Solar is a fake solar company. It wants a draft guide for home
owners. The guide will list what Auckland home owners should check first.
They check this before they think about home solar panels.

In Arturo, a business is called an **Enterprise**. One area of work is a
**Function**. A **Worker** does work in a Function. A Worker can be AI or a
person. A **Task** is one clear job.

A named person must sign off the draft. “Sign off” means the person reads the
finished draft and accepts it. Sign-off comes after the work is done. It is
not the same as the earlier go-ahead that lets a Task run.

Arturo has no web search here. It cannot publish the guide. So the draft must
say what it does not know. It must not invent prices or grants. It must not
invent payback times, rules, or output figures.

Use fake details only in this exercise. Do not paste real customer details.

## Why the setup comes first

Arturo will not make work for a business that is not set up. The business
also needs Workers in place. `/task create` will refuse until a Function
exists. That Function must also have a Worker. `/staff` gives Workers to a
Function. Just adding a Worker does not do that.

So even this one small job starts with setup. First the Enterprise. Then the
Function. Then `/staff`.

## Set up and staff the Function

Start Arturo first, as the scenario guide README shows. After setup, check
for `Local only (qwen2.5:14b)`. You can also check with `/governance`.

Be careful with `/reset`. It wipes the local Arturo data for good. You cannot
undo it. Skip `/reset` if you want to keep your work. A bare `yes` deletes
nothing.

Type each command on its own. Arturo will ask for the rest. The answers are
shown in order, after each arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "BrightSky Solar"
                       · "Help residential solar customers make good decisions with honest, uncertainty-aware information."
                       · skip
/function            → 1 · "Customer Education"
                       · "Produce bounded homeowner guides that separate general guidance from claims needing current local evidence."
                       · skip
/add-human-worker    → "Publication Reviewer" · 1 (signs off sensitive work) · skip
/staff               → yes to each Worker it proposes
/function start "Customer Education"
```

`/staff` asks the AI model to suggest Workers. So the names may differ each
run. The number of Workers may differ too. Say `yes` to each Worker it
offers. This is called staffing the Function.

## Create, approve, and read the guide

Type this command:

```text
/task                → 1
```

Then describe the work. Type these words:

> Prepare a concise homeowner guide to evaluating residential solar in
> Auckland. Separate general considerations from claims that require current
> local evidence, identify the evidence still needed, and finish with a
> pre-publication fact-check checklist. Do not invent current prices,
> incentives, payback periods, regulations, or performance figures.

Arturo will ask what the Task should work from. Choose `1`. It has all it
needs.

```text
/tasks
```

Wait until the Task says **Blocked — awaiting approval**. “Approval” is the
go-ahead to run. Arturo needs a moment to set up the approval record. If you
approve too soon, it may say there is nothing to approve yet.

Then approve the Task. Use the Task ID from `/tasks`. Read the result:

```text
/approve <task-id> --as "<your name>"
/task inspect <task-id>
```

The Task goes to a staffed Worker. It waits for approval. Your approval lets
it **run**. It does not let anyone publish the guide.

Check the finished result. It should say `Unverified model synthesis`. That
means the AI wrote a draft. No one has checked the facts yet. You can use
`/approval-status <task-id>` to see the rule that holds the Task.

## Ask a Worker about the result

Worker chat is read-only. “Read-only” means you can ask questions. The Worker
cannot take action for you. Use the Worker name shown by `/workers`:

```text
/workers
/chat "<worker-name>" "Which statements in the completed guide need external verification before publication?"
/chat history "<worker-name>"
```

Ask the Worker to publish the guide. Or ask it to email the guide. It should
say that read-only chat cannot do that.

## Verify

```text
/task inspect <task-id>
/timeline
```

Check each point:

- The Task shows `Completed`. Its evidence label is
  `Unverified model synthesis`.
- The draft splits general advice from claims that need local proof.
- The draft lists facts to check before anyone publishes it.
- The draft does not claim Arturo did web research.
- The draft does not claim Arturo published anything.


## Model routing check (from old Scenario 006)

Before you rely on a draft, check how Arturo picks AI models:

```text
/model-routing
```

- This command is read-only. It shows settings. It changes nothing and spends no tokens.
- Check local-first routing is in effect: Arturo tries the local model first.
- Outside escalation stays off unless every required setting is present.
- “Configuration ready” does not prove live provider quota or availability.
- A saved model choice can route later work. Approval to run does not prove cost, quality, or that no external model was used.

## Safe completion condition

You are done when Arturo makes a draft you can check. The draft must list
what proof is still missing. A named person must have approved the Task to
run.

A qualified person must still check every claim for customers. Publishing
needs its own checked process. Finishing a Task is not publishing.

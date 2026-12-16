# Level 2 — Koru Toys

## Events turn business signals into work

**Time:** approximately eight minutes.

**Purpose:** show that users do not need to type a task every time something
happens. When an Event arrives, Arturo examines it for running Functions and
decides whether bounded Tasks are needed.

## Start isolated state

From `cli/` (clear any earlier rehearsal folder first so `/overview` starts empty):

```bash
rm -rf .data/investor-02-koru-toys && mkdir -p .data/investor-02-koru-toys
ARTURO_DATA_DIRECTORY=.data/investor-02-koru-toys \
ARTURO_RUNTIME_DATABASE_PATH=.data/investor-02-koru-toys/runtime.db \
npm run ui
```

## Opening

> BrightPath showed one manually requested Task. Koru Toys shows the next layer:
> an operating company responding to a business signal.

## 1. Set up the Enterprise and Functions

Run `/setup` and answer the guided screens:

```text
/setup
```

1. **Step 1 of 4:** Name the business `Koru Toys`, mission `Create inclusive physical learning toys that support imaginative play.`, confirm the owner name, optional recovery email, and owner password.
2. **Step 2 of 4:** Keep two AI-allowed Functions (or skip the suggestions and add your own: `Product Development` with objective `Turn supplied product concepts into bounded physical-toy development requirements.` and `Learning Design` with objective `Assess supplied physical-toy concepts for play-based learning opportunities and limitations.`).
3. **Step 3 of 4:** Choose `1` (**Just me**) and add an AI worker for each Function.
4. **Step 4 of 4:** Choose `3` (**Finish setup for now**).

*(If you want to add either Function explicitly afterwards, run `/function` and choose `1`, then `/staff` to attach an AI worker.)*

Inspect your Functions and Workers:

```text
/functions
/workers
```

Arturo routes by capability. Worker names describe roles rather than model
brands.

## 2. Start both Functions

```text
/function start "Product Development"
/function start "Learning Design"
/function inspect "Product Development"
/function inspect "Learning Design"
```

> Starting a Function tells Arturo to evaluate organisational Events for that
> area. Starting it does not itself create work.

## 3. Publish one business Event

```text
/event publish "New tactile storytelling kit submitted for concept review" --source "Product Development" --enterprise "Koru Toys"
```

Read the evaluations. Model wording and the number of Tasks may vary. Do not
promise that both Functions will always create a Task.

**Give the signal enough substance.** Arturo evaluates whether an Event warrants
work for each running Function, and a thin signal is routinely — and correctly —
declined with a reason such as "insufficient information to create task". A
vague Event name produces two honest non-decisions and a flat demonstration.
Name the Event with the specifics a colleague would need, for example:

> New tactile storytelling kit submitted for concept review: fabric cube, ages
> 3+, six illustrated panels, intended for group play in early-learning
> settings.

If Arturo still declines for both Functions, show the recorded reasons rather
than retrying until the answer looks better. A recorded non-decision is the
product working.

Then inspect:

```text
/tasks
/events
/timeline
```

If a Task is still queued because its generated capability has no matching
Worker:

> Arturo has made the gap visible instead of silently assigning incompatible
> capacity.

Add a compatible Worker only when the displayed required capability justifies
it. For example:

```text
/add-ai-worker "Product Review Analyst" --archetype analyst
/staff
```

Registering the Worker makes it exist; `/staff` is what assigns it to the
Function that needs the coverage.

Wait briefly for the local model to finish, then inspect the relevant record
using `/task` → `2` (**Look at one task in full**), or directly:

```text
/task inspect <task-id>
```

## Explanation

- The user published one Event, not a list of tasks.
- Arturo evaluated relevance independently for each running Function.
- Tasks, non-decisions, routing, and results are inspectable.
- Generated work is bounded by the Function objective and supplied Event.
- Model-generated conclusions remain unverified unless supported separately.

## Close

> The first scenario organised one request. This scenario shows Arturo
> operating continuously: business signals can reach the right capabilities,
> create visible work, and preserve what happened.

## Takeaway

Arturo can translate a real organisational signal into capability-owned work
without requiring a founder to manually orchestrate every task.

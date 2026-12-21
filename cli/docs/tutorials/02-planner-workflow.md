# Tutorial 02 — Planner workflow

## Outcome

Use `/ask` for a finite objective that may require multiple roles. The planner is model-based; deterministic runtime controls validate and route its proposed structure.

## Prerequisite

Finish the [first 15 minutes](../first-15-minutes.md) guide first: Arturo
installed, a local model available, and one governed Task already seen
through approval and sign-off. The planner refuses until a business is set
up and staffed, so this exercise creates its own throwaway Enterprise and
Function first; for real work, use `/setup` as the first-15 guide shows.

Start Arturo from `cli/` in a new, empty throwaway data directory, with the
recommended model selected explicitly until the runtime default is aligned:

```bash
# macOS / Linux
ARTURO_DATA_DIRECTORY=.data/tutorial-02 ARTURO_LLM_MODEL=qwen2.5:14b npm run ui
```

```powershell
# Windows PowerShell
$env:ARTURO_DATA_DIRECTORY='.data/tutorial-02'; $env:ARTURO_LLM_MODEL='qwen2.5:14b'; npm run ui
```

```bat
:: Windows cmd
set ARTURO_DATA_DIRECTORY=.data\tutorial-02 && set ARTURO_LLM_MODEL=qwen2.5:14b && npm run ui
```

Check Arturo reports `Local only (qwen2.5:14b)` — on the startup governance
line once a business exists, or under `/governance`. On a
smaller machine, pull `llama3.2:latest` instead and set
`ARTURO_LLM_MODEL=llama3.2:latest` in the same place.

Do not run `/reset` in a new, empty throwaway directory — there is nothing to
wipe. If you reuse a directory instead, `/reset` is destructive and cannot be
undone: the owner signs in, Arturo offers a copy of signed records first
(type `no copy` to skip it), and you confirm by typing each business name
exactly as prompted — or `wipe everything` when there is no business. A bare
`yes` deletes nothing.

## Set up and staff the Function

Arturo will not create or run work until an Enterprise has a Function staffed
with an AI Worker **and** a person who can sign off. Registering Workers on
their own does not staff a Function — `/staff` does. Type each command on its
own; answers are shown in order after the arrow.

```text
/enterprise          → "Tutorial Practice"
                       · "Demonstrate governed synthetic work."
                       · q
/function            → 1 · "Planning"
                       · "Prepare bounded decision briefings from supplied evidence."
                       · skip
/staff               → 2 (Add a person) · "Your Name"
                       · 1 (Sign off work and give go-aheads)
                       → 7 (Have AI workers suggested)
                       · yes to each Worker it proposes
/function start "Planning"
/workers
```

`q` leaves the setup wizard once the business record exists; the steps below
finish the setup by hand. The AI Worker names `/staff` proposes are
model-generated, so they differ every run — accept what it offers. Wait for
**Staffing applied** before continuing.

## Commands

Registering extra Workers gives the planner a wider capability pool to
propose from; the staffed Function above is what lets work run.

```text
/add-ai-worker "Evidence Researcher" --archetype researcher
/add-ai-worker "Briefing Writer" --archetype creator
/add-ai-worker "Quality Reviewer" --archetype reviewer
/ask "Prepare a short decision briefing comparing three hypothetical community-event formats. Identify assumptions, accessibility considerations, evidence gaps, and a recommendation that remains conditional on supplied evidence."
/tasks
```

`/ask` stops at a plan (even if a local model replies in plain prose, Arturo
falls back cleanly to a single-step plan). Read it, then start it with the
workflow run ID `/ask` printed:

```text
/start <workflow-run-id> --type general
/tasks
/timeline
```

If a Task shows **Blocked — awaiting approval**, inspect it under
`/approvals` and approve it with `/approve <task-id> --as "Your Name"` before
waiting. Wait until each Task finishes, then inspect every material Task via `/task` → `2`
(**Look at one task in full**) or directly:

```text
/task inspect <task-id>
```

## Deterministic versus model behaviour

- The model interprets the objective and proposes work.
- Arturo validates the plan schema and Worker fields.
- Capability matching, policy evaluation, lifecycle state, and audit recording are deterministic runtime behaviour.
- Worker conclusions are model output, not hardcoded answers or verified evidence.

Use `/task create` instead when one known capability and one bounded Task are sufficient.

## Multi-role planned work (former Tutorial 003)

This section preserves the unique material from former Tutorial 003, merged into this planner-workflow tutorial in the Phase 3 documentation reconciliation.

### Outcome

Observe a planner coordinate organisational roles without confusing Worker names with people, model providers, or guarantees of expertise.

### Prerequisite

Continue in the same throwaway data directory as the first section, with
the Enterprise and Function already set up and staffed. Do not `/reset`
between sections: state accumulates, Worker names from earlier sections
remain registered, and Task IDs keep counting up.

### Commands

```text
/add-ai-worker "Market Evidence Researcher" --archetype researcher
/add-ai-worker "Launch Plan Writer" --archetype planner
/add-ai-worker "Launch Risk Reviewer" --archetype reviewer
/workers
/ask "Create a cautious launch-options briefing for a fictional educational product. Research requirements, planning assumptions, review criteria, uncertainty, and the human decisions still required must be explicit."
/tasks
```

`/ask` drafts the plan without executing it. Review the steps, then start the
run using the workflow run ID `/ask` printed:

```text
/start <workflow-run-id> --type general
/tasks
/timeline
```

Wait until each Task finishes, then inspect each Task ID via `/task` → `2`
(**Look at one task in full**) or directly:

```text
/task inspect <task-id>
```

### Verify

- The planner uses registered Workers when their capabilities fit.
- Tasks preserve routing reasons and evidence labels.
- No Worker claims to have contacted customers, searched the web, or launched a product.
- The workflow ends; it does not create an ongoing Function.

For continuous Event-driven operation, create an Enterprise and a Function, then start that Function as shown in the [terminal happy path](../mvp-happy-path.md) (the filename keeps its historical “MVP” name; it describes the shipped terminal).

## AI review and revision planning (former Tutorial 010)

This section preserves the unique material from former Tutorial 010, merged into this planner-workflow tutorial in the Phase 3 documentation reconciliation.

### Outcome

Ask the planner for bounded draft-and-review work, then inspect what was actually created rather than assuming a hidden loop exists.

### Prerequisite

Continue in the same throwaway data directory as the first section, with
the Enterprise and Function already set up and staffed. Do not `/reset`
between sections: state accumulates, Worker names from earlier sections
remain registered, and Task IDs keep counting up.

### Commands

```text
/add-ai-worker "Policy Draft Writer" --archetype creator
/add-ai-worker "Policy Draft Reviewer" --archetype reviewer
/ask "Create a short fictional equipment-check policy. Have the reviewer identify ambiguity, unsupported claims, and missing failure procedures. If revision is warranted, produce a revised draft and preserve the critique. Stop after one revision."
/tasks
```

`/ask` drafts the plan and stops. Read it, then start the run with the workflow
run ID `/ask` printed:

```text
/start <workflow-run-id> --type general
/tasks
/timeline
```

Wait until each Task finishes, then inspect each Task via `/task` → `2`
(**Look at one task in full**) or directly:

```text
/task inspect <task-id>
```

### Interpretation

The planner may propose separate creation, review, and revision steps, but its plan is model-generated and validation-bounded. Do not infer an iterative runtime merely from polished final prose. Verify actual Tasks and Timeline records.

For accountable human revision, use [Tutorial 05](./05-rejection-and-revision.md). For an ongoing Function that learns only from eligible evidence, use the Function, Event, Memory, and Health path in the [terminal happy path](../mvp-happy-path.md) (the filename keeps its historical “MVP” name; it describes the shipped terminal).

### Completion check

- Draft, critique, and any revision are traceable as Tasks.
- No exact reviewer conclusion is hardcoded in the tutorial.
- The result remains unverified model synthesis unless authoritative evidence was supplied.
- No publication or external action occurred.

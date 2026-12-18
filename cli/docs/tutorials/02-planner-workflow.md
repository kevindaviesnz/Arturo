# Tutorial 02 — Planner workflow

## Outcome

Use `/ask` for a finite objective that may require multiple roles. The planner is model-based; deterministic runtime controls validate and route its proposed structure.

## Prerequisite

Finish the [first 15 minutes](../first-15-minutes.md) guide first: Arturo installed, a local model available, and one governed Task already seen through approval and sign-off. This exercise registers Workers directly in a throwaway data directory; it does not set up an ongoing Enterprise and Function for real work — use `/setup` for that, as the first-15 guide shows.

## Commands

*(Run in a throwaway `ARTURO_DATA_DIRECTORY` if you have real data you want to keep — `/reset` wipes the active directory, including sign-offs and history, and cannot be undone.)*

```text
/reset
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

Wait until each Task finishes, then inspect every material Task via `/task` → `2`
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

Finish the [first 15 minutes](../first-15-minutes.md) guide first: Arturo installed, a local model available, and one governed Task already seen through approval and sign-off. This exercise registers Workers directly in a throwaway data directory; it does not set up an ongoing Enterprise and Function for real work — use `/setup` for that, as the first-15 guide shows.

### Commands

*(Run in a throwaway `ARTURO_DATA_DIRECTORY` if you have real data you want to keep — `/reset` wipes the active directory, including sign-offs and history, and cannot be undone.)*

```text
/reset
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

Finish the [first 15 minutes](../first-15-minutes.md) guide first: Arturo installed, a local model available, and one governed Task already seen through approval and sign-off. This exercise registers Workers directly in a throwaway data directory; it does not set up an ongoing Enterprise and Function for real work — use `/setup` for that, as the first-15 guide shows.

### Commands

*(Run in a throwaway `ARTURO_DATA_DIRECTORY` if you have real data you want to keep — `/reset` wipes the active directory, including sign-offs and history, and cannot be undone.)*

```text
/reset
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

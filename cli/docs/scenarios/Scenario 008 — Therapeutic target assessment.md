# Scenario 008 — Therapeutic target assessment

## Goal and boundary

NovaCure Therapeutics is a fake drug research company. It has two lasting
areas of work. They will work together on a made-up treatment target. A
“target” is what a possible treatment would act on.

In Arturo, a business is called an **Enterprise**. One area of work is a
**Function**. A **Worker** does work in a Function. A Worker can be AI or a
person. A **Task** is one clear job.

Translational Assessment owns the briefing. It delegates part of the work to
Evidence Synthesis. **Delegation** means one Function asks another to do a
clear piece of work. The first Function stays responsible.

No science databases are connected. No lab systems are connected. The
exercise must not give instructions you could carry out. No instructions to
make a drug. No dosing instructions. No experiment, animal, or clinical
instructions.

Use fake details only.

## Create and staff two Functions in one Enterprise

Start Arturo first, as the scenario guide README shows. After setup, check
for `Local only (qwen2.5:14b)`. You can also check with `/governance`.

Be careful with `/reset`. It wipes the local Arturo data for good. You cannot
undo it. Skip `/reset` if you want to keep your work. A bare `yes` deletes
nothing.

Type the setup commands. Follow the prompts after each arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "NovaCure Therapeutics"
                       · "Evaluate therapeutic research directions with scientific caution and accountable oversight."
                       · skip
/function            → 1 · "Evidence Synthesis"
                       · "Frame evidence requirements and uncertainty for nominated therapeutic targets."
                       · skip
/function            → 1 · "Translational Assessment"
                       · "Integrate bounded scientific inputs into traceable research-option briefings."
                       · skip
/add-human-worker    → "Research Lead" · 1 (signs off sensitive work) · skip
/function start "Evidence Synthesis"
/function start "Translational Assessment"
/staff               → yes to each Worker it proposes
```

`/staff` suggests Workers across both Functions. It also assigns them. Reply
`yes` to each Worker. This is called staffing the Functions.

The **receiving** Function must be ready. Here, that is Evidence Synthesis.
It must be started and staffed. If it is not, Arturo will refuse delegation
into it.

## Delegate bounded work

“Bounded” means kept within clear limits. Ask Evidence Synthesis to map the
gaps in the proof.

Wait before you approve the delegated Task. First check `/tasks`. The Task
must say **Blocked — awaiting approval**. “Approval” is the go-ahead to run.
Arturo needs a moment to set up the approval record. If you approve too soon,
it may say there is nothing to approve yet.

```text
/delegation request "Prepare a non-operational evidence-gap map for hypothetical Target X, including mechanism uncertainty, contradictory evidence, safety unknowns, and sources that require verification" --from "Translational Assessment" --to "Evidence Synthesis"
/delegation list
/delegation inspect <delegation-id>
/approve <task-id> --as "<your name>"
/task inspect <task-id>
/timeline
```

Copy two IDs from the delegation output. Copy the delegation ID. It is a
UUID, a long unique code. Copy the Task ID too.

The delegated Task matters. So Arturo holds it for sign-off. “Sign off” means
a named person reads the finished work and accepts it. Here, approve the Task
so it can run. Approval lets work run. It does not prove the result is right.

Translational Assessment asked for the work. It stays responsible. Evidence
Synthesis does the short Task. That does not move responsibility.

Check the result. It should list gaps and unknowns. It should list sources
that need checking. It must not give lab or clinical instructions.

## Important limitations

- Delegation works only between Functions in the same Enterprise.
- The receiving Function must be running. It must have a staffed AI Worker.
- “Completed” means the Task returned a result. It does not mean the science
  is correct.
- The AI draft is unverified. Arturo must not learn from it on its own.

## Safe completion condition

You are done when the delegation record is complete. It has a lasting ID. It
links to the Task. It names the receiving Worker. It shows the evidence
label. It ends with a completion **Event**. An Event is a signal that
something happened.

Qualified scientists must check every source. They must decide if any research
should go ahead.

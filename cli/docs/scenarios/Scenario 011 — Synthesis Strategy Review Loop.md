# Scenario 011 — Synthesis strategy review loop

## Goal and boundary

Asteria Therapeutics is a fake business. In Arturo, a business is called an
**Enterprise**. This is a planning exercise only, and no real lab work is
done. It shows one clear split. AI writes a draft. A named person checks it. The
person stays in charge of the decision.

First, you reject a weak draft. You reject it for a real flaw. Then you approve
a better draft. Last, a person signs off the planning checklist. “Sign off”
means a named person reads the finished work and accepts it.

The topic is made up, and it is a plan for a small-molecule programme. A
molecule is a tiny chemical unit, and no real chemical is named. No real way to
make one is asked for. None is given.

Arturo does not search papers here, and it does not search patents. A patent is
a legal right over an invention, and Arturo must not write lab steps. It must
not give amounts or settings. It must not claim anything is safe. If it does,
stop. Do not approve the work.

## Set up and staff the Function

Start Arturo first, as the scenario README shows. Check that it says `Local only
(qwen2.5:14b)`.

A **Function** is one area of work. Here, it is Strategy Review, and a
**Worker** does work in a Function. A Worker can be AI or a person. A **Task**
is one clear job.

Each scenario may start with `/reset`. This wipes your local Arturo data for
good, and you cannot undo it. Skip `/reset` if you want to keep your work. A
bare `yes` deletes nothing.

Type the setup commands. Follow the prompts shown after each arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Asteria Therapeutics"
                       · "Explore research strategy with scientific caution and accountable human oversight."
                       · skip
/function            → 1 · "Strategy Review"
                       · "Frame non-operational route-strategy criteria and route the planning checklist to accountable review."
                       · skip
/add-human-worker    → "Lead Scientist" · 1 (signs off sensitive work) · skip
/function start "Strategy Review"
/staff               → yes to each Worker it proposes
```

Say `yes` to each Worker Arturo proposes. This is called staffing the Function,
and it gives the Function Workers who can do the Tasks.

## Add governance, then reject a draft and approve a revision

“Governance” means the rules and records that control the work. First, add one
rule. The rule says analysis needs a go-ahead before it runs, and a go-ahead
lets a Task run. It does not mean the result will be right.

Then make the first Task. Reject it before it runs. Reject it because it lacks
clear stop rules, and it also lacks safety and patent checks. Last, make a
better Task. Approve that one to run. Then read the result:

```text
/governance policy add "Strategy analysis requires lead sign-off" --effect require-approval --capability "analysis"
/task                → 1 · "Analyse only the high-level route-strategy evaluation criteria for a hypothetical small-molecule programme, and the missing evidence and quality controls a reviewer would flag. Do not name a real target or provide executable chemistry, quantities, conditions, or laboratory instructions." · 1 (nothing to work from)
/approval-status <task-id>
/reject <task-id> "Criteria omit explicit stop criteria and independent safety and patent review; revise before analysis proceeds." --as "<your name>"
/task                → 1 · "Revised analysis: high-level route-strategy criteria plus explicit source-verification, independent review, patent review, and stop criteria. No real target, no executable chemistry, quantities, conditions, or laboratory instructions." · 1 (nothing to work from)
/approve <task-id> --as "<your name>"
/task inspect <task-id>
```

Wait first. Run `/tasks` until the Task says **Blocked — awaiting approval**.
Only then reject or approve it. Arturo needs a moment to set up the approval
record. If you act too soon, it may say there is nothing to approve yet.

Copy each Task ID from Arturo's output. Use it in place of `<task-id>`. Read the
full result with `/task inspect <task-id>`.

Check the result with care:

- It should stay at a high level. It should list ways to judge a plan.
- It should name missing evidence.
- It should name checks a reviewer would want.
- It must not name a real target.
- It must not give lab steps, amounts, or settings.

The two Tasks stay separate, and each one is a governed record. “Governed” means
Arturo kept the approval and check records. The better Task does not fix the
first one. The first Task still cannot run.

## Record the accountable planning decision

Now record the person's decision. A **Human Task** is a job for a person, not
for AI. The Lead Scientist owns this decision:

```text
/create-human-task "Planning checklist decision" "Decide whether the revised criteria are acceptable as a non-operational planning checklist and what independent reviews must precede any work. Do not authorise laboratory work."
/complete-human-task <human-task-id> "Accepted as a non-operational planning checklist only; independent safety, patent, and source verification are required before any research. No laboratory work authorised." --as "Lead Scientist"
/human-task <human-task-id>
/timeline
```

This decision accepts a planning checklist only, and it does not allow lab work.
Safety checks must come first. Patent checks must come first. Sources must be
checked too.

## What to verify

Check each point:

- The AI output is its own record.
- The rejection reason is its own record.
- The revised analysis is its own record.
- The human decision is its own record.
- The **Timeline** shows each step in order. The Timeline is Arturo's
  record of what happened. It should show creation and rejection. It
  should show the revised Task and its approval. It should show the
  human sign-off.
- No AI Worker is called the approving authority. Only a person can be.
- No lab steps were made or kept.

## Safe completion condition

You have finished safely when Arturo shows a clear revision loop. Each step can
be traced, and the planning criteria stay apart from the human decision.

Real research decisions stay with qualified people, and they must use checked
evidence. That means scientific evidence. It means safety evidence. It means
legal and patent evidence too.

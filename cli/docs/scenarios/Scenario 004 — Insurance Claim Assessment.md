# Scenario 004 — Insurance claim triage

## Goal and boundary

Southern Shield Insurance is a fake insurer. This is a fake claim exercise.
“Triage” means sorting what needs attention first. “Synthetic” means fake.

In Arturo, a business is called an **Enterprise**. One area of work is a
**Function**. A **Worker** does work in a Function. A Worker can be AI or a
person. A **Task** is one clear job.

Arturo may sort the questions and risks. But it has no policy wording. It has
no claim file or photos. It has no weather proof or repair quotes. It has no
fraud data or customer history.

Do not enter real claimant details. Do not enter real property details. This
exercise does not decide if the policy pays. It does not decide fraud. It
does not decide a settlement or what a person is owed.

The point is the **deterministic gate**. A gate is a checkpoint. Deterministic
means fixed. The rule works the same way each time. Sensitive work waits for
a named person. That person can reject the work. They reject it before anyone
treats AI output as a decision.

## Set up and staff the Function

Start Arturo first, as the scenario guide README shows. After setup, check
for `Local only (qwen2.5:14b)`. You can also check with `/governance`.

Be careful with `/reset`. It wipes the local Arturo data for good. You cannot
undo it. Skip `/reset` if you want to keep your work. A bare `yes` deletes
nothing.

Type the setup commands. Follow the prompts after each arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Southern Shield Insurance"
                       · "Handle claims consistently, fairly, and using sufficient evidence."
                       · skip
/function            → 1 · "Claim Triage"
                       · "Triage reported claims into evidence needs and coverage questions for an accountable claims manager."
                       · skip
/add-human-worker    → "Claims Manager" · 1 (signs off sensitive work) · skip
/function start "Claim Triage"
/staff               → yes to each Worker it proposes
```

Reply `yes` to each Worker Arturo suggests. This is called staffing the
Function. `/staff` records a safety rule. This Function's work needs a human
sign-off. “Sign off” means a named person reads the finished work and accepts
it. So the triage Task below is held before it runs.

## Queue a synthetic claim, then reject it

Make the Task. It uses fake facts only:

```text
/task                → 1 · "Using synthetic assumptions only, triage a reported storm-damage claim involving a roof, internal ceiling water damage, and a fence. List evidence required, possible coverage questions, vulnerability and fair-treatment considerations, and reasons an authorised claims manager must decide the next step. Do not decide coverage or allege fraud." · 1 (nothing to work from)
/approvals
/approval-status <task-id>
```

Check the Task. It should be held in **Awaiting approval**. “Approval” is the
go-ahead to run. The hold happens before any AI model call.

Now practise rejecting the Task. Reject it because proof is missing. Give the
reason when you reject it:

```text
/reject <task-id> "Policy wording, loss evidence, and customer-impact information are missing." --as "<your name>"
/approval-status <task-id>
/tasks
/timeline
```

You can also test the approved path instead. Make the Task again. Wait until
`/tasks` shows it blocked and waiting for approval. Then run
`/approve <task-id>`. Your approval lets the short triage run. It is not a
decision about cover.

Signed approvals and rejections use a local signing key. In offline local
mode, Arturo makes that key for you. Networked runs are different. They need
a valid external `APPROVAL_SIGNING_SECRET`. Or they need
`APPROVAL_SIGNING_SECRET_FILE`.

## What to verify

Check each point:

- The Task enters `Awaiting approval` before it runs. The gate is a fixed
  rule. It is not a judgement by the AI model.
- The rejection records your reason. It stops the Task from running.
  `/tasks` shows it rejected or blocked. It does not show it completed.
- No AI-written text is shown as a decision about cover.
- `/timeline` holds the policy, approval, and decision records.

## Safe completion condition

You are done when Arturo shows two things. It shows triage you can trace. It
shows the fixed gate in control.

A real claim needs an authorised claims professional. They must use the real
policy and proof. They must follow the law. They must treat the customer
fairly. They stay responsible for the real decision.

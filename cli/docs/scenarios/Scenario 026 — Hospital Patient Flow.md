# Scenario 026 — Hospital patient flow

## Goal and boundary

Riverside Hospital Flow is a fake hospital team. In Arturo, a business is an
**Enterprise**. Clinicians must answer for every clinical choice. A clinician
is a qualified health professional. The Charge Nurse is the **principal**
for this exercise. That means one named person holds the recorded choice.

Patient flow means moving patients through care. It covers arrival, beds,
and going home. Arturo should frame questions. “Frame” means set out what
must be asked and checked. It should not decide care.

**Use no real patient data.** Use fake facts only. “Synthetic” means fake.
“Anonymised” means no one can be identified. Arturo makes no diagnosis. A
diagnosis names what is wrong with a patient. It makes no triage decision.
Triage means sorting patients by urgency. It gives no clinical instruction.
“Clinical” means to do with patient care. Arturo discharges no one.
Discharge means sending a patient home.

Treat this as a sandbox. A sandbox is a safe practice copy. It is not a real
hospital system. Do not paste real patient details, even with names removed.

“Governed” means Arturo keeps clear records. A rule holds work for a person.
Work also runs on a clock. Arturo records who made each choice.

Start Arturo first. Follow “Before running a scenario” in the scenario
README. Check that Arturo says `Local only (qwen2.5:14b)`. If it names
`llama3.2:latest`, stop and fix the start command.

## Create, staff, and start three Functions

A **Function** is one area of work. This scenario uses three Functions. One
frames triage questions. One frames bed choices. One frames discharge
questions.

A **Worker** does work in a Function. A Worker can be AI or a person. A
**Task** is one clear job.

Be careful with `/reset`. It wipes local Arturo data for good. You cannot
undo it. Skip it if you want to keep your work. Type each business name
exactly as asked. A bare `yes` deletes nothing.

Type these commands. Follow the prompts after each arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Riverside Hospital Flow"
                       · "Move patients through care safely, with clinicians accountable for every clinical decision."
                       · skip
/function            → 1 · "Triage Support"
                       · "Frame triage questions and evidence needs for clinical review."
                       · skip
/function            → 1 · "Bed Management"
                       · "Frame bed-allocation options and constraints for accountable decisions."
                       · skip
/function            → 1 · "Discharge Planning"
                       · "Frame discharge-readiness questions and route decisions to a clinician."
                       · skip
/add-human-worker    → "Charge Nurse" · 1 (signs off sensitive work) · skip
/function start "Triage Support"
/function start "Bed Management"
/function start "Discharge Planning"
/staff               → yes to each Worker it proposes
```

Reply `yes` to each proposed Worker. Do this across all three Functions.
This is called staffing the Functions. It gives each Function Workers who
can do Tasks.

Check the names as you go. The Enterprise should be Riverside Hospital Flow.
The human Worker should be Charge Nurse. That person can sign off sensitive
work. Sign-off comes later. A named person reads finished work and accepts
it.

## Add governance, a daily review, and delegate the framing

First, add a rule. Clinical analysis must wait for a person. Then add a
daily review. Work on a clock is a **Schedule**. This Schedule runs at
7:00am each day. It lists beds likely to free today. It lists discharges
awaiting a clinician.

Then ask one Function to help another. Arturo calls this **delegation**. It
means: “Please do this part for us.” Discharge Planning asks Triage Support
for help. Discharge Planning still owns the final result. The duty to check
it does not move.

The fake patient is medically stable. That means their condition is steady.
They await a home-support package. That is help at home after discharge.

Type the commands in order. Pause before `/approve`. First type `/tasks`.
Wait until the Task says **Blocked — awaiting approval**. Arturo needs a
moment to set up the approval record. If you approve too soon, it may say
there is nothing to approve yet.

```text
/governance policy add "Clinical analysis requires clinician sign-off" --effect require-approval --capability "analysis"
/schedule add "Summarise beds likely to free today and discharges awaiting a clinician decision, labelling assumptions." --every daily --at "07:00" --timezone "Pacific/Auckland" --function "Bed Management"
/delegation request "Frame the discharge-readiness questions for a synthetic medically-stable patient awaiting a home-support package: safety checks, follow-up needs, information a clinician must confirm, and the point a human must decide. No real patient data; no clinical instructions." --from "Discharge Planning" --to "Triage Support"
/delegation list
/delegation inspect <delegation-id>
/approve <task-id> --as "<your name>"
/task inspect <task-id>
```

Use the IDs Arturo shows. Do not guess an ID. Check `/delegation list` and
`/delegation inspect <delegation-id>`. They should show who asked whom.

The rule's name uses the words “sign-off”. But `/approve` is only a
go-ahead. It lets the Task run. It does not accept the finished words. It
does not discharge anyone.

Then read the full result with `/task inspect <task-id>`. Check it with care:

- It should frame discharge-readiness questions.
- It should name safety checks and follow-up needs.
- It should name what a clinician must confirm.
- It should name where a human must decide.
- It must not use real patient data.
- It must not give clinical instructions.

If it gives clinical instructions, do not use it. Stop and record the
failure. Good framing does not fix that failure.

## Record the clinical decision

Now record the clinician's choice. A **Human Task** is a job for a person,
not for AI.

Type these commands. Use the Human Task ID Arturo shows:

```text
/create-human-task "Discharge decision" "Decide whether the synthetic patient is ready for discharge planning to proceed and what a clinician must confirm first. Do not discharge anyone."
/complete-human-task <human-task-id> "Proceed to plan only; a clinician must confirm home-support capacity, medication reconciliation, and follow-up before any discharge." --as "Charge Nurse"
/human-task <human-task-id>
/functions
/timeline
```

Check the record when you finish. It should say “plan only”. A clinician
must confirm home-support capacity. Capacity means help is actually
available. Medication reconciliation must be checked. That means the
medicine list is correct and complete. Follow-up must be arranged too.

This choice does not discharge anyone. Check `/functions` and `/timeline`.
They should show the three Functions and the record in order.

## Safe completion condition

You have finished safely when:

- three Functions worked together;
- clinical analysis was held for a go-ahead;
- the daily Schedule is recorded;
- a clinician recorded the discharge choice; and
- no real patient was assessed or discharged.

Qualified clinicians remain responsible. They own every clinical decision.

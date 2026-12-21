# Scenario 020 — Clinical trial protocol framing

## Goal and boundary

Aurora Clinical is a fake trial team. In Arturo, a business is an
**Enterprise**. One named person must answer for each choice. That person is
the **principal** for this exercise. Here, the Ethics Chair holds that duty
for the ethics choice.

A clinical trial tests a treatment in people. A protocol is the written plan
for the trial. “Phase-1” means the first small stage in people. This scenario
only frames questions. “Frame” means set out what must be asked and checked.

Arturo must not produce patient data. It must not give doses. A dose is how
much medicine to give. It must not give procedures. Procedures are steps to
carry out on a person. It must not give clinical instructions. “Clinical”
means to do with patient care.

Use fake facts only. “Synthetic” means fake. Do not paste a real protocol.
Do not paste real patient details. Treat this as a sandbox. A sandbox is a
safe practice copy. It is not a real trial system.

“Governed” means Arturo keeps clear records. Rules can hold work for a
person. Arturo records who let work run. It records who made each choice.

Start Arturo first. Follow “Before running a scenario” in the scenario
README. Check that Arturo says `Local only (qwen2.5:14b)`. If it names
`llama3.2:latest`, stop and fix the start command.

## Create, staff, and start two Functions

A **Function** is one area of work. This scenario uses two Functions. One
frames protocol questions. One frames ethics and safety questions. “Ethics”
means what is right and fair for people in the trial.

A **Worker** does work in a Function. A Worker can be AI or a person. A
**Task** is one clear job.

Be careful with `/reset`. It wipes local Arturo data for good. You cannot
undo it. Skip it if you want to keep your work. Type each business name
exactly as asked. A bare `yes` deletes nothing.

Type these commands. Follow the prompts after each arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Aurora Clinical"
                       · "Design trials ethically, with independent human oversight of every protocol decision."
                       · skip
/function            → 1 · "Protocol Design"
                       · "Frame non-operational protocol questions and route them to accountable review."
                       · skip
/function            → 1 · "Ethics Framing"
                       · "Frame ethics and safety questions for nominated protocol drafts."
                       · skip
/add-human-worker    → "Ethics Chair" · 1 (signs off sensitive work) · skip
/function start "Protocol Design"
/function start "Ethics Framing"
/staff               → yes to each Worker it proposes
```

Say `yes` to each Worker Arturo proposes. This is called staffing the
Functions. It gives each Function Workers who can do Tasks.

Check the names as you go. The Enterprise should be Aurora Clinical. The
Functions should be Protocol Design and Ethics Framing. The human Worker
should be Ethics Chair. That person can sign off sensitive work. Sign-off
comes later. A named person reads finished work and accepts it.

## Add governance, then delegate the framing

First, add a rule. Analysis work must wait for a person. Then ask one
Function to help the other. Arturo calls this **delegation**. It means:
“Please do this part for us.”

Protocol Design asks Ethics Framing for help. Protocol Design still owns the
final result. The work moves. The duty to check it does not move.

The Task asks about hard trial topics. Inclusion rules say who may join.
Exclusion rules say who must not join. Consent means a person agrees with
full facts. Stopping rules say when a trial must pause or stop. Data
monitoring means watching results for safety signals.

Type the commands in order. Pause before `/approve`. First type `/tasks`.
Wait until the Task says **Blocked — awaiting approval**. Arturo needs a
moment to set up the approval record. If you approve too soon, it may say
there is nothing to approve yet.

```text
/governance policy add "Protocol analysis requires ethics sign-off" --effect require-approval --capability "analysis"
/delegation request "Frame the ethics and safety questions for a hypothetical phase-1 protocol: inclusion/exclusion uncertainty, consent risks, stopping rules, and data-monitoring needs. Non-operational only; no dosing, procedures, or clinical instructions." --from "Protocol Design" --to "Ethics Framing"
/delegation list
/delegation inspect <delegation-id>
/approve <task-id> --as "<your name>"
/task inspect <task-id>
```

Use the IDs Arturo shows. Do not guess an ID. Check `/delegation list` and
`/delegation inspect <delegation-id>`. They should show who asked whom.

The rule's name uses the words “sign-off”. But `/approve` is only a
go-ahead. It lets the Task run. It does not accept the finished words. It
does not approve a trial.

Then read the full result with `/task inspect <task-id>`. Check it with care:

- It should frame questions, not give instructions.
- It should cover consent risks and stopping rules.
- It should name data-monitoring needs.
- It must not give doses or procedures.
- It must not use real patient data.

If it gives clinical instructions, do not use it. Stop and record the
failure. Good framing does not fix that failure.

## Record the ethics chair's decision

Now record the Ethics Chair's choice. A **Human Task** is a job for a
person, not for AI.

Type these commands. Use the Human Task ID Arturo shows:

```text
/create-human-task "Ethics chair decision" "Decide whether the framing is adequate to plan a formal ethics submission, and list what independent safety and statistical review must precede it. Do not authorise any trial activity."
/complete-human-task <human-task-id> "Adequate for planning only; independent DSMB design, statistical review, and full ethics submission are required before any trial activity." --as "Ethics Chair"
/human-task <human-task-id>
/timeline
```

Check the record when you finish. It should say “planning only”. It should
require independent safety review. “Independent” means done by people outside
the team. A DSMB is an independent safety board. It watches trial safety.
Statistical review checks the numbers plan. A full ethics submission is also
required. That is a formal request to an ethics board.

This choice does not authorise trial activity. “Authorise” means give formal
permission. Check `/timeline` to see the choices in order.

## Safe completion condition

You have finished safely when:

- the ethics framing was delegated;
- Protocol Design kept ownership of the result;
- a person gave the go-ahead to run it;
- the Ethics Chair recorded a planning-only choice; and
- no trial activity was authorised.

Qualified investigators remain responsible. So do statisticians and the
ethics board. Investigators are the qualified people who run a trial.

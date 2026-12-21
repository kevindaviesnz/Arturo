# Scenario 027 — Bank lending review

## Goal and boundary

Kotuku Bank is a fake bank. In Arturo, a business is an **Enterprise**. One
named person must answer for each credit choice. That person is the
**principal** for this exercise. Here, the Credit Officer holds that duty.
Credit means lending money that must be repaid.

The bank wants a responsible-lending review framed. “Frame” means set out
questions, proof needs, and gaps. The review comes from a supplied document.
A person then decides the next step. Arturo approves nothing. It declines
nothing. “Decline” means refuse the loan.

The input is a fake loan summary. “Synthetic” means fake. Arturo has no real
applicant here. An applicant is a person asking for a loan. It has no credit
bureau link. A credit bureau holds records about borrowing. It has no
core-banking connector. That is the bank's main account system.

Treat this as a sandbox. A sandbox is a safe practice copy. It is not a real
bank system. Do not paste a real application or real bank records.

“Governed” means Arturo keeps clear records. A rule holds work for a person.
Arturo records which document was used. It records who made each choice.

Start Arturo first. Follow “Before running a scenario” in the scenario
README. Check that Arturo says `Local only (qwen2.5:14b)`. If it names
`llama3.2:latest`, stop and fix the start command.

## Set up and staff the Function

A **Function** is one area of work. Here, it is Credit Review. A **Worker**
does work in a Function. A Worker can be AI or a person. A **Task** is one
clear job.

Be careful with `/reset`. It wipes local Arturo data for good. You cannot
undo it. Skip it if you want to keep your work. Type each business name
exactly as asked. A bare `yes` deletes nothing.

Type these commands. Follow the prompts after each arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Kotuku Bank"
                       · "Lend responsibly, with evidence and a person accountable for every credit decision."
                       · skip
/function            → 1 · "Credit Review"
                       · "Frame credit-assessment questions and route decisions to an accountable credit officer."
                       · skip
/add-human-worker    → "Credit Officer" · 1 (signs off sensitive work) · skip
/function start "Credit Review"
/staff               → yes to each Worker it proposes
```

Say `yes` to each Worker Arturo proposes. This is called staffing the
Function. It gives the Function Workers who can do Tasks.

Check the names as you go. The Enterprise should be Kotuku Bank. The
Function should be Credit Review. The human Worker should be Credit
Officer. That person can sign off sensitive work. Sign-off comes later. A
named person reads finished work and accepts it.

## Register the supplied document as an Artefact

A fake summary lives at `cli/scenario_harness/assets/loan-summary.txt`. That
folder holds sample files for scenario guides.

An **Artefact** is Arturo's record of a real file. It is not the file itself.
It holds a stable ID and exact version. It holds a SHA-256 hash. A hash is a
fingerprint for exact bytes. Bytes are the exact contents of a file. If one
byte changes, the fingerprint changes.

First, add a rule. Credit analysis must wait for a person. Then register the
summary. “Register” means add its record to Arturo. Then inspect and verify
it. “Verify” here means check the hash still matches.

Type these commands:

```text
/governance policy add "Credit analysis requires officer sign-off" --effect require-approval --capability "analysis"
/artefact add "Synthetic loan summary" --enterprise "Kotuku Bank" --kind evidence --file "./scenario_harness/assets/loan-summary.txt" --created-by "Credit Officer"
/artefact inspect artefact-1
/artefact verify artefact-1@1
```

Check each step as you go. `/artefact inspect artefact-1` should show the
record. Look for the ID, version, and hash. `/artefact verify artefact-1@1`
should confirm the hash matches the file.

If verify fails, stop. The file may have changed. Do not frame a review from
it as if it were the same version.

## Frame, approve, and decide

Now make the review Task. It uses the fake summary only. Arturo must not
invent figures beyond the summary.

Affordability means whether repayments can be met. Income verification means
proof of income. Sensitivity to rate rises means what happens if interest
rates go up. Hardship means money trouble that makes repayments hard.

Type the commands in order. Pause before `/approve`. First type `/tasks`.
Wait until the Task says **Blocked — awaiting approval**. Arturo needs a
moment to set up the approval record. If you approve too soon, it may say
there is nothing to approve yet.

```text
/task                → 1 · "Using the synthetic loan summary only, frame a responsible-lending review: affordability evidence needed, income verification gaps, sensitivity to rate rises, hardship considerations, and the reasons a credit officer must decide. Do not approve or decline; do not invent figures beyond the summary." · 1 (nothing to work from)
/approve <task-id> --as "<your name>"
/task inspect <task-id>
/create-human-task "Credit decision" "Decide whether the application can proceed to a full assessment or what evidence is required first. Do not approve or decline the loan."
/complete-human-task <human-task-id> "Proceed to full assessment once income verification and a rate-rise sensitivity are provided; hardship indicators need a manual check." --as "Credit Officer"
/human-task <human-task-id>
/timeline
```

Use the IDs Arturo shows. Do not guess an ID. The rule's name uses the words
“sign-off”. But `/approve` is only a go-ahead. It lets the Task run. It does
not accept the finished words. It does not approve or decline a loan.

Read the full result with `/task inspect <task-id>`. Check it with care:

- It should name affordability proof still needed.
- It should name income-proof gaps.
- It should cover rate-rise sensitivity.
- It should cover hardship.
- It should name why a credit officer must decide.
- It must not invent figures.
- It must not approve or decline.

Then record the officer's choice. A **Human Task** is a job for a person,
not for AI. Here, the choice is narrow. The application may proceed to full
assessment only after more proof. “Assessment” means a full check of the
application. This choice does not approve the loan. It does not decline it.

Check the Human Task record when you finish. It should require income proof.
It should require a rate-rise sensitivity check. It should flag hardship
indicators for a manual check. Indicators are signs that need a closer look.
Check `/timeline` to see the choices in order.

## Safe completion condition

You have finished safely when:

- the review was framed from the exact supplied document;
- the Artefact hash was verified;
- analysis was held for a go-ahead;
- a person recorded the credit choice; and
- no loan was approved or declined.

The self-reported figures are unverified. “Self-reported” means the
applicant stated them. No one has checked them yet. A qualified credit
officer remains responsible. That officer must use verified evidence for the
lending decision.

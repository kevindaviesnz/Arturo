# Scenario 018 — Financial compliance monitoring: governance, schedule, and scoped Memory

## Goal and boundary

Kowhai Financial is a fake business. In Arturo, a business is called an
**Enterprise**. Compliance means following the rules that apply to you, and the
business wants regular compliance checks. Each check is gated, and that means a
person must give a go-ahead first. Each check runs on a clock, and a house rule
shapes the work too. The rule is about evidence.

Use synthetic assumptions only. “Synthetic” means fake, and an assumption is
something taken as true for now. No real transactions are connected, and a
transaction is one payment or transfer. No real customer data is connected, and
no real filings are connected. A filing is a report sent to a regulator. A
regulator is the body that enforces the rules.

Nothing here is compliance advice. Do not paste real customer data. Do not paste
real transactions.

## Set up and staff the Function

Start Arturo first, as the scenario README shows. Check that it says `Local only
(qwen2.5:14b)`.

A **Function** is one area of work. Here, it is Compliance Monitoring, and a
**Worker** does work in a Function. A Worker can be AI or a person. A **Task**
is one clear job.

Each scenario may start with `/reset`. This wipes your local Arturo data for
good, and you cannot undo it. Skip `/reset` if you want to keep your work. A
bare `yes` deletes nothing.

Type the setup commands. Follow the prompts shown after each arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Kowhai Financial"
                       · "Meet compliance obligations with evidence, scheduled review, and accountable sign-off."
                       · skip
/function            → 1 · "Compliance Monitoring"
                       · "Frame compliance-monitoring checks and route findings to an accountable compliance officer."
                       · skip
/add-human-worker    → "Compliance Officer" · 1 (signs off sensitive work) · skip
/function start "Compliance Monitoring"
/staff               → yes to each Worker it proposes
```

Say `yes` to each Worker Arturo proposes. This is called staffing the Function,
and it gives the Function Workers who can do the Tasks.

## Add governance, a house rule, and a weekly review

“Governance” means the rules and records that control the work. Add three
controls now. Then list the Schedule to check it:

```text
/governance policy add "Compliance analysis requires officer sign-off" --effect require-approval --capability "analysis"
/memory add "Never assert a control is effective without naming the evidence; list untested controls explicitly." --scope "Compliance Monitoring"
/schedule add "Review this week's compliance exceptions and list those needing officer escalation, labelling assumptions." --every friday --at "15:00" --timezone "Pacific/Auckland" --function "Compliance Monitoring"
/schedule list
```

These are three set-rule controls. Set rules work the same every time, and the
AI does not get to bend them.

1. A require-approval rule. Analysis waits for a go-ahead.
2. A scoped **Memory** note. Memory is a note Arturo keeps for later work.
   “Scoped” means it applies to one Function only. This note shapes the
   method. It is an assertion, not proof. An assertion is a claim someone
   made.
3. A **Schedule**. A Schedule makes a Task arrive at a set time. This one
   repeats each Friday at 15:00. The time zone is named in the command.

Check `/schedule list`. It should show the Friday review, and it should show the
time zone in plain sight. The scheduled Task cannot run early. It must wait for
its first due time.

## Draft, approve, and read the checklist

Now draft a monthly review checklist. AML means anti-money-laundering, and that
is stopping criminals from hiding dirty money. Approve the Task to run. Then
read the draft:

```text
/task                → 1 · "Using synthetic assumptions only, draft a monthly AML transaction-monitoring review checklist: thresholds to review, false-positive handling, escalation criteria, evidence to retain, and controls that remain untested. Do not claim access to real transactions or customer data." · 1 (nothing to work from)
/approve <task-id> --as "<your name>"
/task inspect <task-id>
/health "Compliance Monitoring"
/timeline
```

Wait first. Run `/tasks` until the Task says **Blocked — awaiting approval**.
Only then approve it. Arturo needs a moment to set up the approval record. If
you act too soon, it may say there is nothing to approve yet.

Your approval is a go-ahead, and it lets the Task **run**. It is not a sign-off.
Sign-off means a named person reads finished work and accepts it. Here, the
Compliance Officer signs off sensitive work.

Copy the Task ID from Arturo's output. Use it in place of `<task-id>`. Read the
full result with `/task inspect <task-id>`.

**Health** sums up recorded outcomes. Check it too. Health does not prove the
business complies, and it only shows what Arturo recorded.

## What to verify

Check each point:

- The Task waited for officer approval before it ran.
- The result names its evidence.
- The result lists controls not yet tested. A control is a check meant
  to stop or catch a problem. If it lists them, the house rule held.
- `/schedule list` shows the Friday review.
- The time zone is named in plain sight.
- The result is labelled `Unverified model synthesis`. That means the AI
  made a draft. No one has checked it yet.
- The draft claims no access to real transactions.
- The draft claims no access to customer data.

## Safe completion condition

You have finished safely when Arturo gives a gated checklist, and it is
scheduled. It is shaped by the evidence rule.

A qualified compliance officer stays responsible, and they must use real data.
They must apply the rules that fit their case. Every compliance decision stays
with them.

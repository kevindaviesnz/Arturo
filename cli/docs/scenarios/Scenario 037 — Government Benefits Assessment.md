# Scenario 037 — Government benefits assessment

## Goal and boundary

The Regional Support Agency is a fake government agency. In Arturo, the
business is called an **Enterprise**. Here, the Enterprise is the agency.

The agency helps people who may need support money. “Entitlement” means what
help a person may have a right to get. A “determination” is the final decision
about that help.

This scenario only frames the fair process. To frame a process means to set
out the questions and checks. It does not answer the final question.

A case manager must make each real decision. A case manager is the trained
person who handles a person's case. Arturo must never decide who gets help.

**Use no real people.** Use fully synthetic examples only. “Synthetic” means
fake. “Anonymised” means names and identifying details are removed. Arturo
identifies no one here.

The work is governed. “Governed” means Arturo keeps the rules, go-aheads, and
records. A person can then check what happened.

## Set up and staff the Function

A **Function** is one area of work. Here, it is Entitlement Framing. A
**Worker** does work in a Function. A Worker can be AI or a person. A **Task**
is one clear job.

Be careful with `/reset`. It wipes the current local Arturo data for good. You
cannot undo it. Skip `/reset` if you want to keep your work. A bare `yes`
deletes nothing. Type each business name exactly as Arturo asks.

Type the setup commands. Follow the prompts shown after each arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Regional Support Agency"
                       · "Assess entitlements consistently and fairly, with a person accountable for every determination."
                       · skip
/function            → 1 · "Entitlement Framing"
                       · "Frame entitlement-assessment questions and route determinations to an accountable case manager."
                       · skip
/add-human-worker    → "Case Manager" · 1 (signs off sensitive work) · skip
/function start "Entitlement Framing"
/staff               → yes to each Worker it proposes
```

Say `yes` to each Worker Arturo proposes. This is called staffing the
Function. It gives the Function Workers who can do the Tasks.

Check the names before you go on. The Enterprise should be Regional Support
Agency. The Function should be Entitlement Framing. The human Worker should
be Case Manager.

## Add governance and a fairness house rule

Now add a fixed rule and a house rule. The fixed rule is a governance policy.
It holds analysis work until a person gives a go-ahead.

A go-ahead lets a Task run. It does not mean the result is right. Sign-off is
different. Sign-off means a named person reads finished work and accepts it.
The policy name uses “sign-off”, but `/approve` below is only the go-ahead.

The house rule is saved as **Memory**. Memory is a note for future work. A
person typed the note. That does not make it checked evidence.

Type both commands:

```text
/governance policy add "Entitlement analysis requires case-manager sign-off" --effect require-approval --capability "analysis"
/memory add "Never determine entitlement or identify a real person; frame evidence needs, fairness checks, and appeal rights, and require a human for every determination." --scope "Entitlement Framing"
```

Check what you typed. The rule should cover `analysis`. The Memory note should
be scoped to Entitlement Framing. “Scoped” means it applies to that Function.

## Reject an identifying draft, then approve an anonymised one

A “hardship grant” is extra help for a person in money trouble. “Eligibility”
means whether a person meets the rules for help. “Vulnerability” means a
person may need extra care or support. “Appeal rights” means the right to ask
for a decision to be looked at again.

First, make a Task that asks only about process. Then reject that first draft
instruction. Reject it because the example could include identifying details.
The rejection reason stays on the record.

Then make a revised Task. The new Task must be fully fake and anonymised. It
must ask about evidence, fairness, and appeal rights. It must not decide who
gets help.

Type the commands in order. Pause before `/reject` and `/approve`. Wait until
`/tasks` shows the Task **Blocked — awaiting approval**. Arturo needs a moment
to set up the approval record. If you act too soon, it may say there is
nothing to approve yet.

Replace `<task-id>` with the ID Arturo shows. Replace `<your name>` with your
name:

```text
/task                → 1 · "Analyse, using a fully synthetic and anonymised example only, how a hardship-grant request should be assessed as a process: evidence needed, eligibility questions, fairness and vulnerability considerations, appeal rights, and why a case manager must decide. Do not determine eligibility or identify anyone." · 1 (nothing to work from)
/approval-status <task-id>
/reject <task-id> "Example includes identifying details; reframe as an anonymised process before analysis." --as "<your name>"
/task                → 1 · "Revised analysis, fully synthetic and anonymised: analyse only the assessment process, evidence needs, fairness checks, appeal rights, and the point a case manager must decide. No identities, no determination." · 1 (nothing to work from)
/approve <task-id> --as "<your name>"
/task inspect <task-id>
```

Check the result with `/task inspect <task-id>`. It should talk about process
only. It should not name a person. It should not say who is eligible. If it
does either, stop and record the failure. Do not use that result.

## Record the determination approach

A **Human Task** is a job for a person, not for AI. Here, the Case Manager
records the approach a real decision would need. This still decides no one's
help.

Type these commands. Replace `<human-task-id>` with the ID Arturo shows:

```text
/create-human-task "Determination approach decision" "Decide what evidence and fairness checks a determination requires and how appeal rights are communicated. Do not determine entitlement."
/complete-human-task <human-task-id> "Require verified income and circumstances, a documented fairness check, and a written appeal path before any determination. Planning only." --as "Case Manager"
/human-task <human-task-id>
/timeline
```

Check the Human Task record. It should require checked income and
circumstances. It should require a written fairness check. It should require
a clear appeal path. `/timeline` lists what happened, in order.

## Safe completion condition

You have finished safely when:

- the assessment is framed as a fair, anonymised process;
- the identifying draft was rejected, with the reason recorded;
- the revised fake example was approved to run and checked; and
- the Case Manager recorded the approach in a Human Task.

No determination was made. No one was identified. A trained case manager
applying the law and a fair process remains responsible.

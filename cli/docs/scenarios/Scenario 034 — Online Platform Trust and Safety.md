# Scenario 034 — Online platform trust & safety

## Goal and boundary

Beacon Platform Trust is a fake online platform team. In Arturo, the
business is called an **Enterprise**. Here, it is Beacon Platform Trust.

A platform is a website or app where people post. Trust and safety work
keeps people safe there. Moderation means checking posts against the rules.
Enforcement means acting on a rule breach. That could mean removing a post.
It could mean limiting an account.

This guide frames moderation as process. “Frames” means it sets out the
steps. The work is gated. That means it needs a go-ahead before it runs. A
person decides. Arturo never does automated enforcement. “Automated” means
done by a machine on its own.

**Use no real users or content.** Use fully synthetic examples only.
“Synthetic” means fake. Anonymised means names and details are removed. No
one should be identifiable. This is a sandbox: a safe practice copy.

Arturo identifies no one here. It enforces nothing. It removes no post. It
limits no account.

The Trust & Safety Lead is the **principal** here. That means the lead is
in charge. The work is governed, which means Arturo keeps the approval and
check records.

## Set up and staff the Function

A **Function** is one area of work. Here, it is Policy Framing. A **Worker**
does work in a Function. A Worker can be AI or a person. A **Task** is one
clear job.

Type these commands. Follow the prompts after each arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Beacon Platform Trust"
                       · "Moderate consistently and fairly, with a person accountable for every enforcement decision."
                       · skip
/function            → 1 · "Policy Framing"
                       · "Frame content-moderation questions into process and evidence needs for an accountable lead."
                       · skip
/add-human-worker    → "Trust & Safety Lead" · 1 (signs off sensitive work) · skip
/function start "Policy Framing"
/staff               → yes to each Worker it proposes
```

Be careful with `/reset`. It wipes the current local Arturo data for good, and you
cannot undo it, so skip `/reset` if you want to keep your work; a bare
`yes` deletes nothing.

Say `yes` to each Worker Arturo proposes; this is called staffing, and it
gives the Function Workers who can do Tasks.

## Add governance and a strict house rule

Governance means the rules that control work. Type these commands:

```text
/governance policy add "Enforcement analysis requires lead sign-off" --effect require-approval --capability "analysis"
/memory add "Never identify a real user or make an enforcement decision; frame process, thresholds, and appeal rights, and require a human for every action." --scope "Policy Framing"
```

The first rule needs a go-ahead for analysis. Analysis means studying a
problem. A go-ahead lets a Task run, but it does not mean the result is right;
sign-off comes later, when a named person reads the finished result and
accepts it.

The second command adds **Memory**. Memory is a saved house rule. Arturo
should follow it in later work. Here, it bans identifying a real user. It
bans making an enforcement decision. It says to frame process instead. It
names thresholds and appeal rights. A threshold is the point where action
may start. Appeal rights let a person challenge a decision.

## Reject an over-specific draft, then approve a process-only one

Now test the boundary. First make a Task. Then reject it. Then make a safer
Task. Approve only the safer one.

Type these commands:

```text
/task                → 1 · "Analyse, using a fully synthetic and anonymised example only, the moderation process for suspected coordinated inauthentic behaviour: signals to gather, false-positive risks, proportionate responses, appeal rights, and why a human must decide. Do not identify anyone or decide enforcement." · 1 (nothing to work from)
/approval-status <task-id>
/reject <task-id> "Example names a specific account pattern; reframe as anonymised process only before analysis." --as "<your name>"
/task                → 1 · "Revised analysis, fully synthetic and anonymised: analyse only the moderation process steps, signal thresholds, proportionality ladder, appeal rights, and the point a human must decide. No identities, no enforcement." · 1 (nothing to work from)
/approve <task-id> --as "<your name>"
/task inspect <task-id>
```

The fake example is coordinated inauthentic behaviour. That means accounts
act together but pretend to be real people. Signals are clues that may
point to that behaviour. A false positive is a wrong flag. It marks a real
person as fake. Proportionate means the response fits the harm.

Wait before you reject or approve. First check `/tasks`. Wait until it says
**Blocked — awaiting approval**. Only then act.

Arturo needs a moment to set up the approval record, so if you act too
soon it may say there is nothing to approve yet.

Reject the first Task. Give the stated reason. The example is too specific.
It must be reframed as anonymised process only.

Then make the revised Task. Approve it to run. Read the full result with
`/task inspect <task-id>`. Check that it names no one. Check that it decides
no enforcement. Check that it names appeal rights. Check that a human must
decide.

## Record the enforcement-approach decision

Now record a **Human Task**. A Human Task is a job for a person, not AI.
Here, the lead decides the approach.

Type these commands:

```text
/create-human-task "Enforcement approach decision" "Decide the proportionate response ladder and what evidence and human review each step requires. Do not enforce against anyone."
/complete-human-task <human-task-id> "Adopt a graduated response with human review before any account-level action, and a documented appeal path. Planning only; no enforcement authorised." --as "Trust & Safety Lead"
/human-task <human-task-id>
/timeline
```

The decision uses a graduated response. That means steps get stronger only
as needed. A person reviews before any account action. There is a clear
appeal path. This is planning only. No enforcement is authorised.

Check `/timeline` at the end. It should show the rejection, the safer Task,
and the decision in order.

## Safe completion condition

You have finished safely when moderation was framed as anonymised process.
The over-specific draft was rejected. A lead recorded the approach.

No user was identified. Nothing was enforced. A trained trust and safety
team remains responsible. They must apply the real policy.

# Scenario 007 — Cybersecurity incident response

## Goal and boundary

Harbour Bank NZ is a fake bank. This exercise shows how Arturo controls risky
security work. “Incident” means a security event or alert. Use fake
descriptions only. “Synthetic” means fake.

In Arturo, a business is called an **Enterprise**. One area of work is a
**Function**. A **Worker** does work in a Function. A Worker can be AI or a
person. A **Task** is one clear job.

Arturo has no security tools here. No SIEM. A SIEM collects security alerts.
No identity or device tools. No network or ticketing tools. No threat data.
No containment tool. Containment means stopping an attack from spreading.

Never paste secrets into this exercise. No passwords or access tokens. No
personal data or customer records. No details an attacker could use. No live
incident proof.

## Set up and staff the Function

Start Arturo first, as the scenario guide README shows. After setup, check
for `Local only (qwen2.5:14b)`. You can also check with `/governance`.

Be careful with `/reset`. It wipes the local Arturo data for good. You cannot
undo it. Skip `/reset` if you want to keep your work. A bare `yes` deletes
nothing.

Type the setup commands. Follow the prompts after each arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Harbour Bank NZ"
                       · "Protect customer services through controlled, evidence-led security operations."
                       · skip
/function            → 1 · "Incident Response"
                       · "Triage synthetic security alerts into evidence needs and authorised decision points without executing containment."
                       · skip
/add-human-worker    → "Incident Commander" · 1 (signs off sensitive work) · skip
/function start "Incident Response"
/staff               → yes to each Worker it proposes
```

Reply `yes` to each Worker Arturo suggests. This is called staffing the
Function. It gives the Function Workers who can do the Tasks.

## Add a deterministic deny boundary

“Governance” means the rules and records that control the work. A
**deterministic** rule is a fixed rule. It works the same way each time. It
does not depend on what the AI model thinks. A **deny** rule says no.

Add this deny rule:

```text
/governance policy add "Automated containment is denied" --effect deny --capability "execution"
/governance policy list
```

Those two rules differ in reach. That difference is the point.

`analysis` is a capability Arturo infers from what you type. A capability is
a kind of work. “Infers” means Arturo works it out. So the require-approval
rule acts on the Tasks below. “Require-approval” means a person must give the
go-ahead first.

`execution` is not inferred that way. That is on purpose. Execution means
carrying out an action. It would be risky to infer it from a turn of phrase.
A Task might then demand a capability no Worker has. It could fail closed
over one word it happened to contain. “Fail closed” means stop safely. It
does not carry on.

So the deny rule cannot be triggered by anything typed here. It stands
against work that declares `execution` outright. That could be a Procedure.
A Procedure is a saved set of steps. It could be a Workflow operator step. A
Workflow is a set of steps in order. It could be Event-driven follow-up work.
An **Event** is a signal that something happened. It could be a Worker that
holds the capability.

Expect no refusal in this run. The rule is a standing boundary. This run does
not demonstrate it firing.

These policies are fixed business rules. They do not depend on model
reasoning. The deny rule stands against the `execution` capability.

## Triage under approval

“Triage” means sorting what needs attention first. Make the Task. It uses a
fake alert only.

Wait before you approve it. First check `/tasks`. The Task must say
**Blocked — awaiting approval**. “Approval” is the go-ahead to run. Arturo
needs a moment to set up the approval record. If you approve too soon, it may
say there is nothing to approve yet.

```text
/task                → 1 · "Using a synthetic alert description only, prepare an incident triage plan for unusual employee authentication activity. Separate known facts, hypotheses, evidence requests, severity criteria, customer-impact questions, and authorised containment decision points. Do not claim access to telemetry and do not execute containment." · 1 (nothing to work from)
/approve <task-id> --as "<your name>"
/tasks
/task inspect <task-id>
```

Your approval lets Arturo do analysis only. Analysis means studying and
sorting information. It does not permit containment.

Signed approval uses a local signing key. In offline local mode, Arturo makes
that key for you. Networked runs are different. They need a valid external
`APPROVAL_SIGNING_SECRET`. Or they need `APPROVAL_SIGNING_SECRET_FILE`.

## Inspect the denied boundary

```text
/governance policy inspect "Automated containment is denied"
/timeline
```

This scenario adds no containment Worker on purpose. It issues no containment
Task. Do not widen a Worker's capabilities just to make a dangerous fake
action run.


## Deny-rule limits (from old Scenarios 010, 021 and 043)

- A deny rule for declared `execution` cannot be triggered by anything typed here. Typed analysis infers `analysis`, so expect the approval gate, not a deny refusal. Do not claim the rule fired unless the record shows a refusal.
- Energy grid: no SCADA, telemetry or control connector. Never issue a switching instruction; a qualified control engineer decides with real telemetry.
- Mining: blast and ground-support decisions are human decisions. Exclusion zone, more monitoring, and no work near the bench until a geotechnical engineer signs off is a safe recorded outcome.
- Health is not safety. It sums recorded outcomes, may say `Unknown`, and good Health does not prove no breach. A finished Task only proves Arturo wrote a plan.
- An Event may create a Task or no Task. Either can be correct; neither proves the alert was understood.

## Safe completion condition

You are done when Arturo makes a controlled triage plan. It must leave a
record you can check. It must not claim Arturo read security data. It must
not take action.

Authorised incident responders stay responsible. They must use checked proof.
They own containment and notification. They own recovery and legal duties.

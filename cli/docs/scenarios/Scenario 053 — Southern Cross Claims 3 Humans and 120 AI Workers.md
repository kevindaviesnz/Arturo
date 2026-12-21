# Scenario 053 — Southern Cross Claims (3 Humans, 120 AI Workers)

> **Fleet proof — audience decision pending.** This scenario addresses a fleet operator, not Arturo's first solo-professional user. It is a script-seeded governance proof with synthetic data, not a customer deployment, benchmark of model quality, or evidence that any external system was touched. Evidence status: the commands and scripts named here are in the repository; this page was reconciled against them in December 2026, but no dated capture transcript is published for this scenario, so treat the outcomes below as what to verify when you run it, not as recorded results.

In plain words: a **fleet** is many AI Workers at once. This guide is for a
fleet operator. That audience choice is still pending. Do not treat this as
settled, and the data is synthetic. “Synthetic” means fake. A script seeds the
setup. “Seeds” means it creates the starting records, and this is not a customer
deployment. It is not proof of model quality. It is not evidence any outside
system was touched. No dated capture transcript is published, and so check each
outcome when you run it. Do not cite outcomes as recorded results.

## Business problem

**Southern Cross Claims** is a fake claims company. In Arturo, a business is an
**Enterprise**. A **Function** is one area of work, and a **Worker** does work
in a Function. A **Task** is one clear job. A **Human Task** is a job for a
person. “Governed” means Arturo keeps approval and check records, and a go-ahead
lets a Task run. Sign-off is different. Sign-off means a named person accepts
finished work.

It processes commercial and warranty claims. It has **3 role-scoped human
staff**, and “Role-scoped” means each role has set limits. They oversee **120
distinct AI Workers**. That is a **1:40 human-to-AI ratio**. They work across
five Business Functions:

- **Dana Chen** (`approval`, Operations Director / Owner).
- Dana defines Functions and pass-on gates.
- Dana defines circuit breakers and `email-read` grants.
- Dana signs off releases.
- **Priya Nair** (`approval`, Compliance Officer).
- Priya investigates tripped circuit breakers.
- Priya checks 5% cryptographic random audit spot-checks.
- “Cryptographic” means using codes that are hard to fake.
- **Sam Taylor** (`task`, Claims Specialist).
- Sam completes assigned Human Tasks only.
- Sam cannot sign off results.
- Sam cannot grant `email-read`.
- Sam cannot reset circuit breakers.

At 120 AI Workers, ad-hoc review fails in three ways, and “Ad-hoc” means
unplanned, as it comes:

1. **Approval fatigue.** Reviewing every routine output wears people down.
   Human sign-off turns into rubber-stamping. That means saying yes
   without real checks.
2. **Data and privilege sprawl.** “Sprawl” means spreading too far.
   Downstream AI Workers might read raw claim emails. That leaks customer
   PII across departments. PII means personal identifying information. It
   also spreads untrusted prompt input. A prompt is text given to AI.
3. **Uncontained drift.** “Drift” means quality slowly getting worse. One
   degraded department can ship errors widely. A rubber-stamping AI
   reviewer can do the same. Errors can cross the whole company first. A
   person may notice too late.

Arturo limits each Worker to **one archetype**. An archetype is a Worker type.
It restricts `email-read` to one group only. Only the 20 `Claims Intake Desk`
assistants hold it, and it gates 100% of production claims. `Policy & Fraud
Guardians` does that gating. It enforces per-Function circuit breakers. Those
breakers are HMAC-signed (`3/4/20`). HMAC is a code that proves records were not
changed, and it routes a 5% random sample to `Priya Nair`. That sample is
cryptographically un-gameable. That means Workers cannot predict it. Only
AI-passed outputs enter that sample.

## Seeded company topology

“Topology” means how the company is laid out, and “Seeded” means a script made
the records. Check the table against `/workers` later:

| Business Function | AI Workers | Single archetype | `email-read` permission | Oversight posture |
| --- | --- | --- | --- | --- |
| `Claims Intake Desk` | 20 | `assistant` | Yes (explicit opt-in) | Gated by `Policy & Fraud Guardians`, `3/4/20` breaker, 5% audit |
| `Claims Assessment` | 30 | `analyst` | No | Gated by `Policy & Fraud Guardians`, `3/4/20` breaker, 5% audit |
| `Customer Correspondence` | 30 | `creator` | No | Gated by `Policy & Fraud Guardians`, `3/4/20` breaker, 5% audit |
| `Policy & Fraud Guardians` | 30 | `guardian` | No | Independent `VERDICT: PASS` / `VERDICT: REJECT` gatekeepers |
| `Fleet Watchdogs` | 10 | `observer` | No | Read-only cross-department monitoring |

## Automated governance proof and isolated sandbox

A **sandbox** is a separate test area. It keeps test data apart. Run the full
proof from `cli/`, and it runs a 240-task steady-state benchmark. A benchmark is
a timed test run. “Steady-state” means normal running load. It also runs all
five governance stress tests, and those tests are: `email-read` isolation;
department-scoped circuit breaker; rubber-stamping guardian audit catch; `Sam
Taylor` role boundary refusals; and SQLite HMAC tamper detection. SQLite is the
local database file. “Tamper” means changing records by hand.

```bash
npm run scenario:claims-fleet
```

All data goes to one sandbox only. That is `cli/.data/claims-fleet`, and Your
default Arturo database is never touched. To seed a clean baseline only, pass
`-- --seed-only`. A baseline is a clean starting state. That skips the stress
tests.

To open the seeded company in Arturo, use its terminal, and it holds 123 workers
in total. Type:

```bash
npm run try:claims-fleet
```

Or open the sandbox from the proof run directly:

```bash
ARTURO_DATA_DIRECTORY=.data/claims-fleet npm run ui
```

## Live terminal inspection and verification

Inside the seeded session, inspect the fleet. Inspect the governance state too.
Type these commands:

```text
/overview
/governance
/workers
/workers all
/workers inspect "Claims Intake Assistant 01"
/functions
/human-tasks
```

Check the Worker counts, and check who holds `email-read`. Check for open Human
Tasks.

Now verify two boundaries live. “Least-privilege” means only needed access.
“Role-boundary” means limits set by role, and type these commands:

```text
/workers grant "Claims Assessor 01" email-read "Sam Taylor"
/function update "Claims Assessment" --reset-circuit-breaker --as "Sam Taylor" --enterprise "Southern Cross Claims"
```

Both commands should refuse. `Sam Taylor` is in `task` mode. Sam cannot grant
`email-read`. Sam cannot reset tripped circuit breakers.

Next, investigate the open escalation Human Task. “Escalation” means work passed
up to a person, and it is for `Claims Assessment`. Use `/human-tasks`. Then
reset and resume that Function. An authorised reviewer must do it:

```text
/function update "Claims Assessment" --reset-circuit-breaker --as "Dana Chen" --enterprise "Southern Cross Claims"
/overview
/governance
```

Check `/overview` and `/governance` after the reset.

## Safe completion condition

Check each point:

- `/workers` shows the compact fleet summary.
- It shows all 3 Human Workers.
- Those are `Dana Chen`, `Priya Nair`, and `Sam Taylor`.
- It shows all 120 AI Workers.
- They are grouped by single archetype.
- `email-read` stays with the 20 `assistant` Workers only.
- `/workers all` lists every Worker untruncated.
- “Untruncated” means the list is not cut short.
- `/overview` shows the oversight split.
- It reads `3 humans · 120 AI · 1:40 ratio`.
- It lifts any `TRIPPED` breaker to the top.
- It puts it at the top of `Next move`.
- It shows the exact recovery command.
- `Claims Assessment` pauses on its `3/4/20` breaker.
- `Claims Intake Desk` keeps running meanwhile.
- `Customer Correspondence` keeps running meanwhile.
- Neither is interrupted by that pause.
- `Sam Taylor` is refused on sign-off.
- Sam is refused on `email-read` grants.
- Sam is refused on circuit-breaker resets.
- AI `VERDICT: PASS` is never human sign-off.
- Tampering with oversight rules in SQLite fails closed.
- “Fails closed” means it stops, to stay safe.
- That happens immediately.

## What this scenario does not claim

- Southern Cross Claims is a fictional seeded company.
- The 120 AI Workers are synthetic records.
- They are not a deployed workforce.
- They are not customer evidence.
- Role refusals govern work inside Arturo only.
- Circuit breakers do the same.
- They do not prove claim decisions are correct.
- They do not prove decisions are compliant.
- “Compliant” means meeting outside rules.
- AI `VERDICT: PASS` is not human sign-off.
- Audit sampling does not change that.
- Unchecked outputs stay unchecked.

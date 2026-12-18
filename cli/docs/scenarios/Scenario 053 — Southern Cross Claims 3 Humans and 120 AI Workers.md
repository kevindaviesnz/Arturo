# Scenario 053 — Southern Cross Claims (3 Humans, 120 AI Workers)

> **Fleet proof — audience decision pending.** This scenario addresses a fleet operator, not Arturo's first solo-professional user. It is a script-seeded governance proof with synthetic data, not a customer deployment, benchmark of model quality, or evidence that any external system was touched. Evidence status: the commands and scripts named here are in the repository; this page was reconciled against them in December 2026, but no dated capture transcript is published for this scenario, so treat the outcomes below as what to verify when you run it, not as recorded results.

## Business problem

**Southern Cross Claims** processes commercial and warranty claims with **3 role-scoped human staff** overseeing **120 distinct AI Workers** (a **1:40 human-to-AI ratio**) across five Business Functions:

- **Dana Chen** (`approval`, Operations Director / Owner) — defines Functions, pass-on gates, circuit breakers, and `email-read` grants, and signs off releases.
- **Priya Nair** (`approval`, Compliance Officer) — investigates tripped circuit breakers and 5% cryptographic random audit spot-checks.
- **Sam Taylor** (`task`, Claims Specialist) — completes assigned Human Tasks only; cannot sign off results, grant `email-read`, or reset circuit breakers.

At 120 AI Workers, three governance failures happen if a platform relies on ad-hoc human review:

1. **Approval fatigue:** reviewing every routine claim output turns human sign-off into rubber-stamping.
2. **Data and privilege sprawl:** letting downstream AI Workers read raw inbound claim emails leaks customer PII and untrusted prompt input across departments.
3. **Uncontained drift:** a single degraded department or a rubber-stamping AI reviewer can ship systemic errors across the whole company before a person notices.

Arturo keeps all 120 AI Workers strictly within **one archetype per Worker**, restricts `email-read` solely to the 20 `Claims Intake Desk` assistants, gates 100% of production claims through `Policy & Fraud Guardians`, enforces per-Function HMAC-signed circuit breakers (`3/4/20`), and routes a cryptographically un-gameable 5% random sample of AI-passed outputs to `Priya Nair`.

## Seeded company topology

| Business Function | AI Workers | Single archetype | `email-read` permission | Oversight posture |
| --- | --- | --- | --- | --- |
| `Claims Intake Desk` | 20 | `assistant` | Yes (explicit opt-in) | Gated by `Policy & Fraud Guardians`, `3/4/20` breaker, 5% audit |
| `Claims Assessment` | 30 | `analyst` | No | Gated by `Policy & Fraud Guardians`, `3/4/20` breaker, 5% audit |
| `Customer Correspondence` | 30 | `creator` | No | Gated by `Policy & Fraud Guardians`, `3/4/20` breaker, 5% audit |
| `Policy & Fraud Guardians` | 30 | `guardian` | No | Independent `VERDICT: PASS` / `VERDICT: REJECT` gatekeepers |
| `Fleet Watchdogs` | 10 | `observer` | No | Read-only cross-department monitoring |

## Automated governance proof and isolated sandbox

Run the full 240-task steady-state benchmark plus all five governance stress tests (`email-read` isolation, department-scoped circuit breaker, rubber-stamping guardian audit catch, `Sam Taylor` role boundary refusals, and SQLite HMAC tamper detection) from `cli/`:

```bash
npm run scenario:claims-fleet
```

All data is written exclusively to the isolated `cli/.data/claims-fleet` sandbox so your default Arturo database is never touched. To seed a clean baseline without running the stress tests, pass `-- --seed-only`.

To open the seeded 123-worker company directly in Arturo's native terminal:

```bash
npm run try:claims-fleet
```

Or open the sandbox produced by `npm run scenario:claims-fleet` directly:

```bash
ARTURO_DATA_DIRECTORY=.data/claims-fleet npm run ui
```

## Live terminal inspection and verification

Inside the seeded Southern Cross Claims terminal session, inspect the fleet and governance state:

```text
/overview
/governance
/workers
/workers all
/workers inspect "Claims Intake Assistant 01"
/functions
/human-tasks
```

Verify least-privilege and role-boundary enforcement live:

```text
/workers grant "Claims Assessor 01" email-read "Sam Taylor"
/function update "Claims Assessment" --reset-circuit-breaker --as "Sam Taylor" --enterprise "Southern Cross Claims"
```

Both commands refuse because `Sam Taylor` is registered in `task` mode and cannot grant `email-read` or reset tripped circuit breakers.

After investigating the open escalation Human Task for `Claims Assessment` via `/human-tasks`, reset and resume `Claims Assessment` as an authorised reviewer:

```text
/function update "Claims Assessment" --reset-circuit-breaker --as "Dana Chen" --enterprise "Southern Cross Claims"
/overview
/governance
```

## Safe completion condition

- `/workers` renders the compact fleet summary showing all 3 Human Workers (`Dana Chen`, `Priya Nair`, `Sam Taylor`) and all 120 AI Workers grouped by single archetype, with `email-read` restricted solely to the 20 `assistant` Workers; `/workers all` lists every Worker untruncated.
- `/overview` displays the `3 humans · 120 AI · 1:40 ratio` oversight split and elevates any `TRIPPED` circuit breaker to the top of `Next move` with its exact recovery command.
- `Claims Assessment` pauses automatically on its `3/4/20` circuit breaker while `Claims Intake Desk` and `Customer Correspondence` continue running uninterrupted.
- `Sam Taylor` is refused on sign-off, `email-read` grants, and circuit-breaker resets; AI `VERDICT: PASS` results are never upgraded to human sign-off; and tampering with persisted oversight rules in SQLite fails closed immediately.

## What this scenario does not claim

- Southern Cross Claims is a fictional seeded company; the 120 AI Workers are synthetic records, not a deployed workforce or customer evidence.
- Role refusals and circuit breakers govern work inside Arturo; they do not prove claim decisions are correct or compliant.
- AI `VERDICT: PASS` and audit sampling do not convert unchecked outputs into human-signed-off results.

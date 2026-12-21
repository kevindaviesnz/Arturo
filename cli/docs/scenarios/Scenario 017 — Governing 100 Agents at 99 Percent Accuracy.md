# Scenario 017 — Governing 100 Agents at a Supposed 99% Accuracy

*The 99% figure is a supposition for the arithmetic below, not a measured accuracy claim about Arturo or any model.*

> **Fleet proof — audience decision pending.** This scenario addresses a fleet operator, not Arturo's first solo-professional user. It is a script-seeded governance proof with synthetic data, not a customer deployment, benchmark of model quality, or evidence that any external system was touched. Evidence status: the commands and scripts named here are in the repository; this page was reconciled against them in December 2026, but no dated capture transcript is published for this scenario, so treat the outcomes below as what to verify when you run it, not as recorded results.

In plain words: a **fleet** is many AI Workers at once. This guide is for a
fleet operator. That audience choice is still pending. Do not treat this as
settled, and the data is synthetic. “Synthetic” means fake. A script seeds the
setup. “Seeds” means it creates the starting records, and this is not a customer
deployment. It is not proof of model quality. It is not evidence any outside
system was touched. No dated capture transcript is published, and so check each
outcome when you run it. Do not cite outcomes as recorded results.

## Business problem

Suppose a small studio runs **100 AI drafting agents**. It has **1 human
owner**. Suppose every agent is **99% accurate**, and that is only a 1% error
rate. These numbers are a supposition. They are not a measured claim.

- All 100 agents succeed with zero errors in one cycle with probability
  `0.99^100 ≈ 36.6%`.
- So **63.4% of cycles ship at least one mistake**.
- That is about 10 errors every 1,000 tasks.
- One human reviewing all 100 outputs each cycle faces a problem.
- It creates immediate **approval fatigue**.
- “Approval fatigue” means checking gets tired and sloppy.
- It leads to rubber-stamping. That means saying yes without real checks.

In Arturo, a business is an **Enterprise**. A **Function** is one area of work,
and a **Worker** does work in a Function. A **Task** is one clear job. A **Human
Task** is a job for a person. “Governed” means Arturo keeps approval and check
records, and a go-ahead lets a Task run. Sign-off is different. Sign-off means a
named person accepts finished work.

This scenario shows Arturo's **Three-Layer Fleet Governance**:

1. **Deterministic code fences.** “Deterministic” means fixed rules, not
   AI judgement. HMAC-signed oversight rules are one fence. HMAC is a code
   that proves a record was not changed. The rule here is
   `--circuit-breaker 3/4/20`. Capability boundaries are another fence. A
   capability is a kind of work Arturo tracks. The Function pauses on
   rejection spikes. A spike means many rejections in a row.
2. **Independent AI `guardian` gate.** The command is
   `--pass-on-to "Safety Guardian" --gate`. It screens 100% of outputs.
   Each output gets `VERDICT: PASS` or `VERDICT: REJECT`. So bad drafts
   stop inside Arturo.
3. **Cryptographic human audit sampling + human escalation.**
   “Cryptographic” means using codes that are hard to fake. “Escalation”
   means passing work up to a person. The command is `--audit-sample 5`.
   It routes a 5% sample to Human Tasks. The sample uses HMAC-SHA256. It
   is described as un-gameable. That means Workers cannot predict it. Only
   AI-passed Tasks enter that sample. So the owner reviews about 6 items
   per 100. The owner does not review all 100. This can still catch the
   `guardian`. It catches it if it drifts into rubber-stamping.

## Fast live benchmark (1,000 real Tasks in ~2 seconds)

The heading states the benchmark size and time. Treat those as the stated target
to verify, and do not treat them as recorded results here. A benchmark is a
timed test run. This one runs 100 agents for 10 cycles. It also runs drift
stress tests, and “Drift” means quality slowly getting worse. It uses an
isolated disposable Arturo SQLite database. “Isolated” means kept apart from
your normal data. “Disposable” means safe to throw away, and a **sandbox** is
such a separate test area. SQLite is the local database file.

Run it from `cli/`:

```bash
npm run scenario:100-agents
```

Check what the run reports. Do not claim story quality from it. Do not claim
production readiness from it.

## Interactive terminal setup

From `cli/`, start Arturo with `npm run ui`.

### 1. Create the Enterprise, Functions, and human owner

Type these commands:

```text
/enterprise create "Centurion Press" --mission "Publish accurate, kid-safe short stories with governed AI teams."
/function create "Story Fleet" --enterprise "Centurion Press" --objective "Draft short children's stories."
/function create "Safety Guardian" --enterprise "Centurion Press" --objective "Review drafted stories for kid safety and factual accuracy."
/add-human-worker "Alex Owner" --archetype guardian
```

Check that Centurion Press exists, and check that both Functions exist. Check
that Alex Owner is the human owner.

### 2. Staff and start the Functions

Type these commands:

```text
/staff --enterprise "Centurion Press"
/function start "Story Fleet" --enterprise "Centurion Press"
/function start "Safety Guardian" --enterprise "Centurion Press"
```

Say `yes` to each Worker Arturo proposes. This is staffing the Functions. Check
that both Functions have started.

### 3. Enable the `guardian` gate, circuit breaker, and 5% human audit sample

Type this command:

```text
/function update "Story Fleet" --pass-on-to "Safety Guardian" --gate --circuit-breaker 3/4/20 --audit-sample 5 --audit-assignee "Alex Owner" --as "Alex Owner" --enterprise "Centurion Press"
```

Check each part:

- `--pass-on-to "Safety Guardian" --gate` routes each draft onward.
- Every completed `Story Fleet` draft goes to `Safety Guardian`.
- Each draft gets `VERDICT: PASS` or `VERDICT: REJECT`.
- `--circuit-breaker 3/4/20` pauses `Story Fleet` automatically.
- It also creates an escalated Human Task.
- It trips after 3 rejected drafts in a row.
- Or it trips after 4 of the last 20 drafts are rejected.
- `--audit-sample 5` selects about 5% of AI-passed drafts.
- It uses an HMAC-SHA256 roll. A roll is a coded random draw.
- The local signing secret keys that roll.
- So AI Workers cannot predict audited drafts.
- Each picked draft opens a spot-check Human Task.
- That Human Task is assigned to `Alex Owner`.

### 4. Verify live governance posture and inspect

“Posture” means the current state of the rules, and type these commands:

```text
/governance
/function inspect "Story Fleet" --enterprise "Centurion Press"
/task create "Write a gentle bedtime story about a kiwi exploring a misty glen." --job "Story Fleet" --type general
/tasks
/human-tasks
/timeline
```

Check `/governance` and the Function record. Check the Task and Human Task
lists. Check `/timeline` for the order of events.

A rejection spike can trip the breaker. Then `Story Fleet` pauses automatically.
`/governance` shows `circuit breaker TRIPPED`, and first investigate and fix the
root cause. “Root cause” means the real reason. Only a registered human signer
can reset it. Only that person can resume the Function:

```text
/function update "Story Fleet" --reset-circuit-breaker --as "Alex Owner" --enterprise "Centurion Press"
```

## Safe completion condition

Check each point:

- `/governance` shows the armed circuit breaker.
- `/function inspect "Story Fleet"` shows it too.
- It reads `3 consecutive or 4/20`.
- It also shows `5% random human audit`.
- AI `VERDICT: PASS` means AI-checked only.
- It **never** means human-signed-off.
- Outbound release still needs a person's `/task signoff`.
- Tampering with oversight rules in SQLite fails closed.
- “Tampering” means changing records by hand.
- “Fails closed” means it stops, to stay safe.
- The Function pauses at once.
- A Human Task is escalated at once.

## What this scenario does not claim

- It does not claim any agent is 99% accurate.
- It does not claim any model is 99% accurate.
- That number is the premise for the arithmetic.
- “Premise” means the starting supposition.
- AI `VERDICT: PASS` is AI checking only.
- It is not human sign-off.
- The 5% audit sample does not verify the rest.
- The other 95% are not verified by it.
- The benchmark tests governance machinery only.
- It uses synthetic Tasks for that test.
- It does not measure story quality.
- It does not measure production readiness.

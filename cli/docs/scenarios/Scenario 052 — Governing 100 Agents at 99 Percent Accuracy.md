# Scenario 052 — Governing 100 Agents at a Supposed 99% Accuracy

*The 99% figure is a supposition for the arithmetic below, not a measured accuracy claim about Arturo or any model.*

> **Fleet proof — audience decision pending.** This scenario addresses a fleet operator, not Arturo's first solo-professional user. It is a script-seeded governance proof with synthetic data, not a customer deployment, benchmark of model quality, or evidence that any external system was touched. Evidence status: the commands and scripts named here are in the repository; this page was reconciled against them in December 2026, but no dated capture transcript is published for this scenario, so treat the outcomes below as what to verify when you run it, not as recorded results.

## Business problem

Suppose a small studio runs **100 AI drafting agents** with **1 human owner**, and every single agent is **99% accurate** (only a 1% error rate).

- The probability that all 100 agents succeed with zero errors in one cycle is `0.99^100 ≈ 36.6%`.
- That means **63.4% of cycles ship at least one mistake** (~10 errors every 1,000 tasks).
- Asking 1 human to manually review all 100 outputs per cycle creates immediate **approval fatigue** and rubber-stamping.

This scenario shows Arturo's **Three-Layer Fleet Governance**:

1. **Deterministic code fences:** HMAC-signed oversight rules (`--circuit-breaker 3/4/20`), capability boundaries, and automatic Business Function pause on rejection spikes.
2. **Independent AI `guardian` gate:** `--pass-on-to "Safety Guardian" --gate` screens 100% of outputs (`VERDICT: PASS` or `VERDICT: REJECT`) so bad drafts stop inside Arturo.
3. **Cryptographic human audit sampling + human escalation:** `--audit-sample 5` routes an un-gameable 5% HMAC-SHA256 random sample of AI-passed Tasks into Human Tasks so the owner reviews ~6 items per 100 instead of 100 — and still catches the `guardian` if it ever drifts into rubber-stamping.

## Fast live benchmark (1,000 real Tasks in ~2 seconds)

Run the full 100-agent × 10-cycle benchmark + drift stress tests against an isolated disposable Arturo SQLite database from `cli/`:

```bash
npm run scenario:100-agents
```

## Interactive terminal setup

From `cli/`, start Arturo with `npm run ui`.

### 1. Create the Enterprise, Functions, and human owner

```text
/enterprise create "Centurion Press" --mission "Publish accurate, kid-safe short stories with governed AI teams."
/function create "Story Fleet" --enterprise "Centurion Press" --objective "Draft short children's stories."
/function create "Safety Guardian" --enterprise "Centurion Press" --objective "Review drafted stories for kid safety and factual accuracy."
/add-human-worker "Alex Owner" --archetype guardian
```

### 2. Staff and start the Functions

```text
/staff --enterprise "Centurion Press"
/function start "Story Fleet" --enterprise "Centurion Press"
/function start "Safety Guardian" --enterprise "Centurion Press"
```

### 3. Enable the `guardian` gate, circuit breaker, and 5% human audit sample

```text
/function update "Story Fleet" --pass-on-to "Safety Guardian" --gate --circuit-breaker 3/4/20 --audit-sample 5 --audit-assignee "Alex Owner" --as "Alex Owner" --enterprise "Centurion Press"
```

- `--pass-on-to "Safety Guardian" --gate` routes every completed `Story Fleet` draft to `Safety Guardian` for `VERDICT: PASS` or `VERDICT: REJECT`.
- `--circuit-breaker 3/4/20` automatically pauses `Story Fleet` and creates an escalated Human Task if 3 consecutive drafts are rejected OR 4 of the last 20 drafts are rejected.
- `--audit-sample 5` selects ~5% of AI-passed drafts using an HMAC-SHA256 roll (keyed by the local signing secret, so AI Workers cannot predict which drafts get audited) and opens a spot-check Human Task assigned to `Alex Owner`.

### 4. Verify live governance posture and inspect

```text
/governance
/function inspect "Story Fleet" --enterprise "Centurion Press"
/task create "Write a gentle bedtime story about a kiwi exploring a misty glen." --job "Story Fleet" --type general
/tasks
/human-tasks
/timeline
```

If a rejection spike ever trips the circuit breaker, `Story Fleet` pauses automatically and `/governance` shows `circuit breaker TRIPPED`. After investigating and fixing the root cause, only a registered human signer can reset and resume it:

```text
/function update "Story Fleet" --reset-circuit-breaker --as "Alex Owner" --enterprise "Centurion Press"
```

## Safe completion condition

- `/governance` and `/function inspect "Story Fleet"` show the armed circuit breaker (`3 consecutive or 4/20`) and `5% random human audit`.
- AI `VERDICT: PASS` marks a draft as AI-checked, **never** human-signed-off — outbound release still requires a person's `/task signoff`.
- Tampering with persisted oversight rules in SQLite fails closed, pausing the Function and escalating a Human Task immediately.

## What this scenario does not claim

- It does not claim any agent or model is 99% accurate; that number is the premise that makes the fleet arithmetic bite.
- AI `VERDICT: PASS` is AI checking, not human sign-off, and the 5% audit sample does not make the other 95% verified.
- The benchmark exercises governance machinery on synthetic Tasks; it does not measure story quality or production readiness.

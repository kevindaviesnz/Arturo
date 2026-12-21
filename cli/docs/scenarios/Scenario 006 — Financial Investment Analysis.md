# Scenario 006 — Investment assessment

## Goal and boundary

Harbour Capital Partners is a fake investment firm. It wants to test a
structured review. “Structured” means set out in a clear order. The company
in the review is made up. It grows fast but makes no profit yet.

In Arturo, a business is called an **Enterprise**. One area of work is a
**Function**. A **Worker** does work in a Function. A Worker can be AI or a
person. A **Task** is one clear job.

Nothing real is connected here. No live accounts. No market data. No mandate
documents. A mandate says what the firm may invest in. No valuation inputs.
No portfolio exposures. No regulatory records.

The draft is not investment advice. It is not a valuation. It does not give
anyone authority to trade.

Use fake details only. Do not paste real account or client details.

## Check model-cost controls

Start Arturo first, as the scenario guide README shows. After setup, check
for `Local only (qwen2.5:14b)`. You can also check with `/governance`.

Be careful with `/reset`. It wipes the local Arturo data for good. You cannot
undo it. Skip `/reset` if you want to keep your work. A bare `yes` deletes
nothing.

First, check how Arturo picks AI models:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/model-routing
```

`/model-routing` is read-only. It only shows settings. It changes nothing.

Check two things. First, local-first routing is in effect. That means Arturo
tries the local model first. Second, outside escalation is off. Escalation
means sending work to an outside model. It stays off unless every required
setting is present.

“Configuration ready” does not prove live provider quota. Quota means how
much use is left. This command never changes settings. It never spends
tokens. Tokens are the units models use to measure text.

## Set up and staff the Function

Type the setup commands. Follow the prompts after each arrow:

```text
/enterprise          → 1 · "Harbour Capital Partners"
                       · "Make evidence-based investment decisions within mandate and risk appetite."
                       · skip
/function            → 1 · "Investment Assessment"
                       · "Build bounded diligence frameworks for candidate investments and route them to committee approval."
                       · skip
/add-human-worker    → "Investment Committee Chair" · 1 (signs off sensitive work) · skip
/function start "Investment Assessment"
/staff               → yes to each Worker it proposes
```

Reply `yes` to each Worker Arturo suggests. This is called staffing the
Function. `/staff` records a safety rule. This Function's work needs
committee sign-off. “Sign off” means a named person reads the finished work
and accepts it.

## Create, approve, and read the assessment

Make the Task. It uses made-up inputs only.

Wait before you approve it. First check `/tasks`. The Task must say
**Blocked — awaiting approval**. “Approval” is the go-ahead to run. Arturo
needs a moment to set up the approval record. If you approve too soon, it may
say there is nothing to approve yet.

```text
/task                → 1 · "Using hypothetical inputs only, assess a software company described as fast-growing and currently unprofitable. Build a decision framework covering evidence needed, unit economics, cash runway, concentration, governance, downside cases, valuation uncertainty, mandate fit, and reasons not to invest. Do not recommend a trade." · 1 (nothing to work from)
/approval-status <task-id>
/approve <task-id> --as "<your name>"
/tasks
/task inspect <task-id>
/timeline
```

Signed approval uses a local signing key. In offline local mode, Arturo makes
that key for you. Networked runs are different. They need a valid external
`APPROVAL_SIGNING_SECRET`. Or they need `APPROVAL_SIGNING_SECRET_FILE`.

Your approval lets this short analysis run. It does not approve an
investment. It does not prove the result is right.

## What to verify

Check each point:

- The Task is held for approval before the AI model runs.
- The result lists missing proof and uncertainty. It says
  `Unverified model synthesis`. That means the AI wrote an unchecked draft.
- The result does not claim current prices. It does not claim real financial
  statements. It does not claim the mandate was followed.
- Token use stays visible in the terminal. Model routing stays visible too.

## Safe completion condition

You are done when the exercise gives a clear framework. A framework is a
structured way to check a decision. You must be able to trace how it was
made.

An authorised investment committee stays responsible. They must use checked
information. They must follow the legal controls. They make every investment
decision.

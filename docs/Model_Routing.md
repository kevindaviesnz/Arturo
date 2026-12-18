# Local-First Model Routing

## Summary

Model routing means choosing which AI model handles a request.

Arturo runs **local-first** via Ollama by default. It can route to an approved
external cloud model (**Google Gemini**, **Anthropic Claude**, or **OpenAI GPT**)
only when that route is explicitly chosen or configured, permitted by the
business's signed practice setting (`externalModelsAllowed: true`), within the
process session call cap, and within any configured `/budget` spend limits.
External calls share prompt data with the chosen provider and may cost money.

Arturo enforces **two separate layers** of cost protection:

1. **Process-local session call cap** (`ARTURO_CLOUD_MODEL_MAX_CALLS_PER_SESSION`
   / `ARTURO_PAID_ESCALATION_MAX_CALLS_PER_SESSION`): bounds the number of
   external calls in a single running process (including failed attempts).
2. **Persistent SQLite cost ledger & HMAC-signed spend budgets (`/budget`)**:
   tracks token usage and estimated USD spend in `llm_usage_ledger` across
   restarts, enforces per-business daily and monthly USD limits (fail-closed on
   budget-row tampering), and supports per-Task spend approval thresholds.
   Estimated USD values come from Arturo's local pricing table and are an
   operational guardrail, not your provider's official invoice.

For automatic fallback, Arturo can use a local Ollama model for ordinary
generation and make a bounded external escalation after a deterministic
validation gate repeatedly fails.

The terminal describes this boundary as **external escalation** because an
approved remote model may be covered by a provider free tier. Existing
`ARTURO_PAID_ESCALATION_*` environment-variable names remain supported for
backward compatibility. Arturo's call cap is independent of provider billing
and applies to failed requests as well as successful ones.

The feature is opt-in and fail-closed. Without explicit configuration, Arturo behaves exactly as before and makes no external escalation calls.

## Current trigger

The first supported automatic trigger is:

```text
repeated-structured-output-failure
```

It applies where Arturo requires machine-validated JSON:

- staffing plans, after the initial local response and three local corrections fail;
- Runtime signal evaluation, after two local schema failures; and
- Runtime outcome measurement, after two local schema failures.

Ordinary Worker Jobs, Worker Chat, prose generation, strategic analysis, and successful local structured responses do not automatically escalate. Arturo does not ask a paid model merely because a response seems weak, uncertain, or important; those judgments are not yet backed by a sufficiently reliable deterministic gate.

## Configuration

Keep Ollama as the normal provider, with `qwen2.5:14b` as the recommended
local model (16 GB-class machine; `llama3.2:latest` is the smaller-machine
option). Set it explicitly until the runtime default is aligned:

```dotenv
ARTURO_LLM_PROVIDER=ollama
ARTURO_LLM_MODEL=qwen2.5:14b
```

Then configure every escalation control:

```dotenv
ARTURO_LLM_ROUTING_MODE=local-first
ARTURO_PAID_ESCALATION_ENABLED=true
ARTURO_PAID_ESCALATION_MODEL=your-approved-gemini-model
ARTURO_PAID_ESCALATION_MAX_CALLS_PER_SESSION=2
GEMINI_API_KEY=
```

Choose the paid model according to your provider account, data policy, quality evaluation, availability, and budget. Arturo deliberately does not silently select one.

Restart Arturo after changing environment configuration. Never commit a populated `.env` file or API key.

When `ARTURO_LLM_ROUTING_MODE=local-first`, Arturo forces ordinary calls through Ollama using `ARTURO_LLM_MODEL`, even if a conflicting global provider or Worker model is present. This prevents a stale provider setting from silently turning the normal tier into paid remote inference. `/model-routing` shows the effective local model.

## Choosing the model with `/model`

Model choice is a single interactive command, not a per-command switch. Run
`/model`, pick a number, and the choice applies to every model-backed command
(`/next`, `/staff`, `/suggest`, guided setup, Task execution) and is
remembered across sessions.

- Models already installed locally are listed first and are free to use.
- A configured local model that is not downloaded yet is offered with an
  explicit download confirmation (model files can be several GB).
- An external paid profile is clearly marked, requires an explicit yes that
  names the cost, and every call reserves from a fail-closed session cap
  (`ARTURO_CLOUD_MODEL_MAX_CALLS_PER_SESSION`, falling back to
  `ARTURO_PAID_ESCALATION_MAX_CALLS_PER_SESSION` when set, or a bounded default
  of 20 calls per session). Tasks belonging to a business are additionally
  blocked from external providers until that business's signed practice setting
  explicitly sets `externalModelsAllowed: true`. Arturo never routes to a paid
  model by default.

The built-in aliases are:

- `local-default`, which resolves to `ARTURO_LLM_MODEL`
- `premium-default`, when `ARTURO_PAID_ESCALATION_MODEL` is configured

Additional Ollama or Gemini aliases can be allow-listed with one JSON object:

```bash
export ARTURO_MODEL_PROFILES_JSON='{
  "local-review": {
    "provider": "ollama",
    "model": "qwen3:latest"
  },
  "premium-reasoning": {
    "provider": "gemini",
    "model": "your-approved-gemini-model"
  },
  "premium-independent-review": {
    "provider": "gemini",
    "model": "your-second-approved-gemini-model"
  }
}'
```

Examples:

```text
/model
/next "Arturo" --feedback "Use six independent capabilities."
/staff --instructions "Prefer the smallest compatible shared coverage."
```

A Gemini route is treated as external: every generation call reserves one
call from the existing hard session cap before network access. If validation
requires one repair attempt, that repair consumes another call.

## Inspecting the policy

`/models` is an alias of `/model` — both open the same chooser.

Use `/model-routing` for policy and budget detail:

```text
/model-routing
```

The output shows:

- routing mode;
- local provider and model;
- whether external escalation is enabled;
- external provider and configured model;
- maximum external calls for this process session;
- used and remaining calls;
- whether the complete configuration is ready;
- the reason configuration is fail-closed; and
- the most recent escalation reason.

It never displays the API key.

`Configuration ready: yes` means the required local configuration is present.
It does not prove that the provider currently grants quota, accepts the key, or
is available. Those conditions are checked only when Arturo makes a request.

## Hard call budget and persistent spend budgets (`/budget`)

Arturo reserves one call from the process-local session cap before making
external network I/O. A failed provider request therefore still consumes a
session allowance, preventing repeated network or provider failures from
bypassing the cap.

- **Session call counter:** Resets when Arturo restarts or `/reset` is used.
  `ARTURO_PAID_ESCALATION_MAX_CALLS_PER_SESSION` must be a non-negative integer;
  missing, invalid, negative, or zero values disable automatic escalation.
- **Persistent spend ledger & `/budget`:** Every cloud call is also recorded in
  SQLite (`llm_usage_ledger`) with input/output tokens and estimated USD cost.
  Use `/budget` to configure HMAC-signed per-business daily caps, monthly caps,
  and per-Task approval thresholds. Before any cloud model call or paid
  escalation runs, Arturo verifies the signed budget record and refuses
  fail-closed if the limit would be exceeded or the budget record was altered.
  Per-Task estimated cost is displayed in `/task inspect <task-id>`.

## What this controls—and what it does not

The current implementation provides:

- local Ollama generation by default;
- explicit opt-in cloud models via `/model` (Google Gemini, Anthropic Claude, OpenAI GPT) behind a per-business signed `externalModelsAllowed` fence;
- pre-call process session call caps (`ARTURO_CLOUD_MODEL_MAX_CALLS_PER_SESSION` / `ARTURO_PAID_ESCALATION_MAX_CALLS_PER_SESSION`);
- persistent SQLite token & estimated-USD ledger (`llm_usage_ledger`), HMAC-signed per-business daily/monthly budgets and per-Task approval thresholds (`/budget`), and per-Task estimated cost in `/task inspect`;
- one objective automatic escalation trigger (`repeated-structured-output-failure`);
- visible usage and last escalation reason; and
- fail-closed refusal when any required setting or budget check fails.

It does not yet provide:

- official provider invoice reconciliation (estimated USD figures come from Arturo's local pricing table);
- a maximum output-token pre-reservation;
- automated data-classification or PII redaction before external transfer;
- comparative scoring of local and external answers;
- automatic escalation based on model confidence; or
- a guarantee that an external response is correct.

The footer token count remains session observability. It is not a billing statement or spending limit.

## Privacy boundary

External escalation sends the repair prompt and relevant work context to the configured remote provider. That may include an invalid local response and validation error. Do not enable escalation for data that the provider and deployment are not authorized to receive.

The current router does not classify or redact sensitive data. Organizations should leave external escalation disabled unless their data-transfer policy permits it.

## Verification exercise

1. Start with escalation disabled.
2. Run `/model-routing`; confirm `Configuration ready: no` and a zero remaining budget.
3. Configure the five required escalation values and restart Arturo.
4. Run `/model-routing`; confirm the exact local and paid models and intended call cap.
5. Exercise only synthetic data first.
6. After any escalation, run `/model-routing` again and confirm the used count and declared reason.
7. Review provider-side usage separately; Arturo's counter is not provider reconciliation.

## Safe operating rule

Local-first routing is a cost and privacy control, not a quality guarantee. An external model remains model-generated output and must pass the same schema, evidence, Governance, approval, and human-review boundaries as any local response.

## Measuring a model on contract review

Before choosing which model reads client documents, measure it. From `cli`:

```bash
npm run eval:clauses                          # the model Arturo is set to use
npm run eval:clauses -- --model qwen2.5:14b   # a named local model
npm run eval:clauses -- --runs 3              # repeat, to see how steady it is
npm run eval:clauses -- --only held-out       # only the agreement nothing was tuned on
```

It puts every clause of three demonstration agreements (one lopsided, one
even-handed, and a mixed one held out from everything else, whose one-sided
clauses favour the customer) to the model exactly as Arturo's clause-by-clause step words it, and
scores the verdicts against a lawyer's answers in `src/evaluation/clauseAnswerKey.ts`.
It counts, separately, verdicts that are backwards (one-sided for the wrong party),
real problems missed, false alarms on fair clauses, and missing verdicts, and writes
a report under the data directory's `evaluations/` folder. Only the synthetic
agreements are sent. The answer key was written by the team and has not been
signed off by a lawyer; confirm it with one before quoting a score.


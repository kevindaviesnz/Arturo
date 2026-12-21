# Evidence

This directory holds captured Arturo sessions. **Evidence shows what one past
run looked like; it is not instructions.** Canonical instructions live in the
[scenario guide](../cli/docs/scenarios/README.md), tutorials and command
reference. Executable reproduction source lives in `cli/scenario_harness/plans/`.

## Current vs historical

- **Current evidence** would live under `evidence/scenarios/` and must be
  stamped with capture date, Arturo version, model, plan, guide link and
  limits. There is no current-evidence set yet; do not treat anything below
  as describing current behaviour.
- **Historical evidence** lives under `evidence/archive/`. The scenario
  transcripts there were captured in July 2026 against `worker-cli@0.5.0`
  with Ollama/`llama3.2:latest`, before v1. Wording, commands and defaults
  may be stale.
- **[Blueprints](./blueprints/README.md)** are public historical evidence:
  six captured sessions, one per business blueprint, with their limits stated
  in the index.

## Contents

- [Archived scenario transcripts](./archive/scenario-transcripts/v0.5.0-2026-07/README.md)
  — 50 wrapped captures under their old numbers, Scenarios 001–051. There
  is no old Scenario 012 transcript: that guide was manual/advanced and was
  not auto-captured. Current guides were renumbered in December 2026; use
  the scenario guide old number map to trace a capture to its current guide,
  merged core guide or sector appendix card.
- [Archived raw capture 013](./archive/raw-captures/transcript-013.md) —
  retained for failure/demo evidence not duplicated in wrapped form.
- [Archived investor transcripts](./archive/investor/README.md) — one
  canonical set (investor 01–04, governance, review).
- [Blueprints](./blueprints/README.md) — public evidence, Blueprints 1–6.

Current captures should use the recommended model, `qwen2.5:14b`, and stamp
it in the header. Historical archive captures on `llama3.2:latest` keep
their original stamps; do not restamp history to match the recommendation.

## Provenance and citation rules

Every evidence file carries a provenance header. Cite evidence with its
capture period, Arturo version and model — for example “old Scenario 013
transcript, July 2026, `worker-cli@0.5.0`, `llama3.2:latest`” — never as
proof of current behaviour. Model output in a capture is not verified fact.

When captures were archived in December 2026, control characters were
stripped and token values and personal absolute paths were redacted for
publication hygiene. No other wording was edited.

## Old locations

| Former location | Now |
|---|---|
| `scenario_testing/Scenario NNN — ….md` | `evidence/archive/scenario-transcripts/v0.5.0-2026-07/scenario-NNN-transcript.md` |
| `scenario_testing/blueprints/` | `evidence/blueprints/` |
| `cli/docs/scenarios/transcript 013` | `evidence/archive/raw-captures/transcript-013.md` |
| `cli/docs/scenarios/transcript investor-0N` | `evidence/archive/investor/investor-0N.md` |
| `cli/docs/investor-scenarios/` | canonical set in `evidence/archive/investor/`; divergent duplicates removed |
| other `cli/docs/scenarios/transcript NNN` raw captures | removed; wrapped archive counterpart remains, plan renumbered or retired with its guide |

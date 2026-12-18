# Current scenario evidence

No current-evidence set exists yet. Phase 5 may capture a small set here;
until then, do not treat the historical captures in
[`../archive/`](../archive/scenario-transcripts/v0.5.0-2026-07/README.md) or
the [blueprints](../blueprints/README.md) as describing current behaviour.

Harness producers (`run_wave.sh`, `run_batch.sh`, `run_regen.sh`) write new
captures to this directory as `scenario-NNN-transcript.md`, provenance-stamped
with date, Arturo version, model, plan, guide and limits, and sanitised at
capture. Capture on a 16 GB-class machine with the recommended model:

```bash
export ARTURO_LLM_MODEL=qwen2.5:14b
export ARTURO_EVIDENCE_MODEL=qwen2.5:14b
```

Producers default both variables to qwen; export both explicitly anyway so
the run and header cannot disagree. Provenance and citation rules:
[evidence index](../README.md).

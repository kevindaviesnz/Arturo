#!/usr/bin/env bash
# run_wave.sh "009|Retail feature assessment" "006|Manufacturing QA reject then approve" ...
# For each: run plan -> raw .txt -> current-evidence .md under
# evidence/scenarios/scenario-NNN-transcript.md (provenance-stamped and
# sanitised by txt_to_md.sh).
set -uo pipefail
cd "$(dirname "$0")/.." || exit 2
HARN=scenario_harness
TDIR="../evidence/scenarios"
mkdir -p "$TDIR"
for spec in "$@"; do
  n="${spec%%|*}"; name="${spec#*|}"
  echo "########## $n — $name ##########"
  raw="$TDIR/.raw-$n.txt"
  guide="$(basename "$(ls docs/scenarios/Scenario\ "$n"\ *.md 2>/dev/null | head -1)")"
  if ! "$HARN/run_scenario.sh" "$HARN/plans/$n.plan" "s$n" "$raw"; then
    echo "FAILED: scenario $n did not pass; no evidence published for it. Raw transcript kept at $raw" >&2
    exit 1
  fi
  ARTURO_EVIDENCE_PLAN="cli/scenario_harness/plans/$n.plan" \
  ARTURO_EVIDENCE_GUIDE="cli/docs/scenarios/$guide" \
    "$HARN/txt_to_md.sh" "$raw" "$TDIR/scenario-$n-transcript.md" "Scenario $n — $name"
  rm -f "$raw"
  echo "  -> evidence/scenarios/scenario-$n-transcript.md"
done
echo "WAVE DONE"

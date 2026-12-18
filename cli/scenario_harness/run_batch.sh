#!/usr/bin/env bash
set -uo pipefail
cd "$(dirname "$0")/.." || exit 2
# Fixed early-scenario batch. Publishes provenance-stamped current evidence
# under evidence/scenarios/ (previously wrote raw .txt to the removed
# the removed transcript directory via paths that no longer exist).
mkdir -p ../evidence/scenarios
declare -A NAMES=(
  [002]="Retail feature assessment"
  [003]="Legal contract review"
  [004]="Insurance claim triage"
  [005]="Discovery research framing"
  [006]="Investment assessment"
  [007]="Climate evidence synthesis"
  [008]="Cybersecurity incident response"
  [009]="Therapeutic target assessment"
  [010]="Security incident investigation"
  [011]="Synthesis strategy review loop"
)
for n in 002 003 004 005 006 007 008 009 010 011; do
  echo "########## RUNNING $n — ${NAMES[$n]} ##########"
  raw="../evidence/scenarios/.raw-$n.txt"
  guide="$(basename "$(ls docs/scenarios/Scenario\ "$n"\ *.md 2>/dev/null | head -1)")"
  scenario_harness/run_scenario.sh "scenario_harness/plans/$n.plan" "s$n" "$raw"
  ARTURO_EVIDENCE_PLAN="cli/scenario_harness/plans/$n.plan" \
  ARTURO_EVIDENCE_GUIDE="cli/docs/scenarios/$guide" \
    scenario_harness/txt_to_md.sh "$raw" \
      "../evidence/scenarios/scenario-$n-transcript.md" "Scenario $n — ${NAMES[$n]}"
  rm -f "$raw"
done
echo "ALL DONE"

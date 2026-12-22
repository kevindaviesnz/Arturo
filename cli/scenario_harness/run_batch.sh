#!/usr/bin/env bash
set -uo pipefail
cd "$(dirname "$0")/.." || exit 2
# Fixed core-scenario batch. Publishes provenance-stamped current evidence
# under evidence/scenarios/.
mkdir -p ../evidence/scenarios
declare -A NAMES=(
  [001]="Solar customer education"
  [004]="SaaS support triage on a schedule"
  [005]="HR policy drafting with house style"
  [006]="Manufacturing QA reject then approve"
  [007]="Cybersecurity incident response"
  [008]="Therapeutic target assessment"
  [009]="Retail feature assessment"
  [010]="Charity safeguarding intake"
  [011]="Newsroom fact-check desk"
  [012]="Telecom NOC event chain"
  [013]="Port logistics health"
  [014]="Cost estimation from an Artefact"
  [015]="Architecture artefact round trip"
  [016]="National emergency management"
)
for n in 001 004 005 006 007 008 009 010 011 012 013 014 015 016; do
  echo "########## RUNNING $n — ${NAMES[$n]} ##########"
  raw="../evidence/scenarios/.raw-$n.txt"
  guide="$(basename "$(ls docs/scenarios/Scenario\ "$n"\ *.md 2>/dev/null | head -1)")"
  if ! scenario_harness/run_scenario.sh "scenario_harness/plans/$n.plan" "s$n" "$raw"; then
    echo "FAILED: scenario $n did not pass; no evidence published for it. Raw transcript kept at $raw" >&2
    exit 1
  fi
  ARTURO_EVIDENCE_PLAN="cli/scenario_harness/plans/$n.plan" \
  ARTURO_EVIDENCE_GUIDE="cli/docs/scenarios/$guide" \
    scenario_harness/txt_to_md.sh "$raw" \
      "../evidence/scenarios/scenario-$n-transcript.md" "Scenario $n — ${NAMES[$n]}"
  rm -f "$raw"
done
echo "ALL DONE"

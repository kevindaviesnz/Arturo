#!/usr/bin/env bash
set -uo pipefail
cd "$(dirname "$0")/.." || exit 2
# Regenerates core scenarios as current evidence under evidence/scenarios/.
# Historical captures stay in evidence/archive/ with their old numbers.
declare -A N=(
 [001]="Solar customer education" [004]="SaaS support triage on a schedule"
 [005]="HR policy drafting with house style" [006]="Manufacturing QA reject then approve"
 [007]="Cybersecurity incident response" [008]="Therapeutic target assessment"
 [009]="Retail feature assessment" [010]="Charity safeguarding intake"
 [011]="Newsroom fact-check desk" [012]="Telecom NOC event chain"
 [013]="Port logistics health" [014]="Cost estimation from an Artefact"
 [015]="Architecture artefact round trip" [016]="National emergency management"
)
ORDER="001 004 005 006 007 008 009 010 011 012 013 014 015 016"
for n in $ORDER; do
  if ! scenario_harness/run_wave.sh "$n|${N[$n]}"; then
    echo "FAILED: regeneration stopped at scenario $n; later evidence not published." >&2
    exit 1
  fi
done
# 002 runs on the demo seed
echo "########## 002 (demo) ##########"
mkdir -p ../evidence/scenarios
if ! scenario_harness/run_scenario_demo.sh scenario_harness/plans/002.plan s002 "../evidence/scenarios/.raw-002.txt"; then
  echo "FAILED: scenario 002 did not pass; no evidence published for it." >&2
  exit 1
fi
guide="$(basename "$(ls docs/scenarios/Scenario\ 002\ *.md 2>/dev/null | head -1)")"
ARTURO_EVIDENCE_PLAN="cli/scenario_harness/plans/002.plan" \
ARTURO_EVIDENCE_GUIDE="cli/docs/scenarios/$guide" \
ARTURO_EVIDENCE_LIMITS="one captured run on the seeded demo Enterprise with synthetic state; model output is unverified and this capture is evidence, not instructions" \
  scenario_harness/txt_to_md.sh "../evidence/scenarios/.raw-002.txt" "../evidence/scenarios/scenario-002-transcript.md" "Scenario 002 — A week in a sole legal practice"
rm -f "../evidence/scenarios/.raw-002.txt"
echo "REGEN ALL DONE"

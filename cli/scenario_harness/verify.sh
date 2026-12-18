#!/usr/bin/env bash
# verify.sh [transcript-dir]
# Summarise health signals for each archived scenario transcript.
# Default: the historical v0.5.0 archive. Pass evidence/scenarios (relative
# to the repository root or absolute) to summarise current captures instead.
set -uo pipefail
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
TDIR="${1:-$REPO_ROOT/evidence/archive/scenario-transcripts/v0.5.0-2026-07}"
case "$TDIR" in
  /*) ;;
  *) TDIR="$REPO_ROOT/$TDIR" ;;
esac
cd "$TDIR" || { echo "no such transcript directory: $TDIR" >&2; exit 2; }
printf "%-46s %6s %6s %6s %6s %6s %6s\n" "scenario" "staff" "queued" "apprv" "compl" "human" "FAIL"
for f in scenario-*-transcript.md; do
  [ -f "$f" ] || continue
  staff=$(grep -c "Staffing applied" "$f" || true)
  queued=$(grep -c "Task queued" "$f" || true)
  apprv=$(grep -c "Approved by" "$f" || true)
  compl=$(grep -ciE "unverified model synthesis|status +completed" "$f" || true)
  human=$(grep -c "Human task completed" "$f" || true)
  fail=$(grep -cE "has no Worker assigned|No Functions are available|WARN: staffing not confirmed|<task-id>|<deleg-id>|<human-task-id>|<worker>|Worker chat failed|could not capture|policy not added|unknown executable|Not a command|◆ Usage" "$f" || true)
  name=$(echo "$f" | sed -E 's/^scenario-([0-9]+)-transcript\.md/\1/')
  printf "%-46s %6s %6s %6s %6s %6s %6s\n" "$name" "$staff" "$queued" "$apprv" "$compl" "$human" "$fail"
done

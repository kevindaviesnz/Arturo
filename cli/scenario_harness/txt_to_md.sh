#!/usr/bin/env bash
# Convert a raw scenario transcript (.txt) into a readable evidence .md:
#   txt_to_md.sh <raw.txt> <out.md> "<Title>"
# Provenance fields come from the environment so callers that know the plan
# and guide can stamp them exactly:
#   ARTURO_EVIDENCE_DATE, ARTURO_EVIDENCE_VERSION, ARTURO_EVIDENCE_MODEL,
#   ARTURO_EVIDENCE_PLAN, ARTURO_EVIDENCE_GUIDE, ARTURO_EVIDENCE_LIMITS
# The capture is sanitised at conversion: ANSI/control characters are
# stripped and token values and personal absolute paths are redacted.
set -euo pipefail
IN="$1"; OUT="$2"; TITLE="$3"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
VERSION="${ARTURO_EVIDENCE_VERSION:-}"
if [ -z "$VERSION" ]; then
  VERSION="$(sed -n 's/.*"version"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$SCRIPT_DIR/../package.json" | head -1)"
fi
DATE="${ARTURO_EVIDENCE_DATE:-$(date -u +%F)}"
MODEL="${ARTURO_EVIDENCE_MODEL:-${ARTURO_LLM_MODEL:-qwen2.5:14b}}"
PLAN="${ARTURO_EVIDENCE_PLAN:-not recorded — set ARTURO_EVIDENCE_PLAN}"
GUIDE="${ARTURO_EVIDENCE_GUIDE:-not recorded — set ARTURO_EVIDENCE_GUIDE}"
LIMITS="${ARTURO_EVIDENCE_LIMITS:-one captured run with isolated synthetic state; model output is unverified and this capture is evidence, not instructions}"
mkdir -p "$(dirname "$OUT")"
{
  echo "# $TITLE"
  echo
  echo "> **Current evidence — not instructions.**"
  echo "> Date: $DATE · Arturo version: $VERSION · Model: $MODEL"
  echo "> Plan: \`$PLAN\` · Guide: $GUIDE"
  echo "> Limits: $LIMITS."
  echo "> Captured by driving \`npm run ui\` via \`cli/scenario_harness/scenario_driver.exp\` with isolated state. Lines beginning \`arturo ›\` are prompts; \`◆\`/\`×\` are Arturo entries. Control characters, token values and personal paths were stripped/redacted at capture."
  echo
  echo '```console'
  # Drop driver scaffolding; strip ANSI/control; redact tokens/personal paths.
  grep -vE '^\[driver\]|^===NOTE:|^===> ' "$IN" \
    | perl -CSD -pe '
        s/\e\][^\a]*(?:\a|\e\\)//g;
        s/\e\[[0-9;?]*[ -\/]*[@-~]//g;
        s/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]//g;
        s/token=[^\s`\"'"'"'<>]+/token=<redacted>/g;
        s#/(?:Users|home)/[^\s`\"'"'"'<>]+#[personal path redacted]#g;
      ' \
    | sed -E 's/^ +$//' \
    | cat -s
  echo '```'
} > "$OUT"

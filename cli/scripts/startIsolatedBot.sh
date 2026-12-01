#!/usr/bin/env bash
# Creates a throwaway data folder under the system temp directory, writes the
# isolation marker (bot/botArgs.ts BOT_ISOLATED_MARKER), and starts bot mode.
# Auto mode will refuse to run without that marker.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
TMPDIR_ROOT="${TMPDIR:-/tmp}"
D="$(mktemp -d "${TMPDIR_ROOT}/arturo-bot.XXXXXX")"
node -e "require('fs').writeFileSync(require('path').join(process.argv[1], '.arturo-bot-isolated'), require('crypto').randomBytes(32).toString('hex'))" "$D"
export ARTURO_DATA_DIRECTORY="$D"
export ARTURO_RUNTIME_DATABASE_PATH="$D/runtime.db"
exec npx ts-node src/ui/lineInterface.ts bot --yes "$@"

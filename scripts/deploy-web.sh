#!/usr/bin/env bash
# Publish the read-only web replay (Stunt Board UI + one real recorded session) to Vercel.
#   SD_HOME=/path/to/recorded/home scripts/deploy-web.sh
# The live tool cannot run on Vercel (long-lived simulator/target sockets, native C core); this is a
# static snapshot of real host API responses, labelled as a replay in the UI.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${SD_HOME:?set SD_HOME to the StuntDouble home holding the recorded campaign}"
rm -rf ui/replay-public
uv run --project host python scripts/export-replay.py
(cd ui && npm run build:replay)
cd ui/dist-replay
npx -y vercel@latest link --yes --project stuntdouble
rm -f .env.local   # the CLI writes an OIDC token here; never ship it
npx -y vercel@latest deploy --prod --yes

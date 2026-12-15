#!/usr/bin/env bash
set -euo pipefail

if [ -z "${BETTER_AUTH_SECRET:-}" ]; then
  echo "missing BETTER_AUTH_SECRET" >&2
  exit 1
fi

# Bookmark and migrate D1 only after build-production.sh succeeded, so a failed
# build never mutates the production schema.
node scripts/cloudflare/d1-bookmark.mjs
node scripts/d1-migrate-production.mjs

printf 'BETTER_AUTH_SECRET=%s\n' "$BETTER_AUTH_SECRET" > .dev.vars
trap 'rm -f .dev.vars' EXIT

pnpm exec cf deploy --prebuilt --mode production --secrets-file .dev.vars
bash scripts/cloudflare/smoke-production.sh

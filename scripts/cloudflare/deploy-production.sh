#!/usr/bin/env bash
set -euo pipefail

if [ -z "${BETTER_AUTH_SECRET:-}" ]; then
  echo "BETTER_AUTH_SECRET must be set in the Cloudflare Workers Builds environment." >&2
  exit 1
fi

PREV_VERSION_ID="$(pnpm exec cf workers deployments list --worker baobivanphat-v3 --per-page 1 -q 2>/dev/null | node -e 'const s = require("fs").readFileSync(0, "utf8").trim(); if (!s) process.exit(0); try { const d = JSON.parse(s); console.log(d.deployments?.[0]?.versions?.[0]?.version_id ?? ""); } catch {}' || true)"

node scripts/cloudflare/d1-bookmark.mjs
node scripts/d1-migrate-production.mjs

{
  printf 'BETTER_AUTH_SECRET=%s\n' "$BETTER_AUTH_SECRET"
  if [ -n "${PRINT_PROFILE_JSON:-}" ]; then
    printf 'PRINT_PROFILE_JSON=%s\n' "$PRINT_PROFILE_JSON"
  fi
} > .dev.vars
trap 'rm -f .dev.vars' EXIT

pnpm exec cf deploy --prebuilt --mode production --secrets-file .dev.vars

if ! bash scripts/cloudflare/smoke-production.sh; then
  echo "Smoke check failed after deploy." >&2
  if [ -n "$PREV_VERSION_ID" ]; then
    echo "Rolling back baobivanphat-v3 to previous version $PREV_VERSION_ID..." >&2
    pnpm exec cf workers deployments create \
      --worker baobivanphat-v3 \
      --strategy percentage \
      --versions "[{\"version_id\":\"${PREV_VERSION_ID}\",\"percentage\":100}]" \
      --bypass-deployment-checks || echo "WARNING: automatic Worker rollback failed!" >&2
  else
    echo "No previous live version ID captured; skipping automatic Worker rollback." >&2
  fi
  echo "If a D1 migration ran, restore manually using the pre-deploy D1 bookmark printed above (cf d1 time-travel restore)." >&2
  exit 1
fi

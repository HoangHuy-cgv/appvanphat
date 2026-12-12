#!/usr/bin/env bash
set -euo pipefail

if command -v corepack >/dev/null 2>&1; then
  corepack enable
  corepack prepare pnpm@12.16.1 --activate
else
  npm install -g pnpm@12.16.1
fi

pnpm install --frozen-lockfile
# Deploy gate: a push to main must never deploy a tree that fails the repo gate.
# When GitHub already proved this commit (a merged PR whose head checks are
# green), the same pnpm check would be a duplicate. Ask GitHub first; if the
# proof is missing, run the gate. No token means the gate runs.
if node scripts/cloudflare/deploy-gate.mjs; then
  echo "deploy gate: GitHub already proved this commit."
else
  pnpm check
fi
node scripts/cloudflare/d1-bookmark.mjs
node scripts/d1-migrate-production.mjs
# Stamp public/version.json so production can prove which commit it serves.
node scripts/cloudflare/build-version.mjs
# Pin the mode explicitly: fail-closed config binds no dev bypass/seed secret
# outside development, and a production build must never pass that mode.
pnpm exec cf build --mode production

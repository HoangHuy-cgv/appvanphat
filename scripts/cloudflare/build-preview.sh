#!/usr/bin/env bash
set -euo pipefail

if command -v corepack >/dev/null 2>&1; then
  corepack enable
  corepack prepare pnpm@12.16.1 --activate
else
  npm install -g pnpm@12.16.1
fi

pnpm install --frozen-lockfile
# Pin the mode explicitly: fail-closed config binds no dev bypass/seed secret
# outside development, and a remote preview build must never pass that mode.
pnpm exec cf build --mode preview

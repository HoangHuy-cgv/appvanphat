#!/usr/bin/env bash
set -euo pipefail

if command -v corepack >/dev/null 2>&1; then
  corepack enable
  corepack prepare pnpm@12.16.1 --activate
else
  npm install -g pnpm@12.16.1
fi

pnpm install --frozen-lockfile
# Mode pinned: dev bypass/seed secret bind only in development mode.
pnpm exec cf build --mode preview

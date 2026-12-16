#!/usr/bin/env bash
set -euo pipefail

for attempt in 1 2 3 4 5; do
  ui=$(curl -sS -o /dev/null -w "%{http_code}" https://app.vanphat.io.vn/sign-in || echo 000)
  api=$(curl -sS -o /dev/null -w "%{http_code}" https://app.vanphat.io.vn/api/access/me || echo 000)
  echo "attempt=$attempt ui=$ui api=$api"
  if [ "$ui" = "200" ] && [ "$api" = "401" ]; then
    break
  fi
  sleep 3
  if [ "$attempt" = "5" ]; then
    echo "production smoke check failed (expected ui=200 api=401)" >&2
    exit 1
  fi
done

expected="${WORKERS_CI_COMMIT_SHA:-}"
if [ -z "$expected" ]; then
  expected=$(git rev-parse HEAD 2>/dev/null || true)
fi
if [ -z "$expected" ]; then
  echo "production version check failed: cannot resolve the expected commit (WORKERS_CI_COMMIT_SHA is unset and git rev-parse HEAD failed)" >&2
  exit 1
fi

commit=""
for attempt in 1 2 3 4 5; do
  live=$(curl -sS https://app.vanphat.io.vn/version.json || true)
  commit=$(printf '%s' "$live" | node -e 'let body="";process.stdin.on("data",(chunk)=>{body+=chunk;});process.stdin.on("end",()=>{try{const value=JSON.parse(body);if(typeof value.commit==="string")process.stdout.write(value.commit);}catch{}});' 2>/dev/null || true)
  echo "version attempt=$attempt commit=${commit:-unreadable}"
  if [ "$commit" = "$expected" ]; then
    echo "production version check: serving $commit"
    exit 0
  fi
  sleep 3
done

echo "production version check failed: expected commit $expected, version.json commit ${commit:-unreadable}" >&2
exit 1

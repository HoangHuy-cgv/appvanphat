# Stack, chosen 2026-11-03

This file is the decision.
One repository, one Worker, one deploy. The SPA and `/api/*` share an origin, so there is no CORS and one
auth cookie.

## 1. Four-layer architecture (100% Cloudflare free tier)

```
app/            Vite + React + TypeScript, built to static files
api/            one Worker entry, routes under /api/*
src/modules/    the modules in [docs/tech/module-spec.md §1](module-spec.md#1-directory-layout--discovery)
```

The Worker serves the built SPA through Static Assets and handles `/api/*`. Static Assets are free and do
not spend a Worker request. No server rendering, no VPS, no Docker, no Redis, and no separate proxy server to maintain.

| Architecture Layer              | Component                      | Choice (Cloudflare Free Tier)                                                                                                                                                                       | Why (Musk First-Principles for a factory this size)                                                                                                                                                                                                            |
| :------------------------------ | :----------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. Infrastructure**           | Edge Gateway & Routing         | Cloudflare Edge + Static Assets                                                                                                                                                                     | Replaces Nginx/Traefik/Docker; routes static SPA free and `/api/*` to the Worker (`workersDev: false`, `previewUrls: false`, `placement: { mode: "smart" }`)                                                                                                   |
| **1. Infrastructure**           | Relational Database            | Cloudflare D1 (SQLite; free-tier limits in §3)                                                                                                                                                      | Replaces self-hosted PostgreSQL + Redis; zero maintenance, plenty of capacity for this factory                                                                                                                                                                 |
| **1. Infrastructure**           | Object Storage                 | Cloudflare R2 (bound as `MEDIA`; free-tier limits in §3)                                                                                                                                            | Chosen for the return-photo and delivery-proof uploads that ship today, and for print design files so they never bloat the database. The bucket is `baobivanphat-v3-media` in `cloudflare.config.ts`; retention is the weekly code-owned sweep detailed in §3. |
| **1. Infrastructure**           | AI / Vector (Optional)         | Cloudflare Workers AI + Vectorize                                                                                                                                                                   | Ready on the same free account whenever AI features are needed                                                                                                                                                                                                 |
| **2. Backend**                  | Compute & API Router           | Cloudflare Workers (100k req/day) + Hono + TypeScript                                                                                                                                               | Sub-10ms cold start; shares end-to-end TypeScript types with the UI (`tsc --noEmit`)                                                                                                                                                                           |
| **2. Backend**                  | ORM & Migrations               | Drizzle ORM (`drizzle-orm`, `drizzle-kit`)                                                                                                                                                          | Type-safe SQL for D1 and `better-auth` tables without heavy runtime overhead                                                                                                                                                                                   |
| **3. Frontend**                 | Internal Admin UI              | React 19 + Vite SPA + React Router + plain CSS                                                                                                                                                      | Internal ERP needs no SEO/SSR; serves the desktop web screens for the four roles (`director`, `workshop_manager`, `accountant`, `sales`)                                                                                                                       |
| **3. Frontend**                 | Client-Side Print & PDF Engine | Lazy Typst WASM (`@myriaddreamin/typst-ts-web-compiler` pre-gzipped `.bin` + `@myriaddreamin/typst-ts-renderer`)                                                                                    | Compiles all 9 paper sheets in the browser into vector PDF + SVG preview (`0 ms` Worker CPU, `$0` cost); pre-gzipped compiler asset stays well below Cloudflare's 25 MiB Static Asset per-file limit                                                           |
| **4. Security & Observability** | Auth, Edge Protection & Audit  | Cloudflare WAF Free (VN geo-fence, auth rate limit, Bot Fight Mode) + isolate-cached `better-auth` keyed by D1 binding, URL, and secret + Workers Logs/Issues + D1 `change_log` & `sign_in_attempt` | Keeps 1-step phone+password login for 5–10 internal users while blocking edge abuse before Worker/D1 quotas, plus persisted Workers Logs/Issues and D1 audit trail                                                                                             |

Rejected for now: Pages, SSR, Queues, Durable Objects, Hyperdrive, Tailwind, a component kit, or self-hosted VPS/Docker/Postgres/Redis. Add one only with a decision row that names the need.

## 2. Versions

Read the pinned versions from `package.json` and `pnpm-lock.yaml`; do not restate them here.

Install with `pnpm install` and commit `pnpm-lock.yaml`. Pin the manager in `package.json` as
`"packageManager": "pnpm@12.16.1"`. A major or architecture bump is a decision row; a patch or minor
bump is not.

A fresh machine runs `pnpm exec playwright install chromium` once; the download is
about 150 MB and is never committed.

Cloudflare Workers Builds supports pnpm and reads the same `packageManager` field; its build image defaults
to pnpm 9.10.0, so the pin is what keeps CI on 12.16.1
(<https://developers.cloudflare.com/workers/ci-cd/builds/build-image/>, updated 2026-10-29).

## 3. Free tier, the numbers that decide the shape

| Layer         | Free plan                                                               | Consequence                                                                                                                                                                                                            |
| :------------ | :---------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workers       | 100 000 requests/day, 10 ms CPU each, 64 MiB script                     | no SSR; every request stays thin; `placement: { mode: "smart" }` places `/api/*` near D1 while Static Assets stay at the closest edge PoP                                                                              |
| Static Assets | free, 20 000 files                                                      | the SPA costs no Worker request                                                                                                                                                                                        |
| D1            | 500 MB per database, 5 GB total, 5 M rows read/day, 100 000 written/day | every filtered column needs an index                                                                                                                                                                                   |
| R2            | 10 GB-month, egress free (bound as `MEDIA`)                             | retention is a code-owned weekly sweep (`purgeExpiredMedia`: general media default 730 days, floor 30 via `MEDIA_RETENTION_DAYS`; `design-file-*` kept 3 years, 1095 days, batched up to 1,000 keys per `delete` call) |
| Cron          | 5 triggers allowed                                                      | one weekly sweep, Monday 03:00 UTC (`0 3 * * 1` in `cloudflare.config.ts`)                                                                                                                                             |

Source: [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/),
[D1 limits](https://developers.cloudflare.com/d1/platform/limits/), and
[D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/),
read 2026-11-17. Re-read the limits page before promising a capacity.

## 4. Official documentation

Read the source, not memory. Start at the index for the layer.

| Layer        | Index                                                             |
| :----------- | :---------------------------------------------------------------- |
| Cloudflare   | <https://developers.cloudflare.com/llms.txt>                      |
| Workers      | <https://developers.cloudflare.com/workers/>                      |
| D1           | <https://developers.cloudflare.com/d1/>                           |
| R2           | <https://developers.cloudflare.com/r2/>                           |
| better-auth  | <https://better-auth.com/llms.txt> (large; use the version index) |
| Drizzle      | <https://orm.drizzle.team/llms.txt>                               |
| React        | <https://react.dev/llms.txt>                                      |
| Vite         | <https://vite.dev/llms.txt>                                       |
| Hono         | <https://hono.dev/llms.txt>                                       |
| React Router | <https://reactrouter.com/> (no `llms.txt` found on 2026-11-03)    |

### Password hashing (2026-12-15)

Credentials use Web Crypto `PBKDF2-SHA-256` (`crypto.subtle.deriveBits`, `25 000` iterations, random 16-byte
salt, 32-byte key, constant-time compare) in `src/modules/platform/service/password.ts`, stored in the versioned
format `pbkdf2-sha256$1$<iterations>$<saltHex>$<keyHex>`. `100 000` is the Cloudflare Workers cap; `25 000` keeps PBKDF2 at p50 3 ms / p99 4 ms in workerd (measured
2026-12-15; previously `better-auth` scrypt took 105–117 ms on `POST /api/auth/sign-in/phone-number`).
Existing `better-auth` legacy scrypt hashes (`<saltHex>:<keyHex>`) still verify via `verifyPassword` from
`better-auth/crypto`; a successful phone sign-in re-hashes the credential to PBKDF2 automatically, and password
reset/change writes PBKDF2. Wrong passwords and malformed hashes never overwrite the stored hash and leave
lockout and rate-limit rules unchanged.

### Edge caching and per-isolate auth (2026-12-15)

`public/_headers` revalidates `/` and `/index.html` (`no-cache`), keeps hashed `/assets/*` and font binaries
immutable, and keeps the unhashed `/fonts/be-vietnam-pro.css` and `/brand/*` revalidating. Authenticated R2
media responses stay `private` (never `public`): their UUID-named keys are write-once, so reads carry
`Cache-Control: private, max-age=31536000, immutable`. `better-auth` instances are memoized per Worker isolate
in a `WeakMap` keyed by the D1 binding and further by `(BETTER_AUTH_URL, BETTER_AUTH_SECRET)`, so different DB
bindings or rotated secrets never share an adapter; a runtime that hands out a fresh binding per request simply
misses safely. Vite splits `react` and `react-router` into dedicated vendor chunks while screen chunks stay lazy.

## 5. CLI

Cloudflare's official guidance says: a new project uses `cf`, not Wrangler, and does not create a Wrangler
config. `cf` is pinned in `package.json`, so `pnpm exec cf <command>` and `pnpm dev`
use it without a global install.

- live logs: `pnpm exec cf observability tail --worker baobivanphat-v3` (requires Workers Logs enabled in `cloudflare.config.ts`).
- Worker secrets: `pnpm exec cf workers secrets update`.

Use `cf cli search "<task>"` and `cf <command> --help` before writing a command. Do not translate a Wrangler
command from memory. Verified against pinned `cf@1.1.0` on 2026-12-15.

## 6. Risks, in order

1. **10 ms CPU.** No SSR and no heavy per-request work. Measure cold/sign-in CPU time with `pnpm exec cf observability tail --worker baobivanphat-v3` before adding middleware or changing password hashing.
2. **D1 reads.** The stock ledger is the largest table. Every filter gets an index; a report without one is a
   defect, not a slow page.
3. **R2 retention.** One weekly sweep deletes general media older than the retention window (default 730 days, floor 30) in batches of up to 1,000 keys per `delete` call, so stored media cannot grow into a permanent bill — while `design-file-*` reprint sources are kept 3 years (1095 days). The schedule and bucket binding live in `cloudflare.config.ts`; the windows live in `src/modules/platform/service/media-retention.ts` and are pinned by `tests/unit/stack-retention.test.ts`.
4. **`cf` beta.** A command can change. Preview with `--dry-run`; keep the exact command in the PR.
5. **pnpm build scripts.** pnpm may block a dependency's install script. Approve only the package that needs
   it; never allow all. A blocked native binary shows up as a build error, not an install warning.

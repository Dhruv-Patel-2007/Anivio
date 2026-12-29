# Anivio — Next Tasks Checklist for Rohit (Hosted Staging & M9 Launch)

## Current development checklist

- [x] M4 integration merged in PR #5 with PostgreSQL concurrency checks passing.
- [x] [Development Sentry delivery](docs/DEVELOPMENT.md#development-monitoring-verification) confirmed in the dashboard.
- [x] Local daily maintenance rejects unauthenticated GET and POST with 403 and no-store.
- [x] [Daily cleanup](docs/DEVELOPMENT.md#isolated-daily-maintenance) passed twice with disposable data and simulated storage and metadata.
- [x] [M8 Chrome audit](docs/DEVELOPMENT.md#m8-accessibility-and-responsive-layout) covered keyboard navigation, toolbar reflow and 200% site zoom.
- [x] [M8 local performance and recovery](docs/DEVELOPMENT.md#m8-thread-performance-and-recovery) verified wide and flat discussions plus synthetic snapshot restore.
- [x] [Reader hardening](docs/DEVELOPMENT.md#m8-reader-hardening) met the separate-process local target on the opt-in Node listener. Discover stayed under 2.5 seconds in three throttled samples.
- [ ] Validate the intended hosting path with isolated k6, real artwork and server traces. Standard Next.js still misses the load target. Keep encrypted restore pending.
- [ ] Check the same journeys with a screen reader and physical touch device. Record device, browser, screen reader and any unexpected focus or announcement behavior.
- [ ] Test hosted scheduling and staging telemetry separately when staging is available.

Keep R2, live uploads and backup provisioning deferred. The hosted checklist below is historical planning. Preserve the local dev-m4 configuration.

> **Date:** 28 December 2026  
> **Baseline:** `origin/main` @ `23259c6` (all local milestones **M0–M8 + M9 local launch polish** complete; `62/62` Vitest + `21/21` Playwright E2E passing).  
> **Companion doc:** See [DONE_SO_FAR.md](DONE_SO_FAR.md) for everything already built and verified.

> **Security rule:** Never commit, screenshot, or paste credentials (`DATABASE_URL`, `AUTH_SECRET`, `CRON_SECRET`, OAuth secrets, Upstash/R2 tokens, `BACKUP_KEY`, or `SENTRY_DSN`) into Git, chat, or PR descriptions. Put local values only in git-ignored `.env.local` and hosted values in Vercel / GitHub Secrets.

---

## 1. Hosted configuration checklist

Validate the following hosted settings separately for each environment. Keep the local dev-m4 configuration intact and use a distinct `AUTH_SECRET` for each deployment.

- `DATABASE_URL` (Neon pooled PostgreSQL connection string with TLS)
- `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`
- `AUTH_DISCORD_ID`, `AUTH_DISCORD_SECRET`
- `NEXT_PUBLIC_SITE_URL` *(must be `https://...` in hosted environments)*
- `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`
- `R2_ACCOUNT_ID` *(32 hex chars)*, `R2_BUCKET`, `R2_PUBLIC_URL` *(separate HTTPS origin, **not** the app origin)*, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`
- `CRON_SECRET` *(independent random string, 32+ chars, must differ from `AUTH_SECRET`)*
- `SENTRY_DSN` *(HTTPS)*

---

## 2. Step-by-Step Execution Order

### Step 1 · Neon PostgreSQL `dev` / `staging` Branch (Highest Priority)

1. Open Neon project **`Anivio`** (`shiny-sun-55694290`, AWS Singapore).
2. **Leave Better Auth OFF** (`Get started` button unused). Anivio uses **Auth.js v5** (`next-auth`) in [src/auth.ts](src/auth.ts).
3. Create a **child branch** (e.g., `dev` or `staging`) from `production` (`br-lively-lab-bio18zp2`). **Never** run `pnpm e2e` or `scripts/postgres-smoke.mjs` against `production`.
4. Copy the `dev`/`staging` branch **pooled** `DATABASE_URL` (`sslmode=require`) into `.env.local` (runtime already sets `prepare: false` in [src/lib/db.ts](src/lib/db.ts)).
5. Apply migrations (`0001_core.sql`, `0002_platform.sql`, `0003_release.sql`) and seed (`8` communities, `30` tagged prompts) using a role permitted to install `citext`, `pg_trgm`, and `ltree`:
   ```sh
   pnpm seed
   pnpm seed   # verify idempotency on second run
   ```
   *(If pooled URL hits a prepared-statement error during `pnpm seed`, temporarily export the direct unpooled URL for `pnpm seed` only, then switch back to pooled runtime credentials.)*
6. Run the real PostgreSQL concurrency check against a **disposable** branch/DB (`TEST_DATABASE_URL`):
   ```sh
   node scripts/postgres-smoke.mjs
   ```
   - [ ] `pnpm seed` succeeds twice with no duplicates
   - [ ] `postgres-smoke.mjs` passes (`32` concurrent comments, unique paths, `10` concurrent votes → `1` row)
   - [ ] Switch runtime back to a limited application role after migrations (per [docs/OPERATIONS.md](docs/OPERATIONS.md))

---

### Step 2 · Upstash Redis + Live `M4.7 · Media (Cloudflare R2)`

1. Provision an isolated staging **Upstash Redis** database (`UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` with read/write + Lua `EVAL` support).
2. Provision an isolated staging **Cloudflare R2** bucket + bucket-scoped API token:
   - Serve **only** the `posts/` prefix from a separate HTTPS media origin (`R2_PUBLIC_URL`).
   - Keep `staging/` **private**.
   - Configure CORS to allow browser `PUT` from the **exact** app origin with header `Content-Type`.
   - Set a 24-hour expiration lifecycle rule on `staging/`.
3. Verify live media upload end-to-end on staging:
   - [ ] Valid PNG / JPEG / WebP (≤ 5 MB) signs via `POST /api/upload/sign`, uploads to `staging/<uuid>`, transcodes to `posts/<uuid>.webp`, renders in post, and queues `staging/` cleanup
   - [ ] Oversized (> 5 MB), SVG/spoofed bytes, > 4 images, missing/whitespace alt text, and spoiler + image combinations are rejected
   - [ ] Another user cannot claim someone else's upload ID
   - [ ] Account deletion queues `post_media` and `uploads` cleanup jobs

---

### Step 3 · OAuth, Cron, Telemetry & Staging Deploy (Vercel)

1. Configure **Google Cloud OAuth** and **Discord Developer Portal OAuth** with exact callback URLs for each environment:
   - `https://<staging-domain>/api/auth/callback/google`
   - `https://<staging-domain>/api/auth/callback/discord`
   - *(Keep Discord issuer set to `https://discord.com` and use one consistent hostname across the flow.)*
2. Generate independent `AUTH_SECRET` (32+ chars) and `CRON_SECRET` (32+ chars) for staging and production.
3. Add `SENTRY_DSN` for server error reporting (PII stripping is already wired in [src/instrumentation.ts](src/instrumentation.ts)).
4. Deploy staging on Vercel (note [vercel.json](vercel.json) schedules `/api/cron/daily` at `15 3 * * *` UTC).
5. Run preflight and connectivity checks with staging env loaded:
   ```sh
   pnpm preflight
   pnpm verify:services
   ```
6. Verify live operational behaviors:
   - [ ] `GET /api/health` returns `200` (`database: true`, `redis: "PONG"`) and `503` if Redis is unavailable
   - [ ] Google and Discord sign-in create separate users, separate sessions, and separate private watchlists; sign-out and external revocation end access
   - [ ] Anonymous `GET`/`POST /api/cron/daily` returns `403` (`Cache-Control: no-store`); authorized call returns `200` (`{ ok: true }`) and Vercel invokes daily cron at `03:15 UTC`
   - [ ] Trigger a controlled test error on staging and confirm Sentry receives **no** cookies, emails, headers, or tokens (only `route`, `kind`, `digest`)
   - [ ] Verify `/robots.txt`, `/sitemap.xml`, and `/icon.svg` serve cleanly with the HTTPS staging/production origin
   - [ ] Onboard one dedicated operator account and grant `role = 'admin'` directly in SQL after verifying its exact user ID

---

### Step 4 · Load Testing, Performance & Manual Accessibility (Staging Gates)

1. **1,000-comment load test (`k6`):** Seed a 1,000-comment thread on an **isolated** staging environment (never production!) and run:
   ```sh
   k6 run -e BASE_URL=https://<isolated-staging> -e THREAD_PATH=/c/<slug>/p/<post-id> scripts/load.js
   ```
   - [ ] `http_req_failed == 0`
   - [ ] Thread server render `p(95) < 400ms` (compare HTTP wait time with server traces)
2. **Mobile 4G LCP & layout audit:**
   - [ ] Measure **Discover (`/`)** and **Feed (`/feed`)** on staging under mobile 4G throttling — both exceeded `2.5s` in short local dev samples; target **LCP `< 2.5s`**, **CLS `< 0.1`**
   - [ ] Verify first-load JS budgets (Discover/Feed `< 180 KB`, Show `< 200 KB`) on actual transferred bytes
   - [ ] Test 200% zoom, real touch devices, and a screen reader across Discover, Show, Episode, Feed, and Composer
3. **Resilience checks:**
   - [ ] Verify Tenrai outage/cooldown recovery and Redis failure fail-closed behavior (`GET /api/health` returns `503`) without modifying shared production snapshots
   - [ ] Re-verify Tenrai API terms, attribution display (`MyAnimeList`), and artwork licensing prior to public launch

---

### Step 5 · Backups, Rollback, Cleanup & 50-Person Beta (`M9`)

1. Configure encrypted weekly backups ([.github/workflows/backup.yml](.github/workflows/backup.yml)):
   - Confirm Neon restore window and create a **separate private backup R2 bucket** with a 30-day lifecycle policy (never reuse `R2_PUBLIC_URL` bucket).
   - Set protected GitHub environment `backup` secrets: `BACKUP_DATABASE_URL` (direct read connection), `BACKUP_KEY` (32+ chars, store offline copy in password manager), `BACKUP_BUCKET`, `R2_ACCOUNT_ID`, `BACKUP_ACCESS_KEY_ID`, `BACKUP_SECRET_ACCESS_KEY`.
   - Set repo variable `ANIVIO_BACKUPS_ENABLED=true`, trigger `workflow_dispatch`, and verify the encrypted export arrives.
2. **Restore dry run:** Decrypt a real export with GPG and pipe into `pg_restore --no-owner --no-privileges --exit-on-error` into an empty isolated DB.
   - [ ] Confirm row counts, `migrations` table, login isolation, feed order, and thread continuity
   - [ ] Record restore duration and recovery point
3. **Rollback drill & alerts:**
   - [ ] Practice rolling back to the previous Vercel deployment (do **not** reverse applied SQL migrations)
   - [ ] Confirm billing alerts & uptime monitoring on Vercel, Neon, Upstash, R2, and Sentry
4. **Domain, content & beta launch:**
   - [ ] Configure custom domain + DNS + `NEXT_PUBLIC_SITE_URL` + final OAuth callbacks + policy copy review (`/about`, `/guidelines`, `/privacy`, `/terms`)
   - [ ] Review the 8 starter communities and 30 seeded prompts for tone & accuracy
   - [ ] Run the **50-person closed beta** and triage feedback before public launch

---

## 3. Optional Repo Housekeeping (Ask Dhruv First)

- [ ] Close/delete stale remote branch **`origin/Updated_ReadMe`** (`da7f7c4`, dated `2026-11-13` — conflicts across all 8 docs files with newer Dec 2026 `main`).
- [ ] Optional: delete local leftover branch `fix/episode-pagination` (only `ad3862b` for `next-env.d.ts` is unpushed; all code is merged on `main`).
- [ ] Remember to keep Playwright E2E runs (`pnpm exec playwright test --workers=1 --timeout=240000`) strictly on a **credential-free** disposable preview (never with staging/prod `.env.local` loaded).

---

## 4. Key Files Reference

- Env validation: [scripts/environment.mjs](scripts/environment.mjs)
- Migrations & seed: [scripts/seed.mjs](scripts/seed.mjs), [drizzle/](drizzle/)
- Live service probe: [scripts/connectivity.mjs](scripts/connectivity.mjs)
- Concurrency smoke: [scripts/postgres-smoke.mjs](scripts/postgres-smoke.mjs)
- Load test: [scripts/load.js](scripts/load.js)
- CI & backups: [.github/workflows/check.yml](.github/workflows/check.yml), [.github/workflows/backup.yml](.github/workflows/backup.yml)
- Full ops policy: [docs/OPERATIONS.md](docs/OPERATIONS.md)
- Changelog & records: [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)

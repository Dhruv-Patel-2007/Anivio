# Anivio — Completed Work Handover (`main` @ `23259c6`)

> **Current update** — PR #5 merged into main at `e5479e0`. [Development Sentry delivery](docs/DEVELOPMENT.md#development-monitoring-verification) was confirmed in the dashboard. [Daily maintenance](docs/DEVELOPMENT.md#isolated-daily-maintenance) passed two isolated runs. The [M8 accessibility audit](docs/DEVELOPMENT.md#m8-accessibility-and-responsive-layout) covers menu focus, formatting controls and 200% zoom. The [thread and recovery record](docs/DEVELOPMENT.md#m8-thread-performance-and-recovery) includes the outstanding load target. See the [team handover](TEAM_HANDOVER.md) for the current M8 status. The original results below describe the earlier baseline.

> **Date:** 28 December 2026  
> **Prepared for:** Rohit  
> **Repo:** `https://github.com/Dhruv-Patel-2007/Anivio.git`  
> **Current state:** All **local code milestones (M0–M8 + M9 local launch polish)** are implemented, audited, verified, pushed, and merged into `origin/main` (`23259c6`).  
> **Next steps for Rohit:** See [ROHIT_NEXT_TASKS.md](ROHIT_NEXT_TASKS.md).

---

## 1. Final Baseline Verification (28 Dec 2026)

Every check below was run against `origin/main` (`23259c6`) in a clean working tree:

| Check | Command | Result |
| --- | --- | --- |
| Secret scan | `git grep -n -P ...` across tracked files | **Clean (0 matches)** |
| Formatting | `pnpm exec prettier --end-of-line auto --check src e2e scripts` | **Clean (0 warnings)** |
| TypeScript | `pnpm check` (`tsc --noEmit`) | **0 errors** |
| Unit & PGlite tests | `pnpm test` (`vitest run`) | **16/16 files, 62/62 tests passed** (`5.17s`) |
| Production build | `pnpm build` (`next build --webpack`) | **Clean** (`8.2s` compile, `7.2s` TS; static `/icon.svg`, dynamic `/robots.txt`, `/sitemap.xml`) |
| JS bundle budget | `pnpm budget` (`node scripts/bundle.cjs`) | **`145,217 bytes`** gzip estimate (under 180 KiB / 184,320 bytes) |
| Full E2E suite | `pnpm exec playwright test --workers=1 --timeout=240000` | **21/21 Chrome journeys passed** (`4.5m`) |

---

## 2. Complete Summary of What Is Done (Dhruv + Rohit)

### Merge History on `main` (oldest → newest)

| Merge commit | Branch / PR | Summary |
| --- | --- | --- |
| `03a02e6` | PR #1 (`feat/ice-release-prep`) | Core Next.js 16 + Ice UI, migrations (`0001_core.sql`, `0002_platform.sql`, `0003_release.sql`), CI & seed scripts |
| `e6a034b` | `fix/discovery-ui-polish` | Dynamic `seasonOptions()`, `PAGE_SIZE = 25`, global `/top` ranking, `hasNext` from Tenrai pagination, preserved filters, 320px filter clipping fix, distinct `<Watch>` modal `aria-label` |
| `94a8bd6` | `feat/account-settings` | Owner-only `/me/settings`, cookie-based `pref_sort`/`pref_view` with safe cookie clearing on sign-out and account deletion, synced form state |
| `111187f` | PR #2 (`codex/m2-regression-fixes`) | M2 OAuth/account fixes (Discord issuer validation, duplicate reply/notification guard, deleted-profile & private-watchlist 404s, 72h rule copy) + Dhruv's earlier episode pagination fixes |
| `fbfcf7a` | PR #4 (`feat/m3-discovery`) | M3.4–M3.8 coordinated cache fills, provider cooldowns, snapshot recovery, global rank filtering, on-demand episode pagination (100/101 boundary), outage screens, lazy posters, keyboard search, 44px mobile touch targets |
| `753bd9a` | `feat/m4-communities` | **M4.1–M4.4 (Rohit):** Neon `dev-m4` seed check, validated community creation (72h age, 2/7d cap, draft retention), reversible Join/Leave + owner-managed moderator roles, searchable directory (`All`/`Joined`/`Discover`, 12/page cursors). **M4.5 (Dhruv):** feed sort normalization, cursor recovery, safe `@[MAL_ID]` excerpts, 39-row tied-score PGlite test, `e2e/feed.spec.ts`. **M4.6 (Dhruv):** strict Tiptap `.strict()` schema, cursor-exact keyboard `@` tagging, HTTP 429 guard, preview resolution, session draft recovery/isolation, `e2e/composer.spec.ts`. **M4.8 (Dhruv):** shared `canEditPost()`/`isUuid()`, `<Suspense>` bypass on `/c/[slug]/submit` for real HTTP 404, server-versioned drafts preventing spoiler leaks, literal `%` comment search, `e2e/controls.spec.ts`. |
| `aea2192` | `feat/m4-7-m5-6-hardening` | **M4.7 Media audit & unit tests:** dynamic `config()`/`isEnabled()` in `src/modules/media.ts`, removed stale `enabled` export, `isUuid()` + `typeof entry === "string"` + ownership/size/`format` checks, `getSignedUrl` DB rollback, strict single-segment `staging/`/`posts/` cleanup key regex blocking path traversal, title/body check before `prepare()`, client guards in `Upload.tsx`, trailing-slash trim on `R2_PUBLIC_URL`, `src/test/media.test.ts` (7 tests). **M5–M6 Discussion & Tracking audit & tests:** real HTTP `404` on invalid/missing/cross-community `/c/[slug]/p/[id]`, `?branch=` ownership validation + recovery, vote (`-1`/`0`/`1`), comment length (`10,000`), `target_type` report scoping, missing `episodes` community guard, `SearchBox` HTTP 429 array guard, `Watch` modal key fix (`status:episodes_watched:score`), `src/test/discussion.test.ts` (1,000-comment PGlite suite), `e2e/discussion.spec.ts` (2 journeys). |
| `058bb3c` | `feat/m7-8-safety-hardening` | Timing-safe `timingSafeEqual` + `Cache-Control: no-store` on `/api/cron/daily`, `event.contexts` stripping in `src/instrumentation.ts`, `Retry-After: 2` + `no-store` + safe `AUTH_SECRET` fallback on `/api/search/anime`, sitemap trailing-slash normalization, `<24h` link block extended to `title` + `body`, admin self-shadowban block, real HTTP `404` on `/mod` & `/mod/log`, `src/test/safety.test.ts` (6 tests incl. PGlite `<24h`/`>=24h` 3-report thresholds + 30-day `audit_log` retention), `e2e/safety.spec.ts`. |
| `17dc938` | `fix/e2e-idempotency-and-format` | Made `e2e/discussion.spec.ts` idempotent when episode thread already exists on a reused PGlite server (+ asserted Alice and Bob receive the exact same `/c/episodes/p/<uuid>` URL) and formatted `src/lib/db.ts` and `e2e/community.spec.ts` to pass repo-wide Prettier. |
| `23259c6` | `feat/m9-launch-polish` | Added dynamic `src/app/robots.ts` (disallows private/internal routes + links `/sitemap.xml`), `src/app/icon.svg` brand favicon, normalized `metadataBase` in `src/app/layout.tsx`, visitor-safe `src/app/error.tsx` copy (no DB hint leak), `noindex` on `/watchlist` and `/c/[slug]/submit` in `generateMetadata()`, plus tests in `src/test/safety.test.ts` and `e2e/safety.spec.ts`. |

---

## 3. Milestone Status Matrix

| Milestone | Local code & tests | Still open (requires cloud/staging/humans) |
| --- | --- | --- |
| **M0 · Tenrai check** | Live API probed (`200`, `429` limits fit `2 req/s`, `25`/page, One Piece ep pagination verified) | Re-confirm provider terms & artwork rights before public launch (note: no AI/ML training from Jan 1, 2027) |
| **M1 · Foundation** | Next.js 16.5.1, React 19.3.1, TypeScript 5.9.3, Tailwind 3.4, Ice UI, migrations `0001`–`0003`, CI workflows | Vercel staging/preview deployment |
| **M2 · Auth & Accounts** | Auth.js v5 (`next-auth@5.0.0-beta.32`, Google + Discord), `/me/settings`, private watchlists, deletion & anonymization | Hosted OAuth callbacks & external revocation test |
| **M3 · Discovery & Episodes** | Browse/season/top/search, cache/cooldowns, snapshots, global ranks, episode windows (known & unknown totals), outage fallbacks | Staging mobile 4G LCP (`<2.5s` — Discover & Feed exceeded 2.5s locally) & manual screen-reader check |
| **M4 · Communities & Media** | M4.1–M4.8 complete locally + `src/test/media.test.ts` (7 mocked unit tests) | Live isolated Cloudflare R2 bucket upload, CORS, delivery origin & lifecycle cleanup (`M4.7`) |
| **M5–M6 · Discussion & Tracking** | 1,000-comment PGlite pagination/depth/redaction tests, vote/episode/branch guards, mobile tag preview, cross-account watchlist isolation | Hosted PostgreSQL concurrency (`scripts/postgres-smoke.mjs`) & `k6` 200-VU load test (`scripts/load.js`) |
| **M7–M8 · Safety & Ops** | Timing-safe cron auth, health `503` checks, Sentry PII redaction, `<24h` link block on title+body, 3-report age threshold, immutable `audit_log`, `/mod` real `404`s | Live cron run at `03:15 UTC`, Sentry event arrival check, staging Redis outage test |
| **M9 · Beta & Launch** | `robots.txt`, `sitemap.xml`, `icon.svg`, `metadataBase`, `noindex` guards, safe `error.tsx`, seed script (`8` communities, `30` prompts) | Cloud provisioning, encrypted backup + restore dry run, rollback drill, custom domain, starter content review, 50-person beta |

---

## 4. Test Suite Inventory

- **Vitest (`16` files, `62` tests):** `browse`, `cache`, `community`, `controls`, `database`, `directory`, `discussion`, `document`, `environment`, `episodes`, `feed`, `media`, `outages`, `provider`, `resilience`, `safety` (plus shared `membershipCases.ts`).
- **Playwright (`13` spec files, `21` journeys):** `accessibility` (2), `account` (1), `catalogue` (1), `community` (1), `composer` (2), `controls` (1), `directory` (2), `discovery` (1), `discussion` (2), `episodes` (1), `feed` (2), `membership` (2), `safety` (1), `trust` (2).

---

## 5. Known Deliberate Skips / Repo Notes

- **`origin/Updated_ReadMe` (`da7f7c4`, dated `2026-11-13`):** 10 stale pre-implementation `v1.1` docs commits that conflict across all 8 files (`README.md`, `docs/*.md`). **Do NOT merge** — it would overwrite newer Dec 2026 docs. Delete manually on GitHub when convenient.
- **`fix/episode-pagination` (`ad3862b`):** Local-only unpushed commit touching `next-env.d.ts` (`±2` auto-generated lines). Real episode pagination code is already merged on `main` via PR #2 (`111187f`).
- **Neon Console note:** Project `Anivio` (`shiny-sun-55694290`, AWS Singapore, Free plan) currently shows only the `production` branch (`br-lively-lab-bio18zp2`). Keep **Better Auth OFF** — Anivio uses **Auth.js v5** (`src/auth.ts`).
- **Never commit or share secrets:** `.env.local` is git-ignored. Do not paste `DATABASE_URL`, `AUTH_SECRET`, `CRON_SECRET`, OAuth secrets, Upstash, R2, or Sentry values into chat, docs, or screenshots.

---

## 6. How to Reproduce Locally (No Cloud Keys Needed)

```sh
git checkout main
git pull origin main
pnpm install --frozen-lockfile
pnpm check
pnpm test
pnpm build
pnpm budget
pnpm dev -H 127.0.0.1
```

To run the full browser suite against a **credential-free** disposable preview (never against Neon `production` or a shared DB):

```sh
pnpm exec playwright test --workers=1 --timeout=240000
```

See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) and [docs/OPERATIONS.md](docs/OPERATIONS.md) for the full technical record and operational policy.

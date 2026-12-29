# Anivio | Team handover and implementation context (v2)

> **Historical handover.** The checklist below records the original handoff. Episode pagination is on main. Development Sentry delivery was confirmed after this handoff. Local Google and Discord isolation, deletion and session tests are complete. The reply and HTTP 404 regressions are covered. For current tasks use [CONTEXT.md](CONTEXT.md) and the [test record](docs/DEVELOPMENT.md#m2-verification-and-regression-checks). Do not repeat the old provisioning steps.

**17 December 2026 · `origin/main` at `94a8bd6` · Local branch `fix/episode-pagination` at `a8e74e1` · Handover from Dhruv → Rohit**

> **STOPPING POINT / START HERE (FOR ROHIT):**
> Dhruv has paused work here and handed over all remaining work to **Rohit**.
> - **Last completed & pushed to `origin/main` (`94a8bd6`):** Full local setup, Core Demo Flow (7/7), `pnpm e2e` (6/6), **Task #2** Discovery & UI polish (`e6a034b`), **Task #3** `/me/settings` account info & preferences (`94a8bd6`), and **Task #4** M0 live Tenrai provider verification.
> - **Committed locally ONLY (NOT pushed / NOT merged into `main` yet):** **`fix/episode-pagination`** (`a8e74e1`) — fixes `>100` episode pagination in [src/modules/metadata/index.ts](src/modules/metadata/index.ts) (+ 2 unit tests, 11/11 Vitest passing). Push/merge this branch first before starting new work, or cherry-pick `a8e74e1` once pushed.
> - **Exact task where we stopped:** **Task #5 Part 2 — `M2` Neon + Google OAuth Persistence & Isolation Verification.** Dhruv generated `AUTH_SECRET` inside his own git-ignored `.env.local`, but `DATABASE_URL`, `AUTH_GOOGLE_ID`, and `AUTH_GOOGLE_SECRET` were **not** filled in yet. **No secrets are stored in Git or in this file.**
> - **Rohit's exact first action:** Jump to [Exact stopping point & where Rohit starts now](#exact-stopping-point--where-rohit-starts-now).

---

Anivio helps people discover seasonal anime, track what they watch and find recommendations inside conversations. A reader can open a show mentioned in a post, save it without leaving the discussion, then join a thread for an episode. This is the main flow to demonstrate and protect when changing the app.

**Current state** — A working development application verified end-to-end in local preview (`7/7` core demo flow, `6/6` Playwright E2E, `11/11` Vitest, `tsc --noEmit`, `next build`, bundle budget `143285` bytes gzip), live-checked against Tenrai (`https://api.tenrai.org/v1`), with a previously tested local Google sign-in backed by Neon (`production` branch `br-lively-lab-bio18zp2`). Hosted staging, full M2 persistence/isolation checks, Discord, Upstash, R2, Cron, Sentry, load testing, recovery, and public launch remain open.

This document extends [CONTEXT.md](CONTEXT.md) with all progress completed by **Dhruv** and **Rohit** up to 17 December 2026. All reference sections from `CONTEXT.md` are preserved below and updated where code or verification status changed.

---

## Exact stopping point & where Rohit starts now

| Item | Status |
|---|---|
| Stopped at | **Task #5 Part 2 — `M2` Neon + Google OAuth Verification** |
| Why stopped | Dhruv is pausing work and handing remaining tasks to Rohit. `DATABASE_URL`, `AUTH_GOOGLE_ID`, and `AUTH_GOOGLE_SECRET` are still empty in Dhruv's local `.env.local` (only `AUTH_SECRET` was generated locally; never committed). |
| Latest pushed `main` | `94a8bd6` (`origin/main` — includes `fix/discovery-ui-polish` and `feat/account-settings`) |
| Unpushed local commit | `a8e74e1` on branch **`fix/episode-pagination`** (needs push + merge into `main` from Dhruv's machine before Rohit pulls it, if not already pushed) |
| Neon Console status | Project **Anivio** (`shiny-sun-55694290`, AWS Asia Pacific 1 Singapore, Free plan) currently has 1 branch: `production` (`br-lively-lab-bio18zp2`, created `2026-12-16 22:14:03`). **Skip Better Auth** in Neon — Anivio uses Auth.js v5 (`next-auth`). |

### Rohit's first 5 steps

1. **Sync Git:**
   - Pull latest `origin/main` (`94a8bd6`).
   - Once Dhruv pushes **`fix/episode-pagination`** (`a8e74e1`), review it, run `pnpm e2e` against it, and merge into `main` (it already passed Prettier, `pnpm check`, `pnpm test` 11/11, `pnpm build`, `pnpm budget`, and live Tenrai *One Piece* pages 2 & 12).
2. **Create an isolated Neon branch for M2:**
   - In Neon Console → Project **Anivio** (`shiny-sun-55694290`) → click **Create child branch** → name it e.g. `dev-m2`.
   - Confirm tables (`users`, `posts`, `communities`, etc.) are already present (so you do **not** need to re-run `pnpm seed` unless creating a brand-new empty DB).
   - Copy the PostgreSQL connection string (`?sslmode=require`) from **Connect**.
3. **Configure Rohit's private `.env.local`** *(never commit or share secrets)*:
   - `DATABASE_URL` = Neon `dev-m2` branch URL
   - `AUTH_SECRET` = 32+ char random secret (`node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`)
   - `AUTH_GOOGLE_ID` & `AUTH_GOOGLE_SECRET` = Google Cloud OAuth 2.0 Web Client (authorized origin `http://localhost:3000`, redirect URI `http://localhost:3000/api/auth/callback/google`; verify any previously exposed Google secret is disabled/revoked in Google Cloud Console)
   - `NEXT_PUBLIC_SITE_URL=http://localhost:3000`
   - Leave unused integrations unset for M2.
4. **Complete M2 verification (where Dhruv stopped):**
   - Run `pnpm dev`, open `http://localhost:3000/api/health` (`database: true`).
   - Sign in with **Google** → finish **username onboarding**.
   - Save a show to watchlist → **reload** and confirm persistence in Neon.
   - Check **`/me/settings`** shows `Google` under Sign-in method, private email (owner-only), active sessions, and saved preferences work; confirm **`/u/<username>`** does **not** expose private email, role, sign-in method, or active sessions.
   - Sign in with a **second Google account** → verify it **cannot** view the first user's `/u/<first>/watchlist` (`Page unavailable`).
   - Test **sign-out**, preference cookie clearing on logout, **session expiry**, and **session revocation** (deleting the session row in Neon immediately ends access).
   - Configure and test **Discord OAuth** (`AUTH_DISCORD_ID`, `AUTH_DISCORD_SECRET`, callback `/api/auth/callback/discord`).
5. **Continue in milestone order:**
   - **M3–M4:** Test live seasonal/episode outage fallback and `episodes: null` airing shows (e.g. *Black Clover Season 2*); connect **Upstash Redis** + **Cloudflare R2** in isolated staging; verify signed image uploads, rejected files, and orphan cleanup.
   - **M5–M6:** Run 1,000-comment `k6` load test (`<400ms` p95), concurrent votes, simultaneous episode thread creation, and mobile preview save.
   - **M7–M8:** Verify moderator boundaries, new-account (`<24h`) limits, Redis failure behavior, notifications, `/api/cron/daily`, Sentry delivery + redaction, policy page review (`/about`, `/guidelines`, `/privacy`, `/terms`), Core Web Vitals, screen-reader check, and optional product measurement.
   - **M9:** Verify deployment rollback, restore an encrypted backup into an isolated DB, pick production domain, curate starter content, and run the 50-person beta before launch.

---

## Project progress at a glance

**Local demo & core fixes verified and merged to `main`.** Ready to resume directly at **M2** with Neon `dev-m2` + Google OAuth.

### What Dhruv and Rohit have completed so far

#### Completed by Rohit (prior baseline from `CONTEXT.md`)
- [x] **Foundation and Ice theme** — Next.js 16 and TypeScript app, responsive poster grid, navigation, search, pixel wordmark, shader sky, loading/error boundaries, and local preview with Fall 2026 sample anime.
- [x] **Database and accounts** — Three SQL migrations (`0001_core.sql`, `0002_platform.sql`, `0003_release.sql`), 8 starter communities, 30 discussion starters, Google & Discord OAuth wiring, database sessions, username onboarding, profiles, sign-out, and account deletion.
- [x] **Anime discovery** — Seasonal home/archive, rankings, filters, search, show details, episode listings, Tenrai integration, and dated PostgreSQL snapshots for outages.
- [x] **Communities and publishing** — Community creation/membership, lazy Tiptap composer, drafts, preview, post editing, inline anime tags (`@[MAL_ID]`), and R2 signed upload handlers.
- [x] **Discussions and tracking** — Hot/New/Best feeds, `ltree` nested replies (depth cap 8), voting, Wilson/Hot ranking, karma, spoiler reveal, episode threads with advisory locks, anime previews, private watchlists, progress, and personal ratings.
- [x] **Moderation and notifications** — Reporting, 3-report auto-filtering, moderator review, locking, pinning, shadowbans, immutable audit log, and reply/mention inbox.
- [x] **Testing and operations** — Unit & browser test suites, GitHub Actions CI (`check.yml`), backup workflow (`backup.yml`), health endpoint, daily cron handler, Sentry redaction hook, and `k6` load script.
- [x] **Local Neon + Google OAuth initial smoke test** — Connected local app to Neon (`production` branch), confirmed 3 migrations and 30 visible posts; fixed initial `invalid_client` secret mismatch and verified Google returned to onboarding with a linked account and unexpired session in Neon.

#### Completed by Dhruv (17 December 2026)
- [x] **Full Windows development environment setup** — Verified Node.js `v24.18.0`, Git `2.55.0.windows.3` (documented `http.sslbackend=openssl` fix for Windows `SEC_E_UNTRUSTED_ROOT`), installed `pnpm 12.30.1` globally, verified Google Chrome `159.0.8154.107` & Antigravity IDE, installed missing IDE extensions (`ms-playwright.playwright v1.1.19`, `ckolkman.vscode-postgres v1.4.3`, `github.vscode-pull-request-github v0.126.0`; confirmed ESLint, Prettier, Tailwind, GitLens, Error Lens, Markdown All in One), installed Playwright Chromium `160.0.8195.19` (`chromium-1259`), created git-ignored `.env.local` from `.env.example` (and generated local `AUTH_SECRET` without exposing its value).
- [x] **Task #1 — Core 5-minute demo flow + `pnpm e2e` verification** — Verified all 6/6 Playwright E2E specs and all 7/7 manual demo steps (genre filter URL, `Watching` + `2 ep` + `9/10` reload persistence, community + `@` tag, inline preview save without leaving `/feed`, root + nested reply, upvote + undo vote, spoiler reveal, episode reuse, watchlist privacy). Inspected responsive screenshots across `320`, `390`, `768`, `1024`, and `1440 px` (zero horizontal overflow).
- [x] **Task #2 — Discovery & UI polish (`fix/discovery-ui-polish` → commits `6444228`, `a97e54b`; merged to `main` as `e6a034b`, pushed)**
  - Added `PAGE_SIZE = 25` and dynamic `seasonOptions()` in [src/modules/metadata/index.ts](src/modules/metadata/index.ts) (sample-derived in preview: `fall 2026`, `summer 2026`, `winter 2026`; rolling 12-year UTC window live; guarded against unknown season names).
  - Fixed `/top` pagination rank to continue across pages (`(page - 1) * PAGE_SIZE + i + 1`) even when filtered.
  - Captured `hasNext?: boolean` from Tenrai `pagination.has_next_page` so partial final pages (e.g., 4-result searches) hide dead `Next page →` links while empty filtered non-final pages still allow advancing.
  - Preserved selected `genre` option on empty filtered pages; updated `Clear filters` to stay on the current route and preserve `q` (on `/search`) or valid `season` (on `/season`).
  - Verified `.trends` (Trending discussions) renders after **exact 2 rows** at `320px` (4 above / 14 below), `768px` (8 / 10), and `1440px` (12 / 6).
  - Fixed `320px` `"Current season"` filter dropdown truncation (`@media (max-width: 480px)` in [src/app/style.css](src/app/style.css)).
  - Gave `<Watch>` edit modal a distinct `aria-label` (`"Edit watchlist entry for " + show.title`) in [src/components/Interactive.tsx](src/components/Interactive.tsx).
- [x] **Task #3 — Account settings `/me/settings` (`feat/account-settings` → commits `319d13f`, `579bf45`; merged to `main` as `94a8bd6`, pushed)**
  - Added owner-only **Account information** panel (username link, private email if present, role, karma, member since, capitalized sign-in providers / `Local preview account`, active sessions count, saved shows link, joined communities link). Verified private details are excluded from `/u/[username]`.
  - Added working cookie-based **Preferences** (`Default feed sort`: `Hot`/`New`/`Best`, `Default watchlist view`: `List`/`Grid`), Zod-validated in [src/modules/actions.ts](src/modules/actions.ts), `HttpOnly` + `SameSite=Lax` + `Secure` in production, zero DB migration needed, synced via `key={prefSort + ":" + prefView}`, with `"Preferences saved."` status confirmation.
  - Added shared `prefCookieOpts` + `clearPrefs()` helper so preference cookies are cleared with matching attributes **after** DB commit on account deletion and **before** `signOut()` on logout.
  - Fixed full-width `.stack label select` styling in [src/app/style.css](src/app/style.css) and Prettier formatting in [src/app/[[...path]]/page.tsx](src/app/[[...path]]/page.tsx).
- [x] **Task #4 — M0 Live Tenrai provider verification & AniList decision**
  - Probed live `https://api.tenrai.org/v1`: `seasons/2026/fall` p1/p2, `seasons/now`, `top/anime` p1/p2 (`per_page: 25`, `total: 28045`), `anime?q=frieren`, `anime/52991`, `anime/52991/episodes` (`28` eps matching SQL `jsonb_to_recordset`), `404` (`ResourceNotFoundException`), archive years `2015-spring` (`159`) & `2020-fall` (`188`), and *One Piece* episodes (`mal_id=21`, `count: 100`, `last_visible_page: 12`).
  - Documented live rate-limit headers: `"second";q=4;w=1, "minute";q=120;w=60` (Anivio's `allow("outbound", 2, 1)` = `2 req/s` is safely under!).
  - Verified live Next.js routes with `LIVE_METADATA=true`: `/top?page=2`, `/anime/52991`, `/season?season=2025-spring`, `/search?q=frieren` (all `HTTP 200`).
  - Confirmed `next start` fails fast without complete hosted env (`src/instrumentation.ts`).
  - Documented Tenrai terms: free/authless read-only Jikan v4 schema over public MAL data, MyAnimeList attribution required, **no AI/ML model training from Jan 1, 2027** (no conflict with MVP).
  - **Recommended decision:** Keep **AniList OUT of MVP scope** (Tenrai + PostgreSQL snapshots suffice; revisit only if Tenrai has sustained downtime).
- [x] **Task #5 Part 1 — Episode pagination fix (`fix/episode-pagination` → commit `a8e74e1`, local only — pending push & merge)**
  - Updated `episodes(id)` in [src/modules/metadata/index.ts](src/modules/metadata/index.ts) with ID validation, bounded pagination (`MAX_EPISODE_PAGES = 20`, up to `2,000` episodes), deduplication by `mal_id`, and partial-refresh cache protection (only overwrites `provider_fetched_at` if all advertised pages succeed, or on cold fetch when `existing` is empty).
  - Added 2 unit tests in [src/test/resilience.test.ts](src/test/resilience.test.ts) (all `11/11` tests pass).
  - Verified live *One Piece* episode pages `2` (`101–200`, `hasNext: true`) and `12` (`1101–1180`, `hasNext: false`).

### What we still need to build or decide

| Area | Current limitation | Next change or decision |
|---|---|---|
| Branch sync (`fix/episode-pagination`) | Committed locally at `a8e74e1`, not pushed or merged into `main`. | Dhruv pushes `fix/episode-pagination`; Rohit reviews, runs `pnpm e2e`, and merges into `main`. |
| Provider fallback (M0) | Tenrai + PostgreSQL snapshots verified live. AniList is absent. | Finalize team sign-off on **keeping AniList out of MVP** (recommended after M0 probe). Verify artwork rights & long-term quotas. |
| Product measurement | Error monitoring hook exists; preview-to-save conversion is unmeasured. | Define privacy-conscious aggregate counts for anime preview opens and saves originating from previews. |
| Discovery filtering | Genre/status filters & sorting apply to one provider page (pagination stays enabled on empty filtered pages). | Decide whether cross-page search/aggregation is needed beyond page-local filtering. |
| Account settings (optional) | `/me/settings` now has account info, feed sort & watchlist view preferences, sign-out, and delete. | Later consider DB-synced preferences (across devices) or display preferences if needed post-MVP. |
| Airing shows (`episodes: null`) | Live shows like *Black Clover Season 2* return `episodes: null`. | Verify watchlist progress/edit edge cases in M6. |
| Policy pages & content | `/about`, `/guidelines`, `/privacy`, `/terms` are minimal placeholders; `/about` renders lowercase `h1` (`about`). | Complete final policy copy/review and polish heading capitalization. |
| Minor a11y/perf observations | Headless Chromium emitted WebGL driver warnings (`GPU stall due to ReadPixels`) on sky shader canvas. | Verify real mobile GPU performance & `prefers-reduced-motion` behavior in M8. |

### What we still need to configure and verify

Work through these checks in milestone order. Record the date, environment and result when closing each item. The [milestone table](#11-milestone-status-and-open-work) has the detailed acceptance work.

- [x] **M0 (partial)** — Live Tenrai API probe, rate limits, schema match, terms review, and `LIVE_METADATA=true` smoke test verified (17 Dec 2026). **Still open:** Confirm artwork rights/official team AniList decision.
- [x] **M1 (local)** — Clean builds, `tsc`, Vitest, bundle budget (`143285` bytes), `pnpm e2e` (`6/6`), and `320/390/768/1024/1440 px` screenshots verified (17 Dec 2026). **Still open:** Isolated preview deployment (e.g., Vercel preview).
- [ ] **M2 ← START HERE** — Finish Google username onboarding on isolated Neon `dev-m2`, reload a saved watchlist, confirm `/me/settings` & `/u/<username>` privacy, confirm isolation with a second Google account, test session expiry and revocation, then configure and test Discord OAuth.
- [ ] **M3–M4** — Test real seasonal and episode data through an outage (stale/missing snapshots). Connect Upstash and R2 in staging. Verify image publishing, rejected uploads, and abandoned-file cleanup.
- [ ] **M5–M6** — Exercise a 1,000-comment conversation under `k6` load (`<400ms` p95), concurrent votes, and simultaneous episode thread creation (`node scripts/postgres-smoke.mjs`). Test saving a tagged anime on mobile and tracking a show with `episodes: null`.
- [ ] **M7–M8** — Verify moderator boundaries, new-account (`<24h`) limits, Redis failure behavior, notifications, `/api/cron/daily` execution, and Sentry delivery/redaction. Complete 200% zoom, keyboard-only, screen-reader, LCP/CLS, and policy reviews.
- [ ] **M9** — Verify deployment rollback and restore an encrypted backup into an isolated database. Confirm production domain, curate starter content, and complete the planned 50-person beta before wider release.

---

## 1. Start here

| What you need | Where to go |
|---|---|
| Exact stopping point for Rohit | [Exact stopping point & where Rohit starts now](#exact-stopping-point--where-rohit-starts-now) |
| Run the app without credentials | [Local preview](#2-run-the-project) |
| Prepare a group demo | [Walkthrough](#3-five-minute-team-demo) |
| Find a screen or understand a feature | [Routes](#4-screen-and-route-map) and [feature behavior](#5-how-the-features-work) |
| Trace a bug or edit code | [Architecture](#6-code-map-and-request-flow) and [database](#7-database-and-starter-data) |
| Configure a separate environment | [Configuration](#8-configuration-and-external-services) |
| Check changes or troubleshoot | [Testing](#9-verification-and-release-checks) and [troubleshooting](#10-troubleshooting) |
| Divide work between three people | [Milestones](#11-milestone-status-and-open-work) and [team workflow](#12-working-as-a-team-of-three) |

### Evidence available today (as of 17 December 2026)

| Check | Result and limits |
|---|---|
| Local app connected to Neon (`production`) | Verified by Rohit (16 Dec). 3 migrations recorded and 30 visible posts returned. |
| Google OAuth | Rohit fixed `invalid_client` secret mismatch; returned to username onboarding with linked account & unexpired session in Neon. Full onboarding completion, reload persistence, 2nd account, and revocation still pending (**M2**). |
| TypeScript & Vitest | Rechecked 17 Dec on `fix/episode-pagination` (`a8e74e1`): `tsc --noEmit` 0 errors; **5/5 files, 11/11 tests passed** (includes 2 new episode pagination tests). On `main` (`94a8bd6`): 5/5 files, 9/9 tests passed. |
| Prettier & Bundle budget | `prettier --end-of-line auto --check` clean on all changed files; `pnpm build` clean; `pnpm budget` = **`143285 bytes`** gzip estimate (under 180 KiB). |
| Playwright E2E (`pnpm e2e`) | **6/6 passed** (`49.2s`) on `main` (`94a8bd6`, 17 Dec) against local PGlite preview + Chrome. **Note:** not yet rerun on `fix/episode-pagination` (`a8e74e1`) or against Neon. |
| Manual 7-step core demo flow | **7/7 passed** (17 Dec) via Playwright verification script (including genre filter URL, `Watching` + `2 ep` + `9/10` persistence, inline preview save, nested reply, upvote & undo vote). |
| Live `/me/settings` checks | **5/5 passed** + logout cookie-clear & season-filter-preserve checks **3/3 passed** (17 Dec). Visually verified screenshots (`settings.png`, `after-home-320.png`, `after-home-1440-full.png`). |
| Live Tenrai M0 probe | All core endpoints `HTTP 200` (`278–1113ms`), `404` clean, rate limit `4 req/s` / `120 req/min`, `LIVE_METADATA=true` routes `200`, *One Piece* pages 2 & 12 verified. |
| Production | No production sign-off. `next start` verified to fail fast on missing hosted env (`src/instrumentation.ts`). Discord, Upstash, R2, cron, Sentry delivery, load tests, and backup restore are still unverified. |

---

## 2. Run the project

### Local preview

Use this for coursework, UI development and demos without a cloud account.

1. Clone the repository and open the directory containing `package.json`. Use Node.js 22+ (tested on `v24.18.0`) and `pnpm 12` (CI pins `12.16.1`; tested on `12.30.1`). Use the committed lockfile because multiple dependencies specify `latest`.
2. Start without `.env.local` or with `DATABASE_URL` empty.
3. Run:

```sh
node --version
pnpm --version
pnpm install --frozen-lockfile
pnpm dev
```

4. Open [Anivio locally](http://localhost:3000). Choose **Sign in → Try a local account**. Pick a username if prompted.
5. Open [Communities](http://localhost:3000/communities) and [Feed](http://localhost:3000/feed). Starter discussions should be visible. Stop with Ctrl+C when finished.

Without `DATABASE_URL`, development starts an in-memory PostgreSQL-compatible database using **PGlite**. It applies the SQL files and creates starter data on first use. **Restarting the process discards local preview changes.** The catalogue uses a Fall 2026 sample (`25` items). Poster artwork still needs network access.

> **Windows Git TLS tip:** If `git clone` / `git pull` / `git push` fails with `schannel: SEC_E_UNTRUSTED_ROOT`, run with `-c http.sslbackend=openssl` (or `git config http.sslbackend openssl` locally). TLS verification remains enabled.

### Persistent development with Google (for M2)

Use a separate authorized development database or isolated Neon branch (e.g., `dev-m2` branched from `production`). Never commit or distribute `.env.local`.

1. Create an ignored `.env.local` at the root from [.env.example](.env.example). Confirm `git check-ignore .env.local` returns `.env.local`.
2. Set `DATABASE_URL` (Neon child branch TLS URL), a private 32+ char `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, and `NEXT_PUBLIC_SITE_URL=http://localhost:3000`. Leave unused integrations unset.
3. On the Google Cloud OAuth web client, register origin `http://localhost:3000` and exact redirect `http://localhost:3000/api/auth/callback/google`. (Register `127.0.0.1` separately if used; stick to one hostname per session.) Add test users if the app is in Testing mode.
4. Only on a brand-new empty DB run `pnpm seed` once. A child branch of `production` already has the three migrations and starter data.
5. Run `pnpm dev`. Restart after changing credentials. Check [health](http://localhost:3000/api/health), sign in with Google, finish username selection, test watchlist reload persistence, `/me/settings`, `/u/<username>` privacy, and a second Google account.

Keep costs at zero by using local preview for routine work. Check current service quotas before provisioning or load testing.

---

## 3. Five-minute team demo

| Step | Action | Expected evidence |
|---|---|---|
| 1 | Browse Discover as a guest. Filter by genre and open a poster. | The URL reflects the filter. The detail view shows available metadata and discussion entry points. |
| 2 | Sign in with a preview account and save a show. | It appears in **Planned**. Change it to **Watching**, add progress and a personal score. Reload the watchlist. |
| 3 | Create a community and open its composer. Type `@` followed by part of a sample title. Select a result, preview and publish. | The published post contains a selectable anime reference. |
| 4 | Open that reference and save a different show from the preview. | The reader stays in the discussion. The new show appears in the private list. |
| 5 | Reply, add a nested reply, vote, undo a vote and reveal a marked spoiler. | Replies retain context, totals change and protected text needs an explicit reveal. |
| 6 | Open a show with episodes and enter the same episode twice. | Both visits lead to the same discussion. |
| 7 | Use a second browser profile in preview mode to visit the first account's watchlist URL. | The public profile is accessible. Someone else's watchlist returns a missing page. |

*(All 7 steps verified passing on 17 December 2026 in local preview mode.)*

---

## 4. Screen and route map

| Route | Current purpose |
|---|---|
| `/` | Ice wordmark, search, seasonal poster grid, filters (`320px`-safe) and two trending discussions after exact 2 rows at every breakpoint. |
| `/season` | Seasonal catalogue with dynamic `seasonOptions()` (sample-derived in preview, rolling 12 years live). Preserves chosen season on `Clear filters`. |
| `/top` | Score-sorted rows with poster, persistent global rank (`(page - 1) * 25 + i + 1` across pages) and watchlist control. |
| `/search` | Anime, Posts, Communities and Comments tabs. Try `/search?q=anime&tab=Posts`. |
| `/anime/[malId]` | Show details, provider attribution, tracking, episodes (paginated in `fix/episode-pagination`) and related posts. |
| `/anime/[malId]/episodes/[n]` | Episode discussion, created on demand through a signed-in action. |
| `/feed` | Global Hot, New or Best feed (respects saved default feed sort preference from `/me/settings`). |
| `/communities`, `/c/create`, `/c/[slug]` | Directory, community creation, membership and community feed. |
| `/c/[slug]/submit`, `/c/[slug]/p/[postId]` | Composer and discussion detail with replies and contextual actions. |
| `/auth/signin`, `/auth/onboarding` | Provider selection, local preview login, username selection and return destination. |
| `/u/[username]` | Public identity and visible authored posts and comments (no private account info). |
| `/watchlist`, `/u/[username]/watchlist` | Personal shortcut and owner-only list or grid (respects saved default watchlist view preference) with status and title filters. |
| `/me/settings`, `/notifications` | Owner-only account info, default feed sort & watchlist view preferences, sign-out, account deletion, in-app replies/mentions with read state. |
| `/mod`, `/mod/log` | Scoped report review and administrator audit history. |
| `/about`, `/guidelines`, `/privacy`, `/terms` | Informational pages. Final policy review is outstanding. |
| `/problem`, `/sitemap.xml` | Failure feedback and dynamic public route listing. |

---

## 5. How the features work

### Ice design and discovery

The selected Ice theme uses midnight surfaces, pale ice-blue actions, a pixel wordmark and a shader sky. The adapted visuals are credited in [THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES). Edit tokens in [style.css](src/app/style.css). The layout loads self-hosted Space Grotesk, Inter and JetBrains Mono through Fontsource. The UI uses custom React components, Lucide icons, CSS and Tailwind utilities.

The poster grid uses 2 columns below 640 px, 3 from 640, 4 from 768, 5 from 1024 and 6 from 1280. Discussion layouts use a 680 px column and 300 px sidebar. The detail layout allows a 720 px reading column. On `max-width: 480px`, decorative filter icons hide so `"Current season"` renders cleanly without clipping at `320px`. `.trends` sits on CSS Grid row 3 (visually after exact 2 rows at every breakpoint). Reduced-motion styles, keyboard focus, loading, error and missing-page states are present.

Season and page choose a provider collection (`PAGE_SIZE = 25`). Genre and status filtering plus popularity, score and title sorting operate on the returned page; active `genre` options stay selectable even on empty filtered pages, and `Next page →` follows Tenrai's `hasNext` flag (falling back to `data.items.length >= PAGE_SIZE` on legacy snapshots).

### Identity, communities and writing

- Auth.js uses Google and Discord providers. With PostgreSQL, the Drizzle adapter persists users, provider accounts and sessions. The preview uses a separate local cookie and a session row. The viewer lookup excludes deleted users.
- Onboarding accepts 3–24 letters, digits, underscores or hyphens. `admin`, `mod`, and `anivio` are reserved. Return destination carries through sign-in.
- `/me/settings` displays owner-only metadata (username, private email if set, role, karma, member since, linked providers capitalized, active sessions count, saved shows & joined communities counts) and saves default feed sort (`Hot`/`New`/`Best`) & watchlist view (`list`/`grid`) in `HttpOnly`, `SameSite=Lax` cookies (`Secure` in production), cleared safely with matching attributes on logout and after DB commit on account deletion.
- Community creation establishes ownership. Members can join or leave. Server actions check membership and role where required.
- The lazy-loaded Tiptap composer supports preview and per-community drafts in browser session storage. Server validation restricts document structure and formatting.
- Selecting an anime suggestion inserts `@[MAL_ID]`. Published references open a preview with tracking (modal `aria-label` is distinct from `<Watch>`'s edit dialog). Plain `@username` handles notifications (max 5 distinct names per scan).
- Spoiler bodies require an explicit reveal action. Search excludes marked spoiler posts and comments. Media attachments are rejected on spoiler posts.

### Conversations, safety and privacy

- Feed queries sort pins first, then Hot rank, creation time, or Wilson lower bound for Best (respecting `pref_sort` when `?sort=` is omitted). Uses `after` cursor (30 posts/page); comments use 50 roots/page + offset.
- PostgreSQL `ltree` stores reply paths (max depth 8). Branch navigation caps rendered depth.
- Votes support up, down, and neutral, updating totals, scores, and author karma.
- Three eligible open reports (reporters `>24h` old at report time) auto-filter content into `/mod`. Moderators/owners act within their communities; admins can shadowban.
- Visibility views exclude unpublished content and deleted or shadowbanned authors.
- Account deletion requires exact `DELETE MY ACCOUNT`, atomically clears sessions, provider links, memberships, watchlists, received notifications, queues media cleanup, anonymizes identity fields, replaces authored content, and clears preference cookies after commit.

### Tracking and episode threads

One click saves as `planned`. Existing entries support `watching`, `completed`, `dropped`, editing, or removal. Personal scores are optional integers `1–10`. Progress must be a nonnegative integer and cannot exceed a known total (`episodes: null` shows allow open progress).

Episode creation takes a transaction-level advisory lock on show + episode, checks for an existing mapping, then creates a post in `c/episodes` only when needed.

---

## 6. Code map and request flow

Anivio is one Next.js 16 App Router application using React 19 and strict TypeScript. Most pages share one dynamic catch-all Server Component (`src/app/[[...path]]/page.tsx`).

```mermaid
flowchart TD
  Browser --> Page["Server-rendered page"]
  Browser --> Controls["Editor, filters, tags and watchlist"]
  Controls --> Actions["Server actions"]
  Page --> Viewer["Auth.js or preview session"]
  Actions --> Viewer
  Viewer --> DB["PostgreSQL or local PGlite"]
  Actions --> DB
  Page --> DB
  Page --> Catalog["Metadata module"]
  Catalog --> Redis["Optional Upstash"]
  Catalog --> DB
  Catalog --> Tenrai
  Controls --> Upload["Signed upload route"]
  Upload --> R2["R2 staging"]
  Actions --> Media["Sharp validation and publication"]
  Media --> R2
```

| Source | Responsibility |
|---|---|
| `src/app/[[...path]]/page.tsx` | Route dispatch, metadata, navigation, server queries, page composition, feeds, `/me/settings`, and thread rendering. Main editing hotspot. |
| [Layout](src/app/layout.tsx), [styles](src/app/style.css), [Sky](src/components/Sky.tsx), [Pixel](src/components/Pixel.tsx) | Fonts, tokens, breakpoints (`480px` mobile filter rule, full-width `.stack label select`), and Ice identity. |
| [Interactive](src/components/Interactive.tsx) | Search suggestions, save dialog (distinct edit modal `aria-label`), spoiler reveal, anime previews, filters, and posters. |
| [Editor](src/components/Editor.tsx), [LazyEditor](src/components/LazyEditor.tsx), [Document](src/components/Document.tsx), [Upload](src/components/Upload.tsx) | Authoring, deferred editor loading, safe rendering, and image selection. |
| [Auth](src/auth.ts), [database](src/lib/db.ts), [limits](src/lib/limits.ts) | Identity, database selection, parameterized SQL, transactions, and Redis token buckets. |
| [Actions](src/modules/actions.ts) | `act` (`preferences`, `logout`, `delete`, posts, votes, mod, etc.), `save`, and `reveal`. |
| [Document validation](src/modules/document.ts), [media](src/modules/media.ts) | Zod schema, text extraction, staged media, Sharp processing, and cleanup. |
| [Catalogue](src/modules/metadata/index.ts), [policy](src/modules/metadata/policy.ts), [sample](src/modules/metadata/sample.json) | Tenrai calls, `hasNext`, `PAGE_SIZE = 25`, `seasonOptions()`, normalization, rating filters, snapshots, paginated `episodes()` (on `fix/episode-pagination`), and preview data. |
| [Instrumentation](src/instrumentation.ts), [sitemap](src/app/sitemap.ts), [Next config](next.config.mjs) | Hosted env fail-fast check, redacted Sentry hook, sitemap, and framework config. |
| [Scripts](scripts), [SQL](drizzle), [unit tests](src/test), [browser tests](e2e) | Seed/bootstrap, staging probes, load tests, and regression suites. |

### HTTP endpoints

| Endpoint | Contract |
|---|---|
| `/api/auth/[...nextauth]` | Auth.js handlers for provider sign-in, callbacks, sessions, and sign-out. |
| `GET /api/search/anime?q=...` | Trims query to 80 chars, returns up to 8 suggestions, empty array for blank input, can return 429. |
| `POST /api/upload/sign` | Same-origin + onboarded viewer required. Validates size/type before short-lived upload URL. |
| `GET /api/health` | Reads `visible_posts` view and checks Redis when configured. Can return 503. Metadata status reflects pause flag, not live probe. |
| `GET` or `POST /api/cron/daily` | Bearer `CRON_SECRET` required. Queues abandoned uploads (`>24h`), clears old audit IP hashes (`>30d`), deletes expired sessions and old search snapshots, runs cleanup, and refreshes catalogue. |

### Metadata behavior

MAL IDs identify shows across posts, watchlists, and episodes. Shared in-flight promises deduplicate concurrent requests. Next's `unstable_cache` revalidates after 300s. On miss: Redis → fresh PostgreSQL snapshot (`1h` search, `24h` lists/detail) → Tenrai (`5s` timeout, 3 attempts with backoff; `429` pauses via Redis; `404` cached 10m; safe-title check requires valid ID, title, accepted rating, matching detail ID). On outage, dated older snapshots serve; persistent mode without snapshots shows unavailable; preview falls back to `sample.json`.

**Live Tenrai limits (verified 17 Dec 2026):** `4 req/s`, `120 req/min` per IP (`ratelimit-policy` header). Anivio's `allow("outbound", 2, 1)` stays safely under at `2 req/s`. **There is no active AniList adapter** (recommended to keep out of MVP).

**Episodes pagination:** On `main` (`94a8bd6`), `episodes(id)` only fetches page 1 (max 100 episodes). On local branch `fix/episode-pagination` (`a8e74e1`), it paginates up to `MAX_EPISODE_PAGES = 20` (`2,000` eps), deduplicates by episode number, and protects stale caches from partial refresh failures.

---

## 7. Database and starter data

[Seed script](scripts/seed.mjs) reads numbered SQL files in lexical order. For remote DBs it takes a transaction advisory lock, creates `migrations` ledger if needed, applies missing filenames, and inserts starter content. Local preview runs the same SQL in memory. Preserve applied migrations and add the next numbered file for changes.

| Migration | Contents |
|---|---|
| [0001_core.sql](drizzle/0001_core.sql) | Core schema, constraints, indexes (`ltree`, `pg_trgm`, `citext`). |
| [0002_platform.sql](drizzle/0002_platform.sql) | Auth.js column alignment, pin/lock, vote counters, Wilson score, comment status, notifications, uploads, visibility views. |
| [0003_release.sql](drizzle/0003_release.sql) | Branch, feed, comment, report, upload, expiry, snapshot indexes; narrow aging of audit IP hashes. |

Tables/views: `users`, `accounts`, `sessions`, `communities`, `community_members`, `posts`, `post_tags`, `post_media`, `comments`, `post_votes`, `comment_votes`, `visible_posts`, `visible_comments`, `watchlists`, `episodes`, `episode_threads`, `provider_snapshots`, `reports`, `moderation_actions`, `audit_log`, `jobs`, `notifications`, `uploads`, `migrations`.

Starter seed creates **Anivio** system user, 8 communities (`anime`, `seasonal`, `reviews`, `animation`, `recommendations`, `soundtracks`, `manga`, `episodes`), and 30 tagged discussion prompts across the first 7 (`episodes` is reserved for generated threads).

---

## 8. Configuration and external services

Share variable **names only**. Never commit or send `.env.local`, OAuth JSON files, personal identifiers, database dumps, session cookies, signed URLs, or raw callback logs. Rotate any exposed credential at its source (confirm the originally exposed Google secret is disabled).

| Integration | Configuration names | State (17 Dec 2026) |
|---|---|---|
| Neon PostgreSQL | `DATABASE_URL` | Project `Anivio` (`shiny-sun-55694290`) ready; Rohit verified `production` branch. Create `dev-m2` child branch for M2 testing. |
| Auth.js and Google | `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | Initial login verified by Rohit on 16 Dec. Dhruv generated local `AUTH_SECRET` only; M2 completion pending on Rohit's side. |
| Discord | `AUTH_DISCORD_ID`, `AUTH_DISCORD_SECRET` | Provider wired; live test pending (`/api/auth/callback/discord`). |
| Public origin | `NEXT_PUBLIC_SITE_URL` | Local uses `http://localhost:3000`; hosted validation requires `https://`. |
| Tenrai | `TENRAI_BASE_URL`, `LIVE_METADATA` | Verified live (17 Dec). Default `https://api.tenrai.org/v1`. Preview opts in with `LIVE_METADATA=true`. |
| Upstash | `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Implemented; hosted behavior pending. |
| Cloudflare R2 | `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PUBLIC_URL` | Requires Redis + separate media origin. Live upload/cleanup pending. |
| Scheduled work | `CRON_SECRET` | [vercel.json](vercel.json) runs daily `03:15 UTC`. Hosted execution pending. |
| Sentry | `SENTRY_DSN` | Server hook strips user/request/extra/breadcrumbs. Delivery/redaction check pending. |

[Hosted validation](scripts/environment.mjs) requires both OAuth providers, Redis, R2, Sentry, and distinct `AUTH_SECRET`/`CRON_SECRET` (32+ chars). Production `next start` enforces this automatically via `src/instrumentation.ts`.

**Rate limits:** Without Redis, dev bypasses and prod denies guarded requests; Redis errors deny. Limits: 5 posts, 30 comments, 30 reports / hour; 120 votes / min (`0.25x` and no HTTP links for accounts `<24h` old; local preview accounts start 4 days old).

**Media:** JPEG/PNG/WebP up to 5 MiB, signed PUT 180s, max 4 images, alt text up to 500 chars, Sharp resize within `1920 × 1920` WebP.

**Backups:** [.github/workflows/backup.yml](.github/workflows/backup.yml) is gated by `ANIVIO_BACKUPS_ENABLED` and separate backup credentials. Must be executed and restored into an isolated DB before launch.

---

## 9. Verification and release checks

| Command | What it checks |
|---|---|
| `pnpm check` | TypeScript strict check (`tsc --noEmit`). |
| `pnpm test` | Vitest suite (`11` tests on `fix/episode-pagination`, `9` on `main`). |
| `pnpm build` then `pnpm budget` | Webpack prod build + shared route gzip estimate (`143285 bytes`, target `<180 KiB`). |
| `pnpm exec prettier --end-of-line auto --check <files>` | Formatting check (use `--end-of-line auto` on Windows CRLF). |
| `pnpm e2e` | Playwright with Chrome (`6` specs incl. axe WCAG AA). |
| `pnpm preflight` | Hosted env validation only. |
| `pnpm verify:services` | Hosted validation + PostgreSQL, Upstash, R2, and Tenrai probes. |
| `node scripts/postgres-smoke.mjs` | PostgreSQL concurrency checks (disposable `TEST_DATABASE_URL`). |
| `k6 run scripts/load.js` | 200 VUs / 30s (`BASE_URL` + `THREAD_PATH`, target `<400ms` p95, 0 failures). |

**Before Playwright:** Use a credential-free `.env.local` and free port `3000`. If a local HTTP proxy (`http_proxy`) causes Playwright's `reuseExistingServer` probe to skip starting the server, start `pnpm dev -H 127.0.0.1` first, then run `pnpm e2e`. Never point destructive tests or `k6` at shared live data.

### Evidence still needed

- 200% zoom, keyboard-only navigation, reduced motion, and screen-reader audit across key screens.
- Mobile LCP `< 2.5s`, CLS `< 0.1`, `44px` tap targets, contrast `>= 4.5:1`, compressed JS `<180 KB` feed/discover & `<200 KB` show page.
- 1,000-comment thread order/depth rejection + isolated `k6` p95 latency separate from server render time.
- Failure injection: stale/missing snapshots, disabled Redis, read-only DB, expired sessions, failed uploads, interrupted writes.

---

## 10. Troubleshooting

| Symptom | First checks |
|---|---|
| `git` fails with `SEC_E_UNTRUSTED_ROOT` (Windows) | Use `git -c http.sslbackend=openssl ...` or `git config http.sslbackend openssl` (keeps TLS verification enabled). |
| `pnpm e2e` fails immediately with `ERR_CONNECTION_REFUSED` | Check if `http_proxy` is set; start `pnpm dev -H 127.0.0.1` manually first, then run `pnpm e2e`. |
| Preview login missing or old demo data gone | Check whether `DATABASE_URL` is set. In-memory PGlite resets on restart. |
| `next start` crashes on missing deployment settings | Expected — `src/instrumentation.ts` enforces complete hosted env in production mode. Use `pnpm dev` locally. |
| Google returns `invalid_client` | Confirm ID + enabled secret match the same web client; replace privately and restart. |
| Google redirect mismatch | Match scheme, host (`localhost` vs `127.0.0.1`), port, and `/api/auth/callback/google` exactly. |
| Google succeeds but asks for a username | Expected onboarding flow — pick an available username. |
| Neon hostname resolution fails | On Windows networks that permit it, `$env:ANIVIO_NEON_DNS='1.1.1.1'` before `pnpm dev` (app-only, preserves TLS). |
| Health green but catalogue empty | Health doesn't fetch live anime; check provider status, snapshot age, and filters. |
| Upload unavailable | Check Redis, all R2 vars, same origin, onboarded session, size, format, alt text, and spoiler flag. |

---

## 11. Milestone status and open work

| Stage | Present / verified | Remaining acceptance work |
|---|---|---|
| M0 · Provider preparation | Sample data, MAL validation, outage tests, **live Tenrai probe + rate limits + terms review (17 Dec)** | Formalize team AniList decision (recommended: out of MVP) and confirm artwork rights. |
| M1 · Foundation | Next.js, Ice shell, grid, SQL migrations, CI, **clean build/test/budget/E2E & 5-viewport screenshots + Task #2 UI polish merged (`e6a034b`)** | Deploy isolated preview (e.g., Vercel preview). |
| M2 · Identity | Auth.js, Google/Neon initial login, Discord wiring, onboarding, profiles, deletion, **Task #3 `/me/settings` info & prefs merged (`94a8bd6`)** | **← START HERE:** Complete onboarding, reload watchlist, test 2nd Google account isolation, session expiry & revocation, Discord OAuth, staging callbacks. |
| M3 · Discovery | Seasons (dynamic), `/top` (global rank), `hasNext`, search, details, snapshots, **episode pagination (`a8e74e1`, unpushed)** | Push/merge `a8e74e1`, test live outage fallback & missing episode data, decide cross-page filtering. |
| M4 · Publishing | Communities, editor, drafts, mentions, media handlers | Verify R2 signed uploads end-to-end, rejected files, orphan cleanup, and cross-user isolation. |
| M5 · Discussion | `ltree` paths, voting, ranking, spoiler reveal, branch navigation | Verify order, concurrent writes, and hosted `k6` latency under load. |
| M6 · Tracking | Private lists, previews (distinct dialog label), tagged posts, episode reuse | Test mobile preview a11y, `episodes: null` shows, and concurrent episode thread creation. |
| M7 · Safety | Reports, auto-filter, scoped review, admin actions, audit protections | Test cross-community denial, abuse paths, Redis limits, and visibility surfaces. |
| M8 · Hardening | Unified search, inbox, health, cron, Sentry redaction hook, sitemap, axe tests | Confirm Sentry delivery, cron execution, backup/recovery, screen-reader/CWV, product measurement, and policy review. |
| M9 · Launch | Starter content, backup workflow, deployment config | Pick domain/staging target, verify rollback & encrypted backup restore, curate prompts, approve beta users, launch 50-person beta. |

Keep streaming, direct messages, real-time chat, payments, custom ML recommendations, native apps, email notifications, and character tagging outside this MVP.

---

## 12. Working as a team of three

Suggested ownership only. Since Dhruv is stepping back temporarily, **Rohit** is currently taking over active ownership starting at **M2**.

| Workstream | Primary files | Next deliverable |
|---|---|---|
| Interface & accessibility | `src/components`, `src/app/style.css`, layout & presentation | Zoom/keyboard/screen-reader check, policy page polish, mobile preview a11y. |
| Identity, data & reliability | `src/auth.ts`, `src/lib`, `drizzle`, `scripts`, hosted config | **Immediate priority (Rohit):** Neon `dev-m2` + Google OAuth M2 completion, Discord, Upstash/R2 staging, Sentry/cron, backup restore. |
| Catalogue, community & QA | `src/modules`, `src/test`, `e2e`, API handlers | Merge `fix/episode-pagination` (`a8e74e1`), rerun `pnpm e2e`, outage/concurrency tests, `episodes: null` tracking test. |

### Collaboration checklist

1. Pull latest `main` (`94a8bd6`) and wait for `fix/episode-pagination` (`a8e74e1`) to be pushed & merged.
2. Use short branches (`feat/...`, `fix/...`, `docs/...`) and Conventional Commits. Agree before parallel edits to `src/app/[[...path]]/page.tsx` and `src/modules/actions.ts`.
3. For Next.js changes read [AGENTS.md](AGENTS.md) and the installed guide under `node_modules/next/dist/docs/`. Do not commit auto-generated `next-env.d.ts` churn. Preserve `pnpm-lock.yaml`.
4. Before merging, run `prettier --end-of-line auto --check`, `pnpm check`, `pnpm test`, `pnpm build`, `pnpm budget`, and `pnpm e2e`. Remove secrets and identifying info from screenshots and PR descriptions.
5. Update this handover (and owning specs) with dates and real evidence after closing each milestone item.

### Further reading

| Document | Use it for |
|---|---|
| [CONTEXT.md](CONTEXT.md) | Previous handover snapshot (revision `5400187`, prior to 17 Dec updates) |
| [README.md](README.md) and [docs/README.md](docs/README.md) | Product overview and documentation index |
| [docs/PRODUCT_SPEC.md](docs/PRODUCT_SPEC.md) | User journeys, requirements (`FR-001`–`FR-041`), and scope |
| [docs/DESIGN.md](docs/DESIGN.md) | Ice direction, responsive behavior, and accessibility targets |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | System boundaries, dependencies, and ADRs |
| [docs/BACKEND.md](docs/BACKEND.md) | Data contracts and intended business rules |
| [docs/OPERATIONS.md](docs/OPERATIONS.md) | Deployment, credentials, recovery, and quality gates |
| [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) | Milestones, task IDs, Git process, and prior verification |

When plans disagree with the current implementation, reproduce the behavior, check the linked code and migrations, then update the owning specification in the same change.

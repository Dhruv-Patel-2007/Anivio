# Anivio — Development Roadmap, Engineering Standards & Changelog

> **Single Source of Truth (SSOT) for Milestones, Task Checklists, Git Workflow & Release History**  
> Status: Implementation in progress · 16 December 2026

## M8 reader hardening

The local benchmark uses an optimized disposable Next.js copy with synthetic PGlite records. The standard release build keeps its environment checks. No hosted database, OAuth provider, external artwork, Sentry project or paid service is needed to collect the local samples.

The optional [reader server](../scripts/reader-server.mjs) shares one unfinished HTML render between overlapping anonymous requests to the same public path. After completion it discards the result. Cookie-bearing requests, credentials, non-GET methods, query strings, prefetches and React Server Component requests bypass sharing. Tests cover independent paths, fresh subsequent requests, session isolation and Set-Cookie fallback. See [operational limits](OPERATIONS.md#anonymous-reader-server).

**Workload.** After a warm-up, 200 Node clients alternated Feed and the 1,000-comment wide discussion for 30 seconds. Each read consumed the body and checked the expected heading. The load generator ran separately from the server on the same machine. Results are measured HTTP time to first byte and include queueing. They do not establish server-only processing time or hosted k6 capacity.

| Local server | Completed reads | Feed p95 | Thread p95 | Errors |
| --- | ---: | ---: | ---: | ---: |
| Standard Next.js | 1,374 | 6,758 ms | 6,213 ms | 0 |
| Optional Node reader server | 41,084 | 211 ms | 204 ms | 0 |
| Optional Node reader server after connection tuning | 50,014 | 172 ms | 162 ms | 0 |

Both separate-process runs of the optional server met the 400 ms local thread target. Sharing an event loop between the load driver and renderer produced more variable timings. One earlier run recorded 72 connection resets. The listener now keeps idle sockets alive for 60 seconds. The final same-process diagnostic completed 20,400 requests with zero errors, Feed p95 422 ms and thread p95 399 ms. This leaves very little headroom. Vercel and the default Next.js command do not run this listener.

**Discover.** The initial document now contains the hero and priority poster fallbacks. The nested discussion boundary can continue streaming. A single rounded SVG path replaces individual pixel rectangles. The CSS hero remains on mobile and reduced-motion displays. On a 390 × 844 Chrome viewport with DPR 2, 4× CPU throttling, 100 ms latency, 9 Mbps download and blocked external artwork, three fresh contexts measured LCP of 2,248, 1,688 and 1,616 ms. Maximum CLS was 0.0024. A separate Feed sample was 2,736 ms. Repeat with real artwork and on physical devices before release.

**Regression evidence.** 74 Vitest tests and 25 Chrome journeys passed, including Discover with JavaScript disabled and remote artwork blocked. Chrome used a local 240-second per-test allowance. Strict TypeScript and the release build passed. The shared route estimate was 145,524 gzip bytes.

## M8 thread performance and recovery

**Release status remains open.** A local simulation with 200 readers had zero errors after optimization, but thread p95 exceeded 400 ms. A hosted k6 run and a server processing trace are still required.

The benchmark used a disposable optimized Next.js copy bound to loopback with PGlite fixtures and no hosted services. One post had 1,000 roots. A second had one root and 999 direct replies. Each warm result below uses 20 signed-out requests per shape after a warm-up. Times measure HTTP time to first byte, including queueing. Sizes are uncompressed response bytes. The first cold request on the final run took 2.74 seconds including local database initialization.

| Shape | Initial p95 | Final p95 | Final p95, four readers | Response bytes before → after |
| --- | ---: | ---: | ---: | ---: |
| Flat | 64 ms | 38 ms | 104 ms | 286,694 → 46,326 |
| Wide | 477 ms | 31 ms | 93 ms | 5,283,960 → 47,148 |

The initial wide response rendered all 1,000 comments. The [shared query](../src/modules/thread.ts) now returns the root and 50 replies. Chrome followed the continuation to 50 distinct replies. The [database tests](../src/test/discussion.test.ts) walk all 999 replies with tied timestamps, retain spoiler protection and check depth-eight navigation. An intermediate query plan materialized 2,000 visible rows repeatedly. Looking up visible rows by ID reduced the sampled wide query from 54.7 to 2.6 ms.

**Load simulation.** With k6 unavailable locally, a Node client ran 200 concurrent loops for 30 seconds, alternating Feed and the wide thread and allowing outstanding loops to finish. Early runs had connection resets. The final run completed 1,043 responses per route with zero failures. Feed p95 was 5,404 ms and thread p95 was 3,805 ms. The client and server shared a machine and the database ran in process. Profile queueing, rendering and PostgreSQL separately before making capacity claims. Keep the [load thresholds](../scripts/load.js) unchanged.

**Mobile sample.** Chrome at 390 × 844, device scale 2, 4× CPU throttling, 100 ms latency and 9 Mbps download measured 876 ms thread LCP. Discover measured 2,724 and 3,612 ms and Feed 2,716 and 1,564 ms. CLS stayed below 0.001 and no horizontal overflow appeared. External requests were blocked. The missing-artwork placeholder was the largest Discover paint on the repeat run. Verify with representative artwork on isolated staging before signing off the 2.5-second target.

**Local recovery drill.** The [snapshot test](../src/test/recovery.test.ts) restored a fresh PGlite database from synthetic data after changing and closing the source. The nested reply, spoiler masking, watchlist ownership and 30-post count after reseeding survived. Encrypted PostgreSQL restore, hosted scheduling and object storage recovery remain separate checks.

**Regression checks.** All 71 Vitest tests and 24 Chrome journeys passed. The browser run used a 240-second allowance per test in a credential-free copy. Strict TypeScript, formatting, syntax checks and the unmodified release build passed with a 145,424-byte shared route gzip estimate.

## M8 accessibility and responsive layout

Chrome reproduced a compact menu that stayed open after Escape. Escape now closes it and returns focus to the trigger. Tab out closes the disclosure without moving focus back. The current page is marked in the menu and highlighted in the bottom navigation. The composer wraps formatting buttons, exposes Heading and Quote toggle state and keeps the spoiler label easy to activate.

- [Keyboard checks](../e2e/accessibility.spec.ts) exercise the compact menu at 320, 640 and 768 CSS pixels, including 640 × 360 landscape. Existing checks cover skip navigation and search suggestions with reduced motion.
- [Composer checks](../e2e/composer.spec.ts) verify 44 × 44 CSS pixel minimum buttons and no horizontal toolbar scrolling at 320, 390, 640, 768, 1024 and 1440 pixels. Heading and Quote toggle with Enter.
- At 200% site zoom in an isolated Chrome profile, a 1280-pixel window gave a 631 CSS pixel viewport. Discover, Feed, Communities, sign-in, a populated show, Episode 2 and the loaded composer had no horizontal document overflow or horizontally clipped controls in the sample. The editor showed seven buttons and visible keyboard focus.
- Release checks still need a screen reader and real touch hardware. Check page announcements, focus after closing dialogs, spoiler reveal, suggestion announcements and editor controls. Automated checks cannot confirm the spoken experience.

All 24 Chrome journeys passed with a local 240-second per-test allowance. The repository timeout is unchanged. All 69 Vitest tests, strict TypeScript, formatting and the optimized build passed. The shared route gzip estimate was 145,423 bytes. Tests used isolated local data and no hosted credentials.

## Development monitoring verification

The local health endpoint returned HTTP 200 with Neon dev-m4 and Redis responding. The six safety tests passed, including mocked redaction. One synthetic server error passed through the request hook and a test transport that forwarded only selected fields. Sentry accepted it with HTTP 200. The operator confirmed **ANIVIO-DEV-1** in the development dashboard with one event and zero associated users. This verifies development delivery. Staging, production and a full live payload audit remain outside this check.

Local unauthenticated GET and POST requests to `/api/cron/daily` both returned 403 with no-store. See the [isolated daily maintenance test](#isolated-daily-maintenance).

## Isolated daily maintenance

The [safety suite](../src/test/safety.test.ts) applied all three migrations to a fresh in-memory PGlite database. Authorized GET followed by POST returned HTTP 200 and no-store each time. Both passes preserved the active session, recent upload, recent search snapshot, older anime snapshot and recent audit hash. The expired session, 25-hour upload and stale search result disappeared. The 31-day audit row remained with its IP hash cleared.

The real queue sweep removed one simulated object across both passes and left no queued jobs. Both calls requested the seasonal catalog from a stub. No live storage, provider, scheduler or Neon connection was required. All 69 Vitest tests across 16 files, strict TypeScript, formatting and the optimized build passed. The shared route estimate was 145,352 gzip bytes. Chrome passed 22 of 23 journeys on the first run. The post-locking permissions test timed out at 120 seconds and passed alone with a 240-second allowance. The repository timeout is unchanged.

## M4 branch integration

[PR #5](https://github.com/Dhruv-Patel-2007/Anivio/pull/5) merged into main at `e5479e0` after CI passed, including PostgreSQL concurrency.

The local branch `feat/m4-integration` joins main at `4943a9e` and all nine feature commits through `a6a9864`. Both original branches retain their history. The sections below describe earlier milestone runs.

| Area | Integrated behavior |
| --- | --- |
| Feed | Typed scopes, scoped Previous and Next cursors, recovery to page one, safe anime excerpts, SQL spoiler masking and explicit reveal and hide. |
| Composer | Restore title, body and spoiler only for matching viewer, community, edit target and server version. Keep legacy marker previews, structured anime tags, cursor placement, throttled search fallback and accessible toolbar states. |
| Publication | Recheck the session and membership. Apply shared edit permissions and new-account link rules to the title and body before image processing. Store structured JSON and canonical anime references transactionally. |
| Media and cron | Preserve dynamic configuration, signed headers, failed-signing rollback, owner-only claims, expiry and orphan protection. Keep timing-safe cron authorization and non-cacheable responses. |

The optimized build passed. The shared app route measured an estimated 145,372 gzip bytes against the 180 KB budget. TypeScript and Prettier passed. All 68 Vitest tests across 16 files and 23 Chrome journeys passed in a separate checkout with no service credentials. Playwright ran one worker on a dedicated loopback port with server reuse disabled. PGlite runs the migrations and seed, both feed datasets, composer isolation, staged attachment cases and discussion tests. The standalone PostgreSQL concurrency smoke test requires a disposable PostgreSQL instance and remains a CI gate. No new migration, hosted configuration or Cloudflare activation is part of this merge.

## Ice implementation notes

## M4 community verification

### M9 local launch-polish verification

Added dynamic `src/app/robots.ts` (allowing public pages, disallowing `/api/`, `/auth/`, `/mod`, `/me/`, `/notifications`, `/problem`, `/search`, `/u/*/watchlist`, and `/c/*/submit`, and linking `/sitemap.xml`) and `src/app/icon.svg` using the Anivio brand mark. Added normalized `metadataBase` in `src/app/layout.tsx`, replaced the internal database hint in `src/app/error.tsx` with a visitor-safe error message, and marked `/watchlist` and `/c/[slug]/submit` as `noindex` with normalized canonical origins in `generateMetadata()`. Extended `src/test/safety.test.ts` and `e2e/safety.spec.ts` to cover `/robots.txt`, `/icon.svg`, and `/c/anime/submit` `noindex`.

### M7–M8 safety, moderation and hardening verification

Replaced direct string comparison in `src/app/api/cron/daily/route.ts` with trimmed, length-checked `timingSafeEqual` bearer authorization and added `Cache-Control: no-store` on both `403` and `200` responses. Hardened `src/instrumentation.ts` to also delete `event.contexts` inside `beforeSend` (keeping `defaultIntegrations: false` and message-only `onRequestError` tags). Added `Retry-After: 2`, `Cache-Control: no-store`, and safe empty-string `AUTH_SECRET` fallback in `src/app/api/search/anime/route.ts`, and trimmed trailing slashes on `NEXT_PUBLIC_SITE_URL` in `src/app/sitemap.ts`.

Hardened `src/modules/actions.ts` to apply the `<24h` new-account `https?://` link block across both `title` and `body` on `post`, `edit`, and `comment`, and prevented admins from accidentally shadowbanning themselves (`target.author_id === uid`). Added `"mod"` to the `<Suspense>` bypass in `src/app/[[...path]]/page.tsx` so unauthorized visits to `/mod` and `/mod/log` return real HTTP `404` instead of HTTP `200`.

Added `src/test/safety.test.ts` (6 tests covering timing-safe cron `GET`/`POST`, `health` DB/Redis/paused responses, `search/anime` `429`/`503` contracts, Sentry PII redaction and `onRequestError` tags, sitemap slash normalization, and PGlite checks for `<24h` vs `>=24h` 3-report auto-filter thresholds, duplicate report rejection, and 30-day `audit_log` retention) and `e2e/safety.spec.ts` (real HTTP `404` on `/mod` and `/mod/log` for guests and regular members, cron `403`, health `200`, policy pages, sitemap, and `/notifications`).

Strict TypeScript, all 62 Vitest tests across 16 files, webpack build, bundle budget (`145,204` bytes gzip estimate), and all 6 targeted Chrome E2E journeys (`controls`, `membership`, `safety`, `trust`) passed locally. Live cron invocation, Sentry event arrival, Upstash Redis outage recovery in staging, mobile 4G LCP profiling, manual screen-reader checks, and backup restore remain hosted release gates.

### M5–M6 discussion and tracking verification

Bypassed `<Suspense>` for `/c/[slug]/p/[id]` and verified raw post ownership and community slug in `thread()` so malformed UUIDs, nonexistent posts, and cross-community post URLs return real HTTP `404` while soft-removed posts inside their own community still display `[Removed]` with their surviving replies. Reused `isUuid()` in `thread()` and validated `?branch=` belongs to the current post, falling back to the full discussion instead of showing an empty thread.

Hardened `src/modules/actions.ts` to validate vote values (`-1`, `0`, `1`), cap comment bodies at `10,000` characters before DB writes, scope the 3-report auto-filter check by `target_type`, and guard missing `episodes` community lookup during episode-thread creation. Hardened `SearchBox` in `src/components/Interactive.tsx` to check `r.ok` and `Array.isArray(results)` on `/api/search/anime` responses, and keyed the `Watch` dialog form by `[entry.status, entry.episodes_watched, entry.score ?? ""].join(":")` so edits and `+1 episode` updates never leave stale form defaults (fixing the previous `entry.updated_at` key that was omitted from the `watchlists` query).

Added `src/test/discussion.test.ts` (PGlite 1,000-comment pagination across all 993 roots with zero duplicates or skips, depth 1–8 windowing and `deeper` flags, depth-9 rejection, deleted parent preserving visible children, shadowbanned and spoiler comment redaction, vote uniqueness/check constraints, `wilson_lower`, episode-thread uniqueness, and private watchlist isolation) and `e2e/discussion.spec.ts` (real HTTP `404` checks, HTTP 429 `SearchBox` resilience, 4-level nested thread continuation and bogus `?branch=` recovery, mobile `390px` anime tag preview, two-account private watchlist isolation, episode-thread reuse, and `+1 episode` modal sync).

All 56 Vitest tests across 15 files, strict TypeScript, webpack build, bundle budget (`145,204` bytes gzip estimate), and 7 targeted Chrome E2E journeys (`controls`, `discovery`, `discussion`, `episodes`, `trust`) passed locally. Hosted PostgreSQL concurrency (`scripts/postgres-smoke.mjs`) and `k6` load testing remain release gates.

### M4.7 media upload audit and unit tests

Read `process.env` dynamically via `config()` and `isEnabled()` in `src/modules/media.ts` (and `isEnabled()` in `src/app/[[...path]]/page.tsx`) instead of capturing R2 variables at module import time. Added `isUuid()` and `typeof entry === "string"` validation, early disabled/empty checks, explicit missing-ownership (`!row`) rejection, `Body` and actual `bytes.byteLength` cap guards, `format` presence verification, rollback of staged `uploads` rows when `getSignedUrl()` fails, and strict single-segment `staging/`/`posts/` key validation (blocking path traversal and nested keys) in `cleanup()`.

Moved `op === "post"` title/body length validation before `prepare(uid, f)` in `src/modules/actions.ts` to prevent wasted Sharp processing and orphan R2 uploads on invalid posts. Hardened `src/components/Upload.tsx` to check MIME type, `1–5 MB` bounds, `res.ok`, and `{ id, url }` presence with a functional state updater, and trimmed trailing slashes on `R2_PUBLIC_URL` when rendering post media in `src/app/[[...path]]/page.tsx`.

Added `src/test/media.test.ts` (7 mocked unit tests covering dynamic config, MIME/size/rate-limit rejection, signing rollback, empty/disabled forms, count/UUID/duplicate/alt validation, missing ownership, spoofed SVG/oversized body rejection, real `sharp` WebP transcoding and atomic claim cleanup jobs, cleanup failure backoff and invalid-key skipping, and `POST /api/upload/sign` auth/origin/status guards). Live R2 bucket upload, CORS, and lifecycle verification remain open until isolated Cloudflare R2 and Upstash Redis credentials are configured.

M4.1 used an empty dev-m4 database in a separate Neon development project. All three migrations, eight communities, eight owner rows and 30 tagged posts persisted after reconnecting. A read-only check after Google sign-in confirmed one active session, one Anime membership and a stored member count matching the two membership rows.

M4.2 keeps the real account age unchanged. Use disposable PGlite accounts for creation. The database regression covers a new account, the 72-hour boundary, duplicate slugs, owner assignment, the third creation attempt and the rolling seven-day cutoff. M4.3 covers membership idempotency and role permissions.

Strict TypeScript and all 39 Vitest tests passed. Both targeted Chrome journeys passed in the credential-free preview, including duplicate-slug correction with retained fields, posting, replies, tag preview and owner moderation.

M4.3 exercised `src/test/membershipCases.ts` with three synthetic users across two communities. The dev-m4 run used connection-local tables cloned from the development schema, restricted the search path to temporary tables and PostgreSQL system objects, and rolled back. A fresh read found no synthetic users and confirmed that the original Google session, Anime membership and both membership rows were intact. No schema migration was needed.

The same cases run in the disposable database test. Check repeated joins and leaves, denied self-promotion, cross-community permission denial, protected owner and moderator memberships, promotion and demotion, and audit rows. Run browser tests only in a credential-free preview. They create disposable accounts and communities.

M4.3 passed strict TypeScript, 39 Vitest tests and ten Chrome journeys with one worker and a four-minute per-test timeout. An additional Chrome run passed the expired-session join rollback check.

### M4.8 content controls verification

Extracted `canEditPost()` and `isUuid()` into `src/modules/controls.ts` and shared them across the `Edit` button visibility, `/c/[slug]/submit?edit=` page guard (returning HTTP 404 for malformed UUIDs, locked posts, non-published posts, expired 24-hour author windows, and unauthorized users), and the `op === "edit"` server action. Also required community membership alongside `canEditPost()` when showing the `Edit` link to ordinary authors.

Hardened `src/modules/actions.ts` to validate post title lengths (`3–300`) before database writes, guard missing moderation targets before checking `target.author_id`, and reject `lock` and `pin` actions targeted at `kind=comment`. Replaced `ilike '%...%'` on comment search with literal `strpos(lower(content), lower($1)) > 0` so `%` and `_` act as literal characters.

The full 18-journey Playwright run also caught two critical bugs, both fixed: (1) `/c/[slug]/submit` bypassed the outer `<Suspense>` skeleton so malformed, locked, expired and unauthorized `?edit=` URLs return a real HTTP 404 instead of HTTP 200; and (2) `Editor.tsx` now tags saved drafts with a server-derived `version` (latest post ID for new posts, `edited_at`/`created_at` for edits) so a published spoiler draft can never leak back into the next new post composer in the same community.

Added unit tests in `src/test/controls.test.ts` and a three-account Chrome journey in `e2e/controls.spec.ts` covering owner/author/outsider permissions, malformed edit UUID 404, locked reply/edit suppression while preserving owner edit access, literal `%` comment search, and spoiler isolation across feeds, search tabs and direct links.

### M4.6 composer verification

Hardened `src/modules/document.ts` with `.strict()` node and `attrs` schemas, restricted `marks` to text nodes, required `attrs.level` on headings only, and joined list items with newlines when flattening searchable text. Hardened `src/components/Editor.tsx` to read `@` mentions at the cursor position instead of document end, support `ArrowDown`, `ArrowUp`, `Enter` and `Escape` keyboard selection, handle non-200 `/api/search/anime` responses without crashing, guard `Preview` until Tiptap mounts, resolve `@[MAL_ID]` titles inside `Preview`, expose `role="textbox"`, `aria-multiline="true"`, `aria-label="Post body"`, and transaction-synced `aria-pressed` toolbar states, recover safely from corrupt `sessionStorage` drafts, restore edit drafts across reloads, and provide `"Discard draft"`.

Added strict validation unit tests in `src/test/document.test.ts` and Chrome journeys in `e2e/composer.spec.ts` covering toolbar states, preview resolution, multi-paragraph keyboard tagging with mocked HTTP 429 responses, `c/anime/submit` WCAG 2.2 AA axe checks, corrupt draft recovery, edit draft recovery/discard, and isolation across communities, edits and accounts.

### M4.5 feed verification

Extracted feed sort normalization, safe excerpt truncation and cursor pagination into `src/modules/feed.ts`. Unsupported `sort` values normalize to the saved preference or `Hot`, feed sort tabs expose `aria-current="page"`, pagination links retain the active `sort` alongside `after`, stale or out-of-scope cursors recover to page one with a status notice instead of an empty dead end, and excerpts avoid splitting `@[MAL_ID]` markers.

Community empty feeds show a dedicated `"Start the first discussion →"` link when joined without duplicating the sidebar `"Create post →"` link. Mobile `.tag img` thumbnails preserve their circular aspect ratio at 320px.

Verified in disposable PGlite (`src/test/feed.test.ts` and `src/test/database.test.ts`): pinned posts stay first across `Hot`, `New` and `Best`; 35 posts with identical `score`, `hot_rank`, `wilson_lower` and `created_at` paginate cleanly across the 30-post boundary (39 visible rows, zero duplicates or skips); `New` and `Best` select the expected winners; `filtered`, `removed`, shadowbanned, deleted-author and cross-community posts stay excluded; spoiler media stays `null`; and stale, filtered, removed and cross-community cursors recover to page one. Chrome tests in `e2e/feed.spec.ts` covered `/feed` and `/c/anime` sorting, `320`–`1440px` overflow checks, `390px` axe WCAG 2.2 AA, stale cursor recovery, empty community feed, pinned ordering and spoiler-safe excerpts.

### M4.4 directory verification

Read-only dev-m4 queries returned eight communities, one joined and seven discoverable for the test user. The two scopes were disjoint and signed-out rows contained no roles. A case-insensitive slug search returned one result and wildcard characters were treated literally. Signed-out Chrome checked the directory, unified search, a guest membership filter and an empty query result at 320, 390, 640, 768, 1024 and 1440px. The two populated views passed the selected mobile axe checks.

Strict TypeScript and 41 Vitest tests passed. PGlite covered 27 communities with tied names, member counts and creation times. Forward and backward navigation returned matching pages in all three sort orders. The initial Chrome run missed a leave action after switching scopes. Membership controls now wait for hydration before enabling clicks. The browser regression also reloads the empty Joined view after leaving.

All 13 Chrome journeys passed on the final credential-free preview run with one worker and a four-minute per-test timeout. The development health check recovered after a transient Redis failure and a local DNS resolution failure. The local server used the existing process-only Neon DNS fallback for the final signed-out checks.

### M4.5 discussion feeds

The endpoint identity check passed on dev-m4 using the process-only DNS fallback after local DNS failed. Read-only queries returned 30 global posts and five Anime posts for each of Hot, New and Best. No migration or reseed was needed.

Run `src/test/feedCases.ts` through the Vitest database suite. The same cases passed on dev-m4 using connection-local temporary tables and a temporary visibility view in a rolled-back transaction. They cover an empty feed, 65 visible posts over three pages, ties, pins, reverse navigation, malformed and out-of-scope cursors, filtered and removed posts, shadow bans and protected media, tags and bodies.

Strict TypeScript, 41 Vitest tests and 15 Chrome journeys passed. The isolated optimized build passed with an estimated 145,766 gzip bytes for the shared app route. Run `e2e/feed.spec.ts` only on a disposable PGlite preview. It checks mobile sort selection after reload, pinned order, locking, raw response and DOM protection across both feeds and a thread, plus explicit reveal and hide.

### M4.6 post composer

Run `src/test/composerCases.ts` through the database suite. On dev-m4, verify the endpoint and seed first. Use connection-local temporary copies of users, communities, community_members, posts, post_tags and provider_snapshots, check each resolves to the temporary schema and roll back the transaction. This run verified nonmember denial, stale-account rejection, author isolation, locked posts, canonical labels, repeated tags, unknown IDs and tag removal on edit. No persistent rows or schema changes were needed.

Neon exposed a JSON binding issue that PGlite did not reproduce. The driver encoded an already serialized snapshot as a string. Binding as text before casting to JSONB restored the object shape. The repeat check found the expected catalogue match and passed all publication assertions.

Strict TypeScript and all 43 Vitest tests passed. The isolated optimized build and shared route budget check passed at an estimated 145,288 gzip bytes. The isolated Chrome suite passed 15 non-composer journeys. Two new error assertions matched both the form and Next.js route announcer. Scoping them to main content fixed the tests and both composer journeys passed on rerun. They exercise two accounts in one tab, two communities, edit isolation, discard, failed submissions, keyboard tagging, reload, preview and successful publication. The browser suite uses disposable PGlite accounts. Real OAuth and R2 are outside these checks.

### M4.7 media verification in progress

TypeScript and all 46 Vitest cases passed. The two composer and two feed Chrome regressions passed. The isolated optimized build passed at 145,304 estimated gzip bytes for the shared route. An additional disposable preview enabled the image picker and simulated signing and PUT responses. Chrome verified failure recovery, blocked publication during transfer, alt text validity, spoiler handling and removal. The offline suite signs requests with synthetic credentials, simulates object reads and writes, checks the signed headers and rejects invalid types, corrupt bytes, missing descriptions, duplicates, spoilers and oversized batches. Sharp converted a 2400 × 1200 PNG to a 1920 × 960 WebP. Private preview tests cover missing media, staging keys and production denial.

The dev-m4 endpoint matched the configured ID. Run `src/test/attachmentCases.ts` only on disposable tables. Temporary copies of users, communities, posts, uploads, jobs and post_media verified cross-account rejection, spoiler rejection, a single successful claim, expiry, abandoned derivatives, referenced-image protection, retry scheduling and stale lock recovery. The deletion callback only recorded keys in memory. The transaction rolled back. No migration was required.

Live R2 testing remains open. Verify a real signed PUT from the allowed browser origin, converted image delivery, denied access to originals and cleanup of abandoned test objects. See [private development bucket](OPERATIONS.md#m47-private-development-bucket).

## M2 verification and regression checks

Google and Discord sign-in, onboarding and watchlist persistence were verified locally on an isolated Neon branch. Each provider had a different owner, one active session and one saved title. Earlier tests covered logout, expiry, cleanup and account anonymization before that branch was recreated. Hosted OAuth callbacks and external provider revocation still need verification.

The credential-free regression run passed strict TypeScript, 12 Vitest tests and 6 Chrome tests, including axe checks. Two tabs submitted the same reply and one survived reload. Identical text under a different parent was accepted. A live profile returned 200. Unauthorized watchlists, deleted profiles and deleted watchlists returned 404. The production-mode build passed and the shared JavaScript estimate was 143,846 bytes gzip. Browser tests used PGlite. Repeat concurrent submissions on disposable PostgreSQL before release.

## M3.8 performance, accessibility and layout

Chrome used a signed-out dev-m3 session. Discover, Season, Top, Cowboy Bebop, One Piece episode 101, anime search and Feed returned 200. Automated axe checks at 390px reported zero violations under the selected WCAG tags. No horizontal overflow was detected at 320, 390, 640, 768, 1024, 1280 and 1440px. Discover showed 2, 2, 3, 4, 5, 6 and 6 columns respectively. The six expanded mobile menu links measured 44px tall. At 320px, skip navigation, keyboard selection and Escape worked with mocked suggestions.

Discover requested eager loading for two images, down from 29. Season and Top each dropped from 25 to two. Top decoded HTML fell from 80,304 to 62,405 bytes in these samples. Poster and watchlist controls receive smaller props, account reads run concurrently, and trending and related discussions stream separately. Offscreen or hidden Ice backgrounds stop drawing.

The first post-change 390px development sample had CLS below 0.001 throughout. LCP was 5.68s on Discover and 4.53s on Feed. The other five samples ranged from 0.85s to 1.88s. Repeats on Discover and Feed also exceeded 2.5s. These short local samples include development overhead and variable service latency. Profile both routes on staging with mobile 4G throttling and check 200% zoom, real touch devices and a screen reader before release.

Strict TypeScript, 38 Vitest tests and the isolated webpack build passed. Shared JavaScript was estimated at 144,468 bytes gzip, below the 180 KiB script limit.

All three signed-out dev-m3 Playwright checks passed. The disposable PGlite suite passed eight of nine tests on the first run. The moderation journey hit its 120-second timeout opening sign-in for a reporter. It passed alone with the original timeout and assertions. Watch for recurrence in CI.

## M3.7 outage and recovery verification

An isolated Chrome preview used read-only development queries, simulated snapshot ages and missing keys, scoped Redis probes and a loopback Tenrai proxy. Shared services stayed up. The proxy returned HTTP 503 before switching to public provider reads. The preview suppressed snapshot and episode writes.

Verified three attempts on a failed season request, dated catalogue and episode pages, fresh second-page navigation without an outbound page-two request, unavailable screens, preserved filters on retry, and recovery on the next render. During simulated Redis failure the health endpoint returned 503 and no new metadata requests reached the provider. Older episode rows remained readable, while an unsaved episode showed the retry screen. Health, episode and show requests recovered without restarting the preview.

Strict TypeScript and 38 Vitest tests passed. All eight standard Chrome tests passed in a separate credential-free PGlite preview. The development Redis probe key count returned to zero.

## M3.6 show and episode verification

Strict TypeScript, 33 Vitest tests and all eight isolated Chrome tests passed. A separate signed-out development catalogue test confirmed filter submission after hydration.

Anonymous Chrome checks on the isolated development branch covered Cowboy Bebop (26 episodes), a failed poster request, invalid URLs and One Piece (unknown final total, 1,180 records at verification). Check the 100/101 boundary, the return link to page two, the final listed episode and the first unavailable number. Ongoing series can grow.

The watchlist action ran against a temporary Neon table with two synthetic owners and actual development show snapshots. The signed-in browser test in `e2e/episodes.spec.ts` uses a disposable PGlite account. It covers known and unknown totals, rating and progress persistence, episode return navigation, increment and removal. Keep the full browser suite off shared databases.

## M3.5 catalogue verification

Signed-out Chrome checks against the isolated development branch compared rendered titles and global rank labels to stored provider snapshots. They covered filtered Top pages, Spring 2024 archive score order, search, forward and backward navigation, filter resets, page 1001 and the then-final page 1124. A stale page number redirected to the last filtered page. Legacy count parameters no longer hide titles. Screen widths of 320 and 390 pixels showed no horizontal overflow on the sampled pages.

Run `pnpm exec playwright test e2e/catalogue.spec.ts` alone for signed-out catalogue navigation on an already verified local development server. Use a disposable environment for the complete browser suite because other tests create and delete data.

## M3.4 verification

The isolated development run used a temporary copy of the current season snapshot and temporary Upstash keys. Two independent catalogue instances issued 12 concurrent reads and made one simulated provider request. Warm reads skipped SQL and the provider. Snapshot refill preserved remaining lifetime. Lock release, token capacity, 404 caching, overlapping cooldowns and dated fallback during simulated 429 and Redis failures passed. No probe keys remained. Two local season requests returned HTTP 200 with 18 cards each and left the snapshot timestamp unchanged.

## Release checkpoints

The roadmap below tracks release gates, not completed milestones. Allow 22–26 calendar weeks at the documented capacity. Re-estimate after provider and integration validation.

| Stage | Implemented locally | Outstanding release checks |
|---|---|---|
| M0 | Tenrai sample, ID matching and outage tests | Live quota and artwork review |
| M1 | Next.js, Ice UI, CI definition and migrations | Preview deployment |
| M2 | Google and Discord with separate local users, private lists, session cleanup and deletion | Hosted callbacks and external provider revocation |
| M3 | Discovery, search, snapshots, global ranks, filters, deep pagination, episode tracking, outage recovery and local layout audit merged through PR #4 | Staging performance and manual accessibility remain release gates. |
| M4 | Communities, validated Tiptap documents, session drafts and R2 handlers | Live R2 validation and cleanup verification |
| M5 | Comment tree, votes and ranking | Load and conversation order tests on hosted PostgreSQL |
| M6 | Tracking, desktop previews and episode discussions | Remote tag and progress edge cases |
| M7 | Reporting, filtering and moderator actions | Authorization and abuse tests |
| M8 | Search, reply and mention inbox, cron, Sentry hook, axe and health checks | Verify hosted scheduling and staging telemetry, manual accessibility and failure recovery |
| M9 | Seed script for eight communities and thirty prompts | Infrastructure, recovery, beta and launch |

This document is the operational guide for executing development on the Anivio Anime Community Platform. It defines the 10 sequential implementation milestones, the engineering handbook, naming standards, and the release changelog.

---

### Local verification on 16 December 2026

Nine Vitest tests passed, including provider failure injection and a 1,000-row thread read in PGlite. Six Playwright tests passed, including an axe scan of five pages, local account deletion and private list access, authoring, episode reuse, moderation and spoiler visibility. Browser coverage uses development fixtures. The large-thread test verifies row count, not a hosted latency percentile.

### Release decision

Do not mark M9 complete until staging OAuth, signed uploads, read-only connectivity checks, forced outages, the 200-reader load test, manual accessibility review and a backup restore are recorded. A successful build alone does not verify hosted services. A domain, deployment target and approved beta invite list are still required. No invitations have been sent.

## 1. Development Roadmap & Milestone Task Board

- **Developer Capacity**: Solo developer, ~18 focused working hours per week.
- **Total Estimated Effort**: ~310 hours across 17 focused weeks.
- **Execution Rhythm**: Two 6-hour build sessions + one 6-hour review/testing session per week. Every 4th week is reserved for hardening and debt payoff.

```mermaid
flowchart TD
    M0["M0: Provider Spike\n(1 wk / 14 hrs)"] --> M1["M1: Foundation\n(1.5 wks / 22 hrs)"]
    M1 --> M2["M2: Identity\n(1.5 wks / 22 hrs)"]
    M2 --> M3["M3: Data Layer\n(2.5 wks / 45 hrs)"]
    M3 --> M4["M4: Social Core\n(2.5 wks / 45 hrs)"]
    M4 --> M5["M5: Discussion Engine\n(2.5 wks / 45 hrs)"]
    M5 --> M6["M6: Tracking & Tagging\n(2 wks / 36 hrs)"]
    M6 --> M7["M7: Trust & Safety\n(1.5 wks / 27 hrs)"]
    M7 --> M8["M8: Search & Hardening\n(2 wks / 36 hrs)"]
    M8 --> M9["M9: Launch & Community\n(1 wk / 18 hrs)"]
```

### Milestone Task Matrix

| Milestone | Target Scope & Tasks | Est. Hours | Definition of Done |
|---|---|---|---|
| **M0: Provider Spike** | `TASK-001`–`TASK-006`: Probe Tenrai API v1 and snapshot recovery; record field nullability; save raw fixtures; author normalized `AnimeSummary` contract. | ~14 hrs | Committed note + fixtures allowing subsequent milestones to build offline without live network calls. |
| **M1: Foundation** | `TASK-007`–`TASK-015`: Init Next.js 16 with Cache Components; wire `tokens.css`; add shadcn primitives; run Neon migration `0001_extensions.sql` (`ltree`, `pg_trgm`, `citext`); set up CI pipeline and deploy to Vercel. | ~22 hrs | Deployed placeholder web app with green CI pipeline, successful migration execution, and fully wired design tokens. |
| **M2: Identity** | `TASK-016`–`TASK-022`: Configure Google/Discord OAuth; Auth.js Drizzle adapter; migration `0002_identity.sql`; session guards; onboarding username picker; public profile at `/u/[username]`; `/me/settings` self-deletion transaction. | ~22 hrs | Two real users can sign in with different providers, view isolated settings, and delete accounts cleanly. |
| **M3: Data Layer** | `TASK-023`–`TASK-030`: Migration for `provider_snapshots` & `episodes`; Tenrai adapter with 6 wrapping rules; Upstash token bucket; `/season`, `/top`, and `/search` views; `/anime/[malId]` show detail with MAL attribution; verify snapshot fallback. | ~45 hrs | With outbound network intentionally blocked, season and show pages render cleanly from local snapshots. |
| **M4: Social Core** | `TASK-031`–`TASK-039`: Migrations `0003` & `0004` (`communities`, `posts`); community creation with 3-day account rule; idempotent join/leave; Tiptap editor with draft restore; Cloudflare R2 upload signing; idempotent seed scripts. | ~45 hrs | Users can create a community, author rich-text posts with media, and view paginated feeds. |
| **M5: Discussion Engine** | `TASK-040`–`TASK-046`: Migrations `0005` & `0006` (`ltree`, `add_comment()`, votes); semantic `CommentTree`; `CommentComposer` with depth cap (max 8); `/api/comments` branch load; asynchronous Wilson Score & Hot Rank jobs; load test. | ~45 hrs | 1,000-comment thread renders in conversation order within budget (<400ms p95), 9th level is blocked, and Best sort functions accurately. |
| **M6: Tracking & Tagging** | `TASK-047`–`TASK-053`: Migration `0007` (`watchlists`, `episodes`); `upsertWatchlistEntry` action; `/u/[username]/watchlist` view; custom Tiptap `@` tag extension; `AnimeTagPill` and `AnimeHoverCard` with one-tap watchlist actions. | ~36 hrs | Author can tag anime in post body; readers can hover and add show to watchlist without leaving the feed. |
| **M7: Trust & Safety** | `TASK-054`–`TASK-060`: Migration `0008` (`reports`, `audit_log`); `reportTarget` action; 3-report auto-filter trigger; `/mod` queue dashboard; community moderator RBAC; admin shadowbanning (`is_shadowbanned`). | ~27 hrs | Flagged content automatically hides upon reaching 3 reports, and community moderators can action content in their assigned spaces. |
| **M8: Search & Hardening**| `TASK-061`–`TASK-067`: Migration `0009` (`posts.search` tsvector GIN/trigram); global search view; in-app notifications; `/api/cron/daily` endpoint; WCAG 2.1 AA a11y audit; performance budget audit; static policy pages. | ~36 hrs | All 4 Playwright E2E journeys pass, accessibility audit is clean on core pages, and full-text search handles typos. |
| **M9: Production Launch** | `TASK-068`–`TASK-073`: Provision production Neon DB; configure custom domain `anivio.app` and SSL; seed 8–10 official communities and 30 discussion threads; onboard initial 50 beta testers; launch week monitoring. | ~18 hrs | A stranger on a mobile phone can sign up, find an anime, join a community, and participate in a discussion without developer help. |

### Alternative 6-Week Scoped Contingency Plan
If academic or external time constraints compress available capacity:
- **Week 1–2**: M0 + M1 + M2 (Foundation & Identity).
- **Week 3–4**: Scaled M3 + M4 (Season page, show detail, 1 seeded community, plain-text posts).
- **Week 5**: Simplified M5 (Comments capped at 2 levels, raw score sorting).
- **Week 6**: Simplified M6 (Basic watchlist CRUD, manual testing, production deploy).
- *Excluded in 6-Week Plan*: Inline entity tagging, Wilson Score maths, moderation queues, full-text search, in-app notifications.

---

## 2. Engineering Standards & Git Workflow

### 2.1 Git Flow & Branch Naming
- `main` is protected permanently. Direct pushes are disabled.
- Branch prefixes:
  - `feat/feature-name` (e.g. `feat/tiptap-tag-node`)
  - `fix/bug-description` (e.g. `fix/comment-depth-cap`)
  - `chore/task-name` (e.g. `chore/upgrade-drizzle`)
  - `docs/doc-update` (e.g. `docs/api-contracts`)
  - `perf/optimization` (e.g. `perf/gist-index-tuning`)
- Commits use Conventional Commits: `<type>(<scope>): <concise description>`

### 2.2 Naming Conventions Reference Table

| Category | Convention | Pattern / Rule | Example |
|---|---|---|---|
| **Files & Folders** | `kebab-case` | Grouped by domain, not file type | `src/modules/discussions/create-post.ts` |
| **React Components** | `PascalCase` | One component per file, matches filename | `CommentNode.tsx`, `AnimeCard.tsx` |
| **React Hooks** | `camelCase` | Prefixed with `use` | `useOptimisticVote.ts` |
| **Server Actions** | `camelCase` | Verb-first action name | `createComment`, `upsertWatchlistEntry` |
| **Database Tables** | `snake_case` | Plural nouns; join tables alphabetical | `posts`, `post_votes`, `community_members` |
| **Database Columns** | `snake_case` | Explicit descriptors, no abbreviations | `is_shadowbanned`, `wilson_lower` |
| **Environment Vars** | `SCREAMING_SNAKE`| Prefixed with service domain | `AUTH_GOOGLE_ID`, `R2_BUCKET` |
| **SQL Migrations** | `number_name.sql` | 4-digit sequential prefix, forward-only | `0005_comments.sql` |
| **Error Codes** | `PascalCase` | Discriminated string literals, stable | `DepthExceeded`, `SlugTaken` |

### 2.3 Pre-Merge PR Checklist
Before merging any pull request:
- [ ] Adheres to domain folder boundaries in [`docs/ARCHITECTURE.md`](ARCHITECTURE.md).
- [ ] Database operations are non-destructive and backward-compatible per [`docs/OPERATIONS.md`](OPERATIONS.md).
- [ ] Inputs are validated via shared Zod schemas per [`docs/PRODUCT_SPEC.md`](PRODUCT_SPEC.md).
- [ ] Touch targets are >= 44x44px and focus rings are visible per [`docs/DESIGN.md`](DESIGN.md).
- [ ] Client bundle budget (< 180 KB) is maintained per [`docs/OPERATIONS.md`](OPERATIONS.md).
- [ ] Corresponding documentation files in `docs/` have been updated in the same PR.

---

## 3. Project Changelog

All notable changes to the Anivio project are documented here based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/) and [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

### [1.0.0-docs] - 2026-11-12

#### Added
- Established the consolidated Single Source of Truth (SSOT) documentation suite:
  - `README.md` & `docs/README.md`: Project charter and documentation navigation index.
  - `docs/PRODUCT_SPEC.md`: Strategic vision, target personas, full functional specs (`FR-001`–`FR-041`), non-functional constraints, and interaction workflows (`WF-001`–`WF-018`).
  - `docs/ARCHITECTURE.md`: Next.js 16 App Router blueprint, pinned tech stack, component boundary matrix, conflict resolutions, and formal ADRs (`ADR-001`–`ADR-012`).
  - `docs/BACKEND.md`: PostgreSQL 16+ DDL schemas, `ltree` comment hierarchy function, Wilson Score SQL, Server Actions, Route Handlers, and Metadata Adapter contracts.
  - `docs/DESIGN.md`: UI/UX design tokens, typography, 32 component specifications, 10 page layouts, and 5 state patterns.
  - `docs/OPERATIONS.md`: Security controls, RBAC permission matrix, layered QA plan, Vercel/Neon/Upstash/R2 topology, environment variables, and CI/CD pipeline.
  - `docs/DEVELOPMENT.md`: Milestones M0–M9 task board, engineering standards, and changelog.

#### Changed
- Consolidated fragmented 16-document architecture into 6 cohesive, domain-focused core documents.
- Formally locked Tenrai API v1 + AniList fallback + local snapshots as metadata engine.
- Formally locked comment nesting depth at 8 levels via PostgreSQL check constraint.
- Formally locked three-tier caching model (`'use cache'`, Redis token bucket, PostgreSQL snapshots).


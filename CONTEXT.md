# Anivio | Team handover and implementation context

**M4 integration handover · Three-person project**

Start with [Rohit’s short handover](ROHIT_CONTEXT.md) for the branch status, commit map, latest results and next tasks. This longer guide covers setup, architecture and release checks.

Anivio helps people discover seasonal anime, track what they watch and find recommendations inside conversations. A reader can open a show mentioned in a post, save it without leaving the discussion, then join a thread for an episode. This is the main flow to demonstrate and protect when changing the app.

**Current state** — Local Google and Discord authentication passed with separate accounts on the recreated development database. The [M2 test record](docs/DEVELOPMENT.md#m2-verification-and-regression-checks) covers the reply and 404 fixes. Hosted staging, recovery and launch remain open.

## Project progress at a glance

PR #5 merged at `e5479e0` and combines Dhruv’s main at `4943a9e` with Rohit’s nine commits ending at `a6a9864`. The merge includes the later discussion, moderation and launch changes already on main. M4 uses a separate development project. The [M4 verification record](docs/DEVELOPMENT.md#m4-community-verification) covers database setup, community roles, membership isolation, directory browsing, ranked discussion feeds and composer isolation. M4.7 passed isolated database and local media checks. Live Cloudflare uploads are pending.

The [M3.7 verification record](docs/DEVELOPMENT.md#m37-outage-and-recovery-verification) covers simulated Tenrai and Redis failures. The [M3.8 audit](docs/DEVELOPMENT.md#m38-performance-accessibility-and-layout) covers poster loading, keyboard navigation, responsive layouts and remaining release checks.

**Ready for a local group demo.** All three teammates can run the preview independently. Google sign-in also worked with Neon on one development machine. The team has not yet verified the full journey on a deployed site.

### What we have implemented

Checked items describe code in the repository. See [verification evidence](#evidence-available-today) for the checks that passed.

- [x] **Foundation and Ice theme** — Next.js and TypeScript app, responsive poster grid, navigation, search, custom wordmark, loading and error screens, and a local preview with sample anime.
- [x] **Database and accounts** — Three SQL migrations, eight starter communities, 30 discussion starters, Google and Discord provider code, database sessions, username onboarding, profiles, sign-out and account deletion.
- [x] **Anime discovery** — Seasonal home and archive, rankings, filters, search, show details, episode listings, Tenrai integration and dated PostgreSQL snapshots for outages.
- [x] **Communities and publishing** — Community creation and membership, rich-text composer, drafts, preview, post editing, anime tags and image upload handlers.
- [x] **Discussions and tracking** — Hot, New and Best feeds, nested replies, voting, karma, spoiler reveal, episode threads, anime previews, private watchlists, progress and personal ratings.
- [x] **Moderation and notifications** — Reporting, automatic filtering, moderator review, locking, pinning, shadowbans, audit history and a reply and mention inbox.
- [x] **Testing and operations** — Unit and browser tests, CI configuration, health endpoint, daily maintenance handler, monitoring hook, backup workflow and load-test script.

### What we still need to build or change

| Area | Current limitation | Next change or decision |
|---|---|---|
| Provider fallback | Tenrai and stored snapshots are available. AniList is absent. | Confirm whether the second provider remains in scope. If retained, validate usage terms and exact MAL ID matching before integration. |
| Discovery layout | The trending section uses grid row three and season options are dynamic. | Recheck short, filtered grids and narrow screens. |
| Catalogue results | Tenrai supplies global ranks and filters before pagination. Episode lists load a single numbered page on demand. | Repeat the local outage and recovery checks on staging. |
| Account settings | Private account details, default feed sort and watchlist layout are available. | Check preferences on shared devices after switching accounts. |
| Product measurement | The app has error monitoring code. The discussion-to-save conversion is unmeasured. | Define privacy-conscious aggregate counts for preview opens and saves originating from previews. |

### What we still need to configure and verify

Work through these checks in milestone order. Record the date, environment and result when closing each item. The [milestone table](#11-milestone-status-and-open-work) has the detailed acceptance work.

- [ ] **M0–M1** — Confirm provider permissions and quotas, reproduce a clean build, check the Ice layout at all five target widths and deploy an isolated preview.
- [x] **M2 local** — Both providers, onboarding, isolation, session revocation, expiry and deletion tested.
- [ ] **M2 hosted** — Verify callbacks and provider revocation on isolated staging.
- [x] **M3 local** — Tested cached and unavailable pages and recovery during simulated Tenrai and Redis outages.
- [x] **M4.1–4.4 local** — Verified database setup, creation limits, roles, privacy, directory filtering and pagination.
- [x] **M4.5 local** — Verified Hot, New and Best, bidirectional pagination, pinned posts and spoiler controls.
- [x] **M4.6 local** — Tested preview, keyboard anime tagging, transactional publishing and draft recovery across two accounts.
- [x] **M4.7 offline** — Tested signing, WebP conversion, ownership, expiry, retry and cleanup with simulated storage.
- [x] **M4.8 local** — Retained shared edit permissions, HTTP 404 handling, lock and pin controls and spoiler protections.
- [x] **M4.9** — PR #5 merged after CI passed, including PostgreSQL concurrency.
- [ ] **M5–M6** — Validate the [reader improvements](docs/DEVELOPMENT.md#m8-reader-hardening) on the intended hosting path and verify concurrent votes and episode creation. Test saving a tagged anime on mobile and tracking a show with an unknown episode count.
- [ ] **M7–M8** — Verify moderator boundaries, new-account limits, Redis failure behavior, notifications, hosted scheduling and staging Sentry delivery. Complete accessibility, performance and policy reviews.
- [ ] **M9** — Verify deployment rollback and restore an encrypted backup into an isolated database. Confirm the production domain, review starter content and complete the planned 50-person beta before wider release.

**Next team session** — Have one teammate run the [demo](#3-five-minute-team-demo) from a clean checkout, another check provider coverage and permissions, and the third reproduce the build and responsive layout checks. Record results here and use the [team workstreams](#12-working-as-a-team-of-three) to assign follow-up fixes.

## 1. Start here

| What you need | Where to go |
|---|---|
| Run the app without credentials | [Local preview](#2-run-the-project) |
| Prepare a group demo | [Walkthrough](#3-five-minute-team-demo) |
| Find a screen or understand a feature | [Routes](#4-screen-and-route-map) and [feature behavior](#5-how-the-features-work) |
| Trace a bug or edit code | [Architecture](#6-code-map-and-request-flow) and [database](#7-database-and-starter-data) |
| Configure a separate environment | [Configuration](#8-configuration-and-external-services) |
| Check changes or troubleshoot | [Testing](#9-verification-and-release-checks) and [troubleshooting](#10-troubleshooting) |
| Divide work between three people | [Milestones](#11-milestone-status-and-open-work) and [team workflow](#12-working-as-a-team-of-three) |

### Evidence available today

| Check | Result and limits |
|---|---|
| Local app connected to Neon | Verified from one development machine. Three migrations recorded and 30 visible posts returned. |
| Google OAuth | The initial token exchange failed with `invalid_client`. After replacing the secret and restarting, Google returned to Anivio's username onboarding screen. A read-only Neon check changed from no linked Google account or active session to a linked account with an unexpired session. |
| Onboarding and persistence | Google and Discord had distinct users with one active session and one saved show each. The earlier disposable account was anonymized, including its post and seven comments. |
| TypeScript and Vitest | Strict type checking and all 68 tests passed on the integration branch. |
| Browser tests | All 23 Chrome journeys passed on isolated PGlite. Coverage includes two-account drafts, keyboard tagging, scoped pagination, access controls, spoilers and automated accessibility checks. |
| Production | Hosted OAuth, uploads, telemetry, rate limiting, recovery and release checks remain open. |

## 2. Run the project

### Local preview

Use this for coursework, UI development and the first demo. Each teammate can run an independent copy without a cloud account.

1. Clone the shared repository and open the directory containing `package.json`. Use Node.js 22 and pnpm 12. CI pins pnpm 12.16.1. Use the committed lockfile because multiple dependencies specify `latest`.
2. Start with a clean checkout without `.env.local` or an inherited `DATABASE_URL`. Keep any existing private configuration in its original checkout.
3. Run these commands in the project root.

```sh
node --version
pnpm --version
pnpm install --frozen-lockfile
pnpm dev
```

4. Open [Anivio locally](http://localhost:3000). Choose **Sign in → Try a local account**. Pick a username if prompted.
5. Open [Communities](http://localhost:3000/communities) and [Feed](http://localhost:3000/feed). Starter discussions should be visible. Stop the server with Ctrl+C when finished.

Without a database URL, development starts an in-memory PostgreSQL-compatible database using PGlite. It applies the SQL files and creates starter data on first use. **Restarting the process discards local preview changes.** The catalogue uses a Fall 2026 sample. Poster artwork still needs network access. This mode cannot prove a real OAuth callback or R2 upload works.

### Persistent development with Google

Use a separate authorized development database or isolated Neon branch. The owner’s private environment file is not distributed with this guide.

1. In a separate checkout, create an ignored `.env.local` at the root. Use [.env.example](.env.example) as a list of names. Leave unused integrations unset. Confirm `git check-ignore .env.local` returns the filename.
2. Set `DATABASE_URL` for the intended development database, a private `AUTH_SECRET`, `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET`. Set `NEXT_PUBLIC_SITE_URL` to `http://localhost:3000` for this local setup. Keep the cron credential separate.
3. For a Google web client, register the origin `http://localhost:3000` and exact redirect `http://localhost:3000/api/auth/callback/google`. If using `127.0.0.1`, register that origin and matching callback separately. Use one hostname throughout a session. Check test-user access if Google restricts the app.
4. On a new development database run `pnpm seed` once. This writes schema and starter data. Coordinate before running it against any shared instance. The previously verified Neon database already has the three migrations.
5. Run `pnpm dev`. Restart after changing credentials. Check [health](http://localhost:3000/api/health), sign in with Google, complete username selection and open your watchlist. Save a show and reload to check persistence.

Keep costs at zero by using the local preview for routine work. Check current service quotas before provisioning or load testing. No teammate needs to activate a trial or paid plan to run the preview.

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

Use disposable preview data for deletion and moderation demonstrations. Fresh accounts are subject to age-based restrictions. The automated trust test prepares eligible reporters.

## 4. Screen and route map

| Route | Current purpose |
|---|---|
| `/` | Ice wordmark, search, seasonal poster grid, filters and two trending discussions inserted after the initial poster group. |
| `/season` | Seasonal catalogue without the home discussion insert. The selector generates season options dynamically. |
| `/top` | Score-sorted rows with poster, rank and watchlist control. |
| `/search` | Anime, Posts, Communities and Comments tabs. Try `/search?q=anime&tab=Posts`. |
| `/anime/[malId]` | Show details, provider attribution, tracking, episodes and related posts. |
| `/anime/[malId]/episodes/[n]` | Episode discussion, created on demand through a signed-in action. |
| `/feed` | Global Hot, New or Best feed. The homepage is Discover. |
| `/communities`, `/c/create`, `/c/[slug]` | Search or sort the directory, filter by Joined or Discover, create communities and open community feeds. |
| `/c/[slug]/submit`, `/c/[slug]/p/[postId]` | Composer and discussion detail with replies and contextual actions. |
| `/auth/signin`, `/auth/onboarding` | Provider selection, local preview login, username selection and return destination. |
| `/u/[username]` | Public identity and visible authored posts and comments. |
| `/watchlist`, `/u/[username]/watchlist` | Personal shortcut and owner-only list or grid with status and title filters. |
| `/me/settings`, `/notifications` | Account details, preferences, sign out, deletion, in-app replies and mentions with read state. |
| `/mod`, `/mod/log` | Scoped report review and administrator audit history. |
| `/about`, `/guidelines`, `/privacy`, `/terms` | Informational pages. Final policy review is outstanding. |
| `/problem`, `/sitemap.xml` | Failure feedback and dynamic public route listing. |

## 5. How the features work

### Ice design and discovery

The selected Ice theme uses midnight surfaces, pale ice-blue actions, a pixel wordmark and a shader sky. The adapted visuals are credited in [THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES). Edit tokens in [style.css](src/app/style.css). The layout loads self-hosted Space Grotesk, Inter and JetBrains Mono through Fontsource. The UI uses custom React components, Lucide icons, CSS and Tailwind utilities.

The poster grid uses 2 columns below 640 px, 3 from 640, 4 from 768, 5 from 1024 and 6 from 1280. Discussion layouts use a 680 px column and 300 px sidebar. The detail layout allows a 720 px reading column. Reduced-motion styles, keyboard focus, loading, error and missing-page states are present. Verify mobile and keyboard behavior after any layout change.

Tenrai applies genre, status and sort before pagination. The preview filters and sorts the sample collection before slicing pages. The grid places trending discussions on row three. A reply form disables submission while pending. Matching retries within 30 seconds under the same parent create one reply. Deleted profiles and inaccessible watchlists return HTTP 404.

### Identity, communities and writing

- Auth.js uses Google and Discord providers. With PostgreSQL, the Drizzle adapter persists users, provider accounts and sessions. The preview uses a separate local cookie and a session row. The viewer lookup excludes deleted users.
- Onboarding accepts 3–24 letters, digits, underscores or hyphens. The names `admin`, `mod` and `anivio` are reserved. The app carries a return destination through sign-in.
- Community creation establishes ownership. Owners can manage moderators by username in their own community. Members can join and leave. Author edits require current membership. Owners and moderators have community-scoped moderation privileges.
- The lazy-loaded Tiptap composer supports preview and same-tab recovery of title, body and spoiler state per account, community and edit target. Only matching server versions are restored. Save any needed text from older unversioned drafts before switching builds. Reattach images after reload. Drafts clear on confirmed publication or discard and do not sync across devices. Server validation restricts document structure and formatting. Supported content includes paragraphs, level 2–3 headings, lists, quotes, code blocks, bold, italic, strike and inline code.
- Selecting an anime suggestion inserts an inline `animeTag` node. Searchable text retains `@[MAL_ID]` markers. The server processes the document and stores anime associations in `post_tags`. Published references open a preview with tracking and show navigation. A plain `@username` is a separate notification mechanism, limited to five distinct names per scan.
- Spoiler bodies require an explicit reveal action. Search excludes marked spoiler posts and comments. Avoid exposing protected text in excerpts, attributes or metadata. Media attachments are rejected on spoiler posts.

### Conversations, safety and privacy

- Feed queries sort pins first, then Hot rank, creation time or Wilson lower bound for Best. Creation time and ID break ties. Feeds use scoped `before` and `after` cursors with 30 posts per page. Invalid anchors return the first page with a notice. Comment branches use a different approach with 50 roots per page and an offset.
- PostgreSQL `ltree` stores reply paths with a maximum depth of eight. Branch navigation limits the amount rendered. Hidden or removed replies can retain a placeholder to preserve the conversation.
- Votes support up, down and neutral. The write path updates vote totals, scores and author karma. Test repeated votes and reversals when modifying the ranking logic.
- Three eligible open reports can filter a target. The threshold query counts reporters whose accounts were more than 24 hours old at report time. Moderators and owners act within their communities. Administrators can shadowban. Actions include resolving reports, removal, pinning and locking.
- Visibility views exclude unpublished content and deleted or shadowbanned authors. Check feeds, search, profiles, notifications and direct links together whenever these rules change.
- Account deletion requires explicit typed confirmation. The transaction removes local provider links, sessions, memberships, watchlist entries and received notifications, queues media cleanup, clears identity fields and replaces authored content. External provider revocation needs separate verification.

### Tracking and episode threads

One click saves a new entry as `planned`. Existing entries support `watching`, `completed`, `dropped`, editing or removal. Personal scores are optional integers from 1 to 10. Progress must be a nonnegative integer and cannot exceed a known total. The server verifies the anime ID and uses the signed-in owner for writes. The provider score remains separate.

Episode creation takes a transaction-level advisory lock on show and episode, checks for an existing mapping, then creates a post in `c/episodes` only when needed. Preserve the seeded community and its owner. Test two simultaneous requests before changing this code.

## 6. Code map and request flow

Anivio is one Next.js 16 App Router application using React 19 and strict TypeScript. There is no separate backend server to start. Most pages share one dynamic catch-all Server Component. Search for the route's `section`, `key` and `sub` branches before creating a new route.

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
| `src/app/[[...path]]/page.tsx` | Route dispatch, metadata, navigation, server queries, page composition, feeds and thread rendering. Main shared editing hotspot. |
| [Layout](src/app/layout.tsx), [styles](src/app/style.css), [Sky](src/components/Sky.tsx), [Pixel](src/components/Pixel.tsx) | Fonts, tokens, breakpoints and the Ice identity. The loading skeleton lives in `src/components/Loading.tsx`. |
| [Interactive](src/components/Interactive.tsx) | Search suggestions, save dialog, spoiler reveal, anime previews, filters and posters. |
| [Directory](src/components/CommunityDirectory.tsx), [queries](src/modules/directory.ts), [membership](src/modules/membership.ts), [creation](src/modules/community.ts) | Community search, scope filters, cursor navigation, membership counts, role authorization and creation limits. |
| [Editor](src/components/Editor.tsx), [LazyEditor](src/components/LazyEditor.tsx), [Document](src/components/Document.tsx), [Upload](src/components/Upload.tsx) | Authoring, deferred editor loading, safe rendering and image selection. |
| [Auth](src/auth.ts), [database](src/lib/db.ts), [limits](src/lib/limits.ts) | Identity, database selection, parameterized SQL, transactions and Redis token buckets. Drizzle supplies the Auth.js adapter. Most product queries use SQL through `q` and `atomic`. |
| [Actions](src/modules/actions.ts) | `act` dispatches form operations, `save` handles private tracking and `reveal` retrieves protected content. Check authorization here even when a button is hidden. |
| [Post storage](src/modules/composer.ts), [document validation](src/modules/document.ts), [media](src/modules/media.ts) | Zod schema, text extraction, staged media, image processing and cleanup. |
| [Catalogue](src/modules/metadata/index.ts), [policy](src/modules/metadata/policy.ts), [sample](src/modules/metadata/sample.json) | Tenrai calls, normalization, rating filters, snapshots, episode caching and preview data. |
| [Instrumentation](src/instrumentation.ts), [sitemap](src/app/sitemap.ts), [Next config](next.config.mjs) | Hosted environment checks, sanitized server error reports, public URLs and framework settings. |
| [Scripts](scripts), [SQL](drizzle), [unit tests](src/test), [browser tests](e2e) | Database bootstrap, staging checks, load tests and regression suites. |

### HTTP endpoints

| Endpoint | Contract |
|---|---|
| `/api/auth/[...nextauth]` | Auth.js handlers for provider sign-in, callbacks, sessions and sign-out. |
| `GET /api/search/anime?q=...` | Trims the query to 80 characters, returns up to eight suggestions, returns an empty array for blank input and can return 429. |
| `POST /api/upload/sign` | Requires a same-origin request and onboarded viewer. Validates size and type before issuing a short-lived upload URL. |
| `GET /api/health` | Reads the visible posts view and checks Redis when configured. Can return 503. Metadata status reflects a pause flag, not a live provider probe. |
| `GET` or `POST /api/cron/daily` | Requires bearer authorization. Queues abandoned uploads after 24 hours, clears old audit IP hashes after 30 days, deletes expired sessions and old search snapshots, runs cleanup and requests the current catalogue. |

### Metadata behavior

MAL IDs identify shows across posts, watchlists and episodes. Collection keys include the query or season and page. A shared in-flight promise deduplicates concurrent requests. Next's `unstable_cache` revalidates after 300 seconds. On a miss the module checks Redis when available, then fresh PostgreSQL snapshots, then Tenrai. Search freshness is one hour and other catalogue entries use one day.

Requests use a five-second timeout and up to three attempts with backoff. HTTP 429 can pause requests through Redis. HTTP 404 can be cached for ten minutes. Safe-title checks require a positive ID, a title, an accepted rating and a matching requested ID for detail lookups. Successful results refresh snapshots. On failure the UI can show a dated older snapshot. Without one, persistent mode shows an unavailable notice. Only preview mode falls back to sample data. Episodes use their own table and can return previously stored rows.

**There is no active AniList adapter.** Earlier plans proposed one. Do not claim provider failover beyond the snapshot behavior above. Review provider terms, attribution, SFW coverage, archive pagination and episode completeness before release.

## 7. Database and starter data

[Seed script](scripts/seed.mjs) reads numbered SQL files in lexical order. For a remote database it takes a transaction advisory lock, creates the `migrations` ledger if needed, applies missing filenames and runs the seed statements. The local preview executes the same SQL in memory. Preserve applied migrations and add the next numbered file for changes.

| Migration | Contents |
|---|---|
| [0001_core.sql](drizzle/0001_core.sql) | Core schema, constraints and indexes. `ltree` supports reply paths, `pg_trgm` supports text matching and `citext` handles case-insensitive identifiers. |
| [0002_platform.sql](drizzle/0002_platform.sql) | Auth.js column alignment, pin and lock state, vote counters, Wilson score, comment status, notifications, temporary uploads and visibility views. |
| [0003_release.sql](drizzle/0003_release.sql) | Branch, feed, comment, report, upload, expiry and snapshot indexes. Audit rewrite protection permits narrowly scoped aging of IP hashes. |

| Domain | Tables and views |
|---|---|
| Identity | `users`, `accounts`, `sessions` |
| Community | `communities`, `community_members` |
| Discussions | `posts`, `post_tags`, `post_media`, `comments`, `post_votes`, `comment_votes`, `visible_posts`, `visible_comments` |
| Catalogue and tracking | `watchlists`, `episodes`, `episode_threads`, `provider_snapshots` |
| Trust and operations | `reports`, `moderation_actions`, `audit_log`, `jobs`, `notifications`, `uploads`, `migrations` |

The seed defines the **Anivio** system user, owner memberships and eight communities — anime, seasonal, reviews, animation, recommendations, soundtracks, manga and episodes. It generates 30 tagged discussion prompts across the first seven. The episodes community is reserved for generated threads. Inserts use conflict handling or title checks. Seed reruns can recreate missing starter content. They do not reset the database.

## 8. Configuration and external services

Share variable **names only**. Never commit or send `.env.local`, OAuth JSON files, personal identifiers, database dumps, session cookies, signed URLs or raw callback logs. Rotate any exposed credential at its source. Check that the originally exposed Google secret is disabled. Successful use of its replacement does not establish revocation.

| Integration | Configuration names | State |
|---|---|---|
| Neon PostgreSQL | `DATABASE_URL` | Verified locally with Neon. Omit for preview. |
| Auth.js and Google | `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | Local callback, linked account and session verified. |
| Discord | `AUTH_DISCORD_ID`, `AUTH_DISCORD_SECRET` | Verified locally with Neon. Local callback path is `/api/auth/callback/discord`. |
| Public origin | `NEXT_PUBLIC_SITE_URL` | Local development uses localhost. Hosted validation requires HTTPS. Keep secrets out of public variables. |
| Tenrai | `TENRAI_BASE_URL`, `LIVE_METADATA` | Optional base override. Preview can opt in with `LIVE_METADATA=true`. Persistent mode attempts live fetches on cache misses. |
| Upstash | `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Cache and limits implemented. Hosted behavior pending. |
| Cloudflare R2 | `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PUBLIC_URL` | Requires Redis. Leave the public URL blank in development for private image delivery. Hosted media needs a separate origin. Live upload and cleanup pending. |
| Scheduled work | `CRON_SECRET` | [Isolated cleanup passed](docs/DEVELOPMENT.md#isolated-daily-maintenance). [Vercel schedule](vercel.json) defines daily execution at 03:15 UTC. Hosted execution pending. |
| Sentry | `SENTRY_DSN`, `SENTRY_ENVIRONMENT` | [Development delivery confirmed](docs/DEVELOPMENT.md#development-monitoring-verification). Staging remains pending. |

[Hosted validation](scripts/environment.mjs) requires both providers, Redis, storage, monitoring and distinct auth and cron secrets of at least 32 characters. A partially configured development environment can run while `pnpm preflight` fails. Production startup validates settings separately from the build.

**Rate limits.** Without Redis, development bypasses the bucket and production denies guarded requests. Redis errors deny these requests. Standard capacities are 5 posts, 30 comments and 30 reports per hour, plus 120 votes per minute. Accounts younger than one day have reduced capacity and cannot include HTTP links in submitted body text. Local preview accounts start four days old, so test new-user restrictions separately.

**Media.** The signing path accepts JPEG, PNG and WebP up to 5 MiB each. Signed PUTs last 180 seconds. Publication checks ownership, distinct IDs, a maximum of four images and mandatory alt text up to 500 characters. Sharp limits pixel count, rotates, resizes within 1920 × 1920 and re-encodes as WebP. Cleanup jobs handle staged and orphaned objects. Test with an isolated bucket.

**Backups.** The [backup workflow](.github/workflows/backup.yml) is gated by `ANIVIO_BACKUPS_ENABLED` and a backup environment. It defines manual or weekly encrypted PostgreSQL exports to private storage. These credentials are separate from app settings. A workflow file is not proof of a successful backup. Restore an export into an isolated database and record the result before launch.

## 9. Verification and release checks

| Command | What it checks |
|---|---|
| `pnpm check` | TypeScript without emitting application code. |
| `pnpm test` | Vitest covers seed and ranking, depth and vote constraints, document validation, environment redaction, provider filtering, snapshots, throttling, cold outages and concurrent reads. |
| `pnpm build` then `pnpm budget` | Webpack production build and a shared route gzip estimate below 180 KiB. The estimate does not measure browser loading time. |
| `pnpm e2e` | Playwright with Chrome. Tests discovery and saving, private lists and deletion, community authoring and tags, spoilers and moderation, episode reuse and automated axe checks. |
| `pnpm preflight` | Hosted variable validation only. |
| `pnpm verify:services` | Hosted configuration followed by PostgreSQL, Upstash, R2 and Tenrai probes. It does not test the OAuth browser flow. |
| `node scripts/postgres-smoke.mjs` | PostgreSQL concurrency checks. Use a disposable test database with `TEST_DATABASE_URL` as in CI. |
| `k6 run scripts/load.js` | Requires `BASE_URL` and `THREAD_PATH` for an approved performance environment. Runs 200 virtual users for 30 seconds with a thread waiting-time p95 target below 400 ms and zero failed requests. |

**Before Playwright**, use a credential-free checkout, stop any server on port 3000 you own and confirm the port is free. [Playwright](playwright.config.ts) reuses an existing server and the suite creates and deletes data. It expects Chrome. Follow [CI](.github/workflows/check.yml) for browser installation on a clean runner. CI also uses a disposable PostgreSQL 16 service and runs the seed twice. Never point destructive tests or load generation at shared live data.

### Evidence still needed

- See the [M8 accessibility audit](docs/DEVELOPMENT.md#m8-accessibility-and-responsive-layout) for Chrome results and outstanding device checks.
- Test the browser at 320, 390, 768, 1024 and 1440 px, 200% zoom, keyboard-only navigation, reduced motion and a screen reader. Check missing images, long titles, empty results and errors.
- Measure mobile LCP below 2.5 s, CLS below 0.1, 44 px interactive targets and normal text contrast of at least 4.5:1. Check compressed first-load JavaScript below 180 KB for discovery and feed and below 200 KB for show pages.
- Seed a 1,000-comment thread in an isolated environment. Check conversation order and depth rejection. Measure server time separately from k6 HTTP waiting time. The local row-count test cannot establish the hosted p95.
- Simulate stale and missing snapshots, disabled Redis, database read-only mode, expired sessions, failed uploads and interrupted writes. Ensure private or spoiler content does not leak through errors or caches.

## 10. Troubleshooting

| Symptom | First checks |
|---|---|
| Preview login missing or old demo data gone | Check whether `DATABASE_URL` is set. In-memory data resets on process restart. |
| Google returns `invalid_client` | Confirm the ID and complete enabled secret belong to the same web client. Replace the local secret privately and restart. Never paste credentials into chat. |
| Google reports redirect mismatch | Verify scheme, hostname, port and callback path exactly. Keep localhost and 127.0.0.1 sessions separate. |
| Google succeeds but asks for a username | This is onboarding. Choose an available username and continue. |
| Neon hostname resolution fails | The original Windows machine needed an optional process-level resolver. Only on a network that permits it, use `$env:ANIVIO_NEON_DNS='1.1.1.1'` in PowerShell before `pnpm dev`. This applies to the development app's Neon connection only, preserves TLS hostname verification and does not change system DNS or the separate seed script. Close that shell to discard the override. |
| Health is green but catalogue is empty | Check provider availability and snapshot age. Health does not fetch a live anime record. Clear filters and check the selected season. |
| Upload unavailable | Verify Redis, all R2 settings, same origin, signed-in username, size, format, alt text and spoiler status. |
| Hosted checks fail on a local machine | Compare missing key names with the hosted schema. Local preview does not require hosted services. |

## 11. Milestone status and open work

Preserve the M0–M9 order for release decisions. Each row separates existing work from the next evidence needed. No percentage is inferred from file counts.

| Stage | Present in the repository | Remaining acceptance work |
|---|---|---|
| M0 · Provider preparation | Sample data, MAL validation and outage tests | Confirm live coverage, permissions, quotas and artwork rights. Decide whether another provider is required. |
| M1 · Foundation | Next.js, Ice shell, grid, SQL migrations and CI definition | Verify clean builds, responsive screens and preview deployment. |
| M2 · Identity | Local Google and Discord sessions, profile settings, private lists and deletion verified | Validate both callbacks and external provider revocation in staging. |
| M3 · Discovery | Seasons, global ranks, filters, snapshots, episode pages, watchlist progress, outage recovery and local accessibility and layout audit | Verify mobile 4G performance and manual accessibility before release. |
| M4 · Publishing | Community creation, roles, directory, discussion feeds, composer and drafts verified locally. | Verify live uploads and cleanup after R2 is enabled. |
| M5 · Discussion | Thread paths, voting, ranking, spoiler reveal and branch navigation | Verify order, concurrent writes and hosted latency under load. |
| M6 · Tracking | Private lists, previews, tagged posts and episode reuse | Test mobile preview accessibility, remote titles, unknown episode totals and concurrent thread creation. |
| M7 · Safety | Reports, filtering, scoped review, administrator actions and audit protections | Test cross-community denial, abuse paths, Redis limits and all visibility surfaces. |
| M8 · Hardening | Unified search, inbox, health, scheduled maintenance, telemetry hook, sitemap and axe tests | Confirm delivery, scheduling, recovery, accessibility, budgets and policy review. |
| M9 · Launch | Starter content, backup workflow and deployment configuration | Choose domain and staging target, verify rollback and restore, curate prompts, approve beta participants and monitor feedback. No launch or invitations are recorded here. |

Keep streaming, direct messages, real-time chat, payments, custom ML recommendations, native apps, email notifications and character tagging outside this MVP. A useful future product metric is how often a discussion preview leads to a saved show. No analytics deployment is assumed.

## 12. Working as a team of three

Suggested ownership only. Agree on names together. Each member should be able to run the preview and explain the full demo.

| Workstream | Primary files | First deliverable |
|---|---|---|
| Member 1 · Interface and accessibility | `src/components`, `src/app/style.css`, layout and page presentation | Capture the five viewports, fix navigation and preview issues, record keyboard and mobile checks. |
| Member 2 · Identity, data and reliability | `src/auth.ts`, `src/lib`, `drizzle`, `scripts`, hosted configuration | Reproduce Neon and Google in isolation, test two accounts, document migration and recovery results. |
| Member 3 · Catalogue, community and QA | `src/modules`, `src/test`, `e2e`, API handlers | Verify live catalogue behavior, tagging, episode reuse and report visibility. Add regression tests for gaps. |

### Collaboration checklist

1. Pick an open milestone check and link the relevant requirement or task ID from the specifications. Agree who edits `page.tsx` and `actions.ts` before parallel work. These files span several features.
2. Follow the [development workflow](docs/DEVELOPMENT.md) with short branches such as `feat/episode-navigation`, `fix/watchlist-progress` or `docs/team-guide` and Conventional Commits. Keep changes reviewable.
3. For Next.js changes read [AGENTS.md](AGENTS.md) and the relevant installed guide in `node_modules/next/dist/docs/`. Preserve the lockfile and coordinate new migration numbers.
4. Run type checking, unit tests and relevant browser checks. In the pull request record the environment, expected behavior, actual results and remaining gaps. Remove identifying data from screenshots.
5. Ask a teammate to reproduce the changed journey. Update the owning specification and this handover when behavior or verification changes. Record dates and evidence instead of marking work complete from plans alone.

### Further reading

| Document | Use it for |
|---|---|
| [README](README.md) and [documentation index](docs/README.md) | Product overview and document ownership |
| [Product specification](docs/PRODUCT_SPEC.md) | User journeys, requirements and scope |
| [Design](docs/DESIGN.md) | Ice direction, responsive behavior and accessibility targets |
| [Architecture](docs/ARCHITECTURE.md) | System boundaries, dependencies and architectural decisions |
| [Backend](docs/BACKEND.md) | Data contracts and intended business rules |
| [Operations](docs/OPERATIONS.md) | Deployment, credentials, recovery and quality gates |
| [Development](docs/DEVELOPMENT.md) | Milestones, task identifiers, Git process and previous verification |

When plans disagree with the current implementation, reproduce the behavior, check the linked code and migrations, then update the relevant specification in the same change. Do not apply an extra migration simply because a roadmap mentions a different numbering scheme.

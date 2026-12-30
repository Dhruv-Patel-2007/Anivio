# Anivio — Security, Testing, Infrastructure & Operations

> **Single Source of Truth (SSOT) for Application Hardening, QA Test Suite, Deployment & CI/CD**  
> Status: Implementation in progress · 16 December 2026

## Development monitoring

Use a dedicated development Sentry project. Set `SENTRY_DSN` and `SENTRY_ENVIRONMENT=development` in the ignored local environment file and restart the development server. Keep hosted projects separate. No Sentry management token is needed to send errors.

For a smoke test, send one synthetic request error through the server hook with a route template and a synthetic digest. Check the development project for **Unhandled Anivio request error** and match the digest. A successful HTTP response alone only confirms ingestion. The hook drops user, request, extra, breadcrumbs and contexts. Never attach raw errors or real request data to a test.

Run `pnpm test src/test/safety.test.ts` to repeat the [isolated database check](DEVELOPMENT.md#isolated-daily-maintenance). It supplies its own test credentials and closes the database on completion. No hosted credentials are needed.

For daily maintenance, check unauthenticated GET and POST on localhost first. Both must return 403 with `Cache-Control: no-store`. Run authorized cleanup only in a disposable test environment with synthetic records, a temporary secret and simulated external services. Compare expired and active records before and after two runs. Keep hosted scheduling separate.

## Ice implementation notes

### M4.7 private development bucket

1. In the [Cloudflare dashboard](https://dash.cloudflare.com/), open R2 Object Storage. Review [included usage and overages](https://developers.cloudflare.com/r2/pricing/) before accepting any subscription. Standard storage has a monthly free allowance and excess usage is billable. Local tests can run without subscribing.
2. Create a separate Standard bucket such as `anivio-dev-m4`. Leave public access and r2.dev disabled. Add a lifecycle rule limited to `staging/` to delete abandoned originals after one day. Never apply that rule to `posts/`.
3. Under the bucket settings, add the following CORS policy for local browser PUTs. Adjust the origins if your development port changes.

```json
[
  {
    "AllowedOrigins": ["http://localhost:3000", "http://127.0.0.1:3000"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["Content-Type"],
    "MaxAgeSeconds": 3600
  }
]
```

4. In R2 API tokens, create an [Object Read and Write token](https://developers.cloudflare.com/r2/api/s3/tokens/) scoped to this bucket only. Save the account ID, bucket name, Access Key ID and Secret Access Key privately in `.env.local` as `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY`. Leave `R2_PUBLIC_URL` empty for local development. Keep Redis configured. Never share tokens, request signatures or signed URLs.
5. Confirm the Neon endpoint matches dev-m4 before restarting. Test an image on a disposable post, check the published result and verify that an abandoned upload is cleaned up. Hosted environments still require an isolated delivery origin restricted to published objects.

M4.6 browser tests switch between disposable accounts in a single tab. Keep cookies in memory and exclude browser storage and drafts from logs. On a shared machine, discard private drafts before handing over the browser. Session storage separates drafts in the UI but remains accessible to someone with access to the same browser profile. A storage warning means the latest changes may be lost on reload.

For browser regressions use a clean copy without environment files, unset inherited service credentials and use a dedicated port with server reuse disabled. The account test deletes a temporary user. Confirm `/u/[username]` returns 200 before deletion, then 404 for the deleted profile and its watchlist. Confirm another visitor gets 404 for a private list. For Discord, keep the issuer set to `https://discord.com` and use the same registered hostname throughout the flow. Never log callback parameters or session cookies.

Local preview uses in-memory PGlite when DATABASE_URL is absent in development. Data resets on restart. Set LIVE_METADATA=true for live local reads. Configure DATABASE_URL, AUTH_SECRET, both OAuth providers and Upstash for staging. Apply pnpm seed with DATABASE_URL exported in the shell. Use a private R2 bucket with a delivery endpoint restricted to the posts/ prefix. Deny public access to staging/, configure same-origin PUT CORS and expire staged objects after 24 hours. Schedule an authenticated POST to /api/cron/daily for cleanup. Use Tenrai only with timestamped snapshots. Tests use pnpm test and pnpm exec playwright test. Provider terms, hosting limits, backups, Sentry, R2 and production monitoring must be verified before launch. Cost estimates below are planning assumptions.

This document specifies the operational lifecycle of the Anivio Anime Community Platform. It defines security controls, role-based access models, automated testing layers, hosting architecture, environment configurations, CI/CD pipelines, and disaster recovery strategies.

---

## Hosted configuration

Use a separate staging project and database branch. Keep credentials out of source control, chat, screenshots and build logs. The local .env.local file is ignored. Replace local secrets with independent random secrets for each deployed environment.

| Service | Required settings or access |
|---|---|
| Vercel | Linked repository, Vercel project and team access, confirmed HTTPS origin in NEXT_PUBLIC_SITE_URL and DNS access for the selected domain |
| Neon | DATABASE_URL for the target database with TLS. Ensure the migration role can install citext, pg_trgm and ltree. Use a limited application role after migration. |
| Auth.js | AUTH_SECRET with at least 32 random characters, AUTH_GOOGLE_ID, AUTH_GOOGLE_SECRET, AUTH_DISCORD_ID and AUTH_DISCORD_SECRET |
| Upstash | UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN with read/write and script access |
| Cloudflare | R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_PUBLIC_URL. Restrict access keys to this bucket. Serve only posts/ on a separate HTTPS media origin. Keep staging/ private. Permit browser PUT from the exact app origin with Content-Type. |
| Scheduling and telemetry | Separate CRON_SECRET of at least 32 random characters, plus SENTRY_DSN for server errors |
| Metadata | TENRAI_BASE_URL defaults to https://api.tenrai.org/v1. No AniList credentials are used. |

Register the following exact OAuth redirects for each environment. Replace the example host with the deployed origin.

- https://app.example.com/api/auth/callback/google
- https://app.example.com/api/auth/callback/discord

Run pnpm preflight, then pnpm seed with the migration role. Switch back to runtime credentials before pnpm verify:services. The latter reads schema versions, performs a Redis ping, checks bucket access and verifies a known anime ID. It does not test OAuth, protected media delivery or Sentry event arrival. Test those independently in staging. Confirm /api/health returns 200, anonymous cron calls return 403, and Vercel invokes the daily GET at 03:15 UTC. Monitor cleanup retries and provider pauses.

Use a dedicated release operator account. After OAuth onboarding, verify its user ID directly in the target database and grant only that ID the admin role. Test moderation in a separate non-admin session before granting additional access.

## 1. Security Architecture & Threat Defenses

### 1.1 Authentication & Session Integrity
- **OAuth 2.0 with PKCE**: Restricts authentication exclusively to Google and Discord via Auth.js v5. No password storage, salting, or reset flows exist on the platform.
- **Database-Backed Sessions**: Session tokens are persisted in PostgreSQL `sessions`. Deleting a session row instantly terminates the active session on next request.
- **Cookie Security**:
  - `HttpOnly`: Immune to theft via client-side JavaScript (`document.cookie`).
  - `Secure`: Transmitted strictly over HTTPS.
  - `SameSite=Lax`: Mitigates Cross-Site Request Forgery (CSRF).

### 1.2 Role-Based Access Control (RBAC) Matrix

| Capability / Action | Anonymous Visitor | Standard User | Community Member | Community Moderator | Community Owner | Global Admin |
|---|---|---|---|---|---|---|
| View public feeds & anime data | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Upvote / Downvote content | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Manage personal watchlist | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Post within community | ❌ | ❌ | ✅ | ✅ | ✅ | ✅ |
| Comment within community | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Create a new community | ❌ | ✅ (Account >= 3d) | ✅ | ✅ | ✅ | ✅ |
| Edit post within 24 hours | ❌ | Author only | Author only | ✅ (In community) | ✅ (In community) | ✅ |
| Remove / Filter community posts | ❌ | ❌ | ❌ | ✅ (In community) | ✅ (In community) | ✅ |
| Access `/mod` queue | ❌ | ❌ | ❌ | ✅ (In community) | ✅ (In community) | ✅ |
| Shadowban user account | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| Access `/mod/log` system audit | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |

### 1.3 Injection & Content Defenses
- **SQL Injection**: All database queries are parameterized through Drizzle ORM or typed PostgreSQL function parameters (`$1`, `$2`). Raw string concatenation is prohibited.
- **Cross-Site Scripting (XSS)**: Tiptap editor enforces an allowlist JSON schema. Raw HTML, `<script>`, and inline base64 images are stripped. Post content renders via React Server Components.
- **Secure Image Uploads (Cloudflare R2)**: Direct presigned PUT uploads bypass application servers. Files are limited to 5MB and validated against `image/webp`, `image/jpeg`, and `image/png`. Images are served from an isolated origin (`media.anivio.app`).

### 1.4 Rate Limiting & Anti-Abuse (Upstash Redis)
- `GET /api/health` returns uncached database and Redis status with HTTP 503 on dependency errors. Metadata reports whether a cooldown is active. The health check does not contact Tenrai. Verify provider recovery separately with an uncached public query.
- For outage regressions use `src/test/outages.test.ts`. In a disposable browser preview, simulate failures at the client boundary, keep Neon reads read-only, and scope all Redis keys. Verify the exact same URL before and after restoring access. Never stop shared services or age shared snapshots.
- Run `pnpm test` for isolated cache, cooldown and fallback regressions. Live development checks use an independently matched development endpoint, a temporary PostgreSQL table, unique Redis key prefixes and simulated provider failures. Delete only the probe keys and verify none remain. Never flush the shared database or change a live cooldown to simulate an outage.
- The Redis client uses a two-second request timeout with retries disabled. When configured Redis fails, protected operations and new outbound requests fail closed. Check the local health endpoint and snapshot timestamps before retrying. A healthy Redis ping alone does not prove that writes or Lua scripts work.
- **Token Bucket Limits**:
  - Post creation: 5 posts / hour per user.
  - Comment creation: 30 comments / hour per user.
  - Voting: 120 votes / minute per user.
  - Anime search (`/api/search/anime`): 30 requests / minute per IP.
- **New Account Quarantine**: Accounts under 24 hours old have quartered limits and are **blocked from posting external hyperlinks**.
- **Automated 3-Report Threshold**: 3 unique reports from accounts >24h old automatically transition content to `status = 'filtered'` and enqueue it in `/mod`.
- **Shadowbanning (`is_shadowbanned`)**: Spammers experience normal site operations, but public queries filter out their content.
- **Privacy-Compliant IP Logging**: Hashed with a rotating salt (`SHA256(ip + salt)`) in `audit_log` with a strict 30-day retention policy.

---

## Anonymous reader server

**Hosting decision (30 December 2026) — Option C (Hybrid):** Deploy the **M9 closed beta on Vercel** using the default Next.js runtime (`pnpm start`) and built-in [vercel.json](../vercel.json) daily cron (`03:15 UTC`). Keep `pnpm start:readers` on standby in the repository — migrate to a single custom Node host (Fly.io, Render, Railway or VPS) only if real staging/beta traffic pushes anonymous `/feed` or thread p95 above `400 ms`. Do not run both hosts simultaneously on the same domain/database (avoids duplicate crons, connection amplification and OAuth redirect drift).

Standby switch checklist (Node host):
- Place a trusted TLS reverse proxy (Caddy/Nginx) in front of `127.0.0.1:${PORT:-3000}` and keep `NODE_ENV=production` validation enabled.
- Disable Vercel's scheduled cron before enabling an external daily `POST /api/cron/daily` trigger (`Authorization: Bearer <CRON_SECRET>` at `03:15 UTC`).
- Keep `NEXT_PUBLIC_SITE_URL`, Google/Discord OAuth callbacks, Upstash Redis and isolated R2 origins identical across cutover, then re-verify `/api/health`, `/robots.txt`, `/sitemap.xml`, cron `403`/`200` and signed-in isolation.

For an isolated Node deployment, run `pnpm build` and `pnpm start:readers` with the usual validated server configuration. It binds to 127.0.0.1 and uses PORT or 3000. Keep this listener behind a trusted local reverse proxy if evaluating it outside a workstation. The normal `pnpm start` and Vercel paths remain unchanged.

Only bare /feed and /c/{slug}/p/{uuid} GET requests can share an in-flight render. A clean loopback request supplies no browser credentials. At most 32 distinct paths can be pending. Responses over 1 MiB, non-HTML, encoded responses, redirects, cookie-setting responses and errors fall back to a normal request. No completed HTML is kept. Validate cookie bypass and current moderation visibility after any routing change.

Compare results using [the reader audit](DEVELOPMENT.md#m8-reader-hardening). Run real load tests only against disposable targets with sufficient quota. Avoid shared free-tier and production services.

## Local performance and recovery checks

Run `pnpm test src/test/discussion.test.ts src/test/recovery.test.ts` using the built-in disposable PGlite fixtures. No database URL or credentials are needed. See the [local measurements](DEVELOPMENT.md#m8-thread-performance-and-recovery) for limits and workload details. The snapshot test never reads a hosted database or writes a backup file.

For staging only, verify the target is disposable, seeded and within the service budget before starting [k6](../scripts/load.js). The script rejects redirects, non-200 responses and missing page headings. Keep the 200-reader p95 gate open until both the HTTP results and server traces pass. Never run the workload against production or a shared free-tier database.

## 2. Quality Assurance & Testing Plan

The current Vitest suite checks migrations and repeatable seeding on PGlite, Wilson ordering, duplicate votes, depth constraints and restricted editor input. Playwright covers onboarding, saving, posting, anime previews, replies, independent reports, moderation and episode reuse. The broader suite below is a release target.

Use `k6 run -e BASE_URL=<isolated-test-origin> -e THREAD_PATH=<seeded-thread-path> scripts/load.js` only against an isolated deployment with a 1,000-comment fixture. Compare the HTTP waiting time to server traces before claiming the server rendering budget.

### 2.1 Test Architecture
Anivio enforces a high-value, layered test suite running on every pull request:

| Layer | Tool | Count | Scope & Validation |
|---|---|---|---|
| **Unit Tests** | Vitest | ~30 tests | Wilson Score math, Hot Rank decay, path sequence algorithms, Zod schemas, normalizers |
| **Integration Tests** | Vitest + Postgres | ~15 tests | `add_comment()` advisory lock, depth cap <= 8, composite PK duplicate votes, snapshot upsert |
| **E2E Tests** | Playwright | 4 journeys | Browser journeys: Onboarding, Post creation with tags, Comment nesting, Watchlist toggle |
| **Failure Injection** | Custom scripts | 3 scenarios | Upstream API down (snapshot fallback), Redis down, Database read-only |
| **Manual A11y** | Axe / Screen Reader | 5 pages | Keyboard trapping, focus visibility, contrast validation, screen reader nesting |
| **Load Testing** | k6 | 1 script | 200 concurrent readers on feed & 1,000-comment thread (<400ms server p95) |

### 2.2 The 4 Critical Playwright Journeys
1. **Journey 1: Auth & Onboarding**: OAuth mock callback -> `/auth/onboarding` -> Unique username validation -> Session cookie verification.
2. **Journey 2: Community & Post Creation**: Navigate to `/c/create` -> Create community -> Post with `@Anime` tag -> Verify inline `AnimeTagPill`.
3. **Journey 3: Commenting & Voting**: Post reply -> 3-level nesting -> Indent collapse -> Optimistic upvote score increment.
4. **Journey 4: Hover Card & Watchlist**: Hover over `AnimeTagPill` -> Open `AnimeHoverCard` -> Toggle "Watching" -> Verify item appears in `/u/[username]/watchlist`.

### 2.3 Automated Performance Budgets
- First-load JavaScript (Discover and Feed): **< 180 KB compressed**.
- First-load JavaScript (Show page): **< 200 KB compressed**.
- Largest Contentful Paint (LCP): **< 2.5s on mobile 4G**.
- Cumulative Layout Shift (CLS): **< 0.1**.
- Thread server render time (1,000 nodes): **< 400ms at p95**.
- Outbound API calls on warm cache: **0 calls**.

Run `node scripts/bundle.cjs` after the webpack build to estimate shared route JavaScript from the manifest. Check actual transfers and mobile 4G timings separately on staging. Record viewport, cache state, build mode and network profile. Development compilation and streaming can skew paint and response timing.

For a shared development database, verify its endpoint and local health before signed-out browsing. Run the full Playwright suite in a disposable preview with no credentials, on a separate port with server reuse disabled. It creates accounts, posts and watchlist entries.

---

## 3. Infrastructure & Hosting Topology

Anivio targets a modular monolith. Verify provider plan limits and costs before launch:

```mermaid
flowchart TD
    subgraph Edge ["Edge & CDN"]
        DNS["Custom Domain (anivio.app)"] --> VercelEdge["Vercel Edge Network"]
        MediaDNS["Media Domain (media.anivio.app)"] --> R2CDN["Cloudflare R2 Edge Cache"]
    end

    subgraph Compute ["Compute Layer (Vercel)"]
        VercelEdge --> NextServer["Next.js 16 Server Components & Actions"]
        NextServer --> DailyCron["Daily Maintenance Cron (/api/cron/daily)"]
    end

    subgraph Data ["Persistence & Cache"]
        NextServer -->|"Connection Pool"| NeonPG[("Neon PostgreSQL 16+")]
        NextServer -->|"REST HTTP"| Upstash[("Upstash Redis")]
        NextServer -->|"Presigned S3 API"| R2[("Cloudflare R2 Bucket")]
    end
```

### Hosting Provider Tier Breakdown
- **Compute**: Vercel (Hobby plan during launch; upgrade to Pro upon enabling affiliate monetization).
- **Database**: Neon PostgreSQL 16+ (Serverless compute with branch-per-pull-request preview databases).
- **Cache**: Upstash Redis (Serverless HTTP REST client).
- **Object Storage**: Cloudflare R2 (10 GB free tier, **zero egress bandwidth fees**).
- **Telemetry**: Sentry (Developer free tier).
- **Cost** depends on account eligibility, region and usage.

---

## 4. Environment Variables Specification

All configuration values are environment-driven and strictly validated at boot time via Zod (`scripts/environment.mjs`):

| Variable Name | Purpose & Usage | Secret? | Target Environment |
|---|---|---|---|
| `DATABASE_URL` | Neon PostgreSQL pooled connection string | **YES** | Local, Vercel Preview, Production |
| `AUTH_SECRET` | 32-character key for session cookie encryption | **YES** | Local, Vercel Preview, Production |
| `AUTH_GOOGLE_ID` | Google Cloud OAuth 2.0 Web Client ID | No | Local, Vercel Preview, Production |
| `AUTH_GOOGLE_SECRET` | Google Cloud OAuth 2.0 Client Secret | **YES** | Local, Vercel Preview, Production |
| `AUTH_DISCORD_ID` | Discord Developer Portal Application ID | No | Local, Vercel Preview, Production |
| `AUTH_DISCORD_SECRET`| Discord Developer Portal Client Secret | **YES** | Local, Vercel Preview, Production |
| `UPSTASH_REDIS_REST_URL` | Upstash Redis REST endpoint URL | No | Local, Vercel Preview, Production |
| `UPSTASH_REDIS_REST_TOKEN`| Upstash Redis REST authentication token | **YES** | Local, Vercel Preview, Production |
| `R2_ACCOUNT_ID` | Cloudflare Account Identifier | No | Local, Vercel Preview, Production |
| `R2_ACCESS_KEY_ID` | Cloudflare R2 S3 Access Key | **YES** | Local, Vercel Preview, Production |
| `R2_SECRET_ACCESS_KEY` | Cloudflare R2 S3 Secret Access Key | **YES** | Local, Vercel Preview, Production |
| `R2_BUCKET` | R2 Bucket Name (`anivio-uploads-prod`) | No | Local, Vercel Preview, Production |
| `R2_PUBLIC_URL` | Public CDN delivery origin (`https://media.anivio.app`) | No | Local, Vercel Preview, Production |
| `TENRAI_BASE_URL` | Primary Tenrai API endpoint URL | No | Local, Vercel Preview, Production |
| `CRON_SECRET` | Shared secret authorizing `/api/cron/daily` | **YES** | Vercel Environment Settings |
| `SENTRY_DSN` | Environment-specific project for server errors | No | Local, Vercel Preview, Production |
| `SENTRY_ENVIRONMENT` | SDK event label, set to `development` locally | No | Per environment |
| `NEXT_PUBLIC_SITE_URL`| Canonical site origin (`https://anivio.app`) | No | Local, Vercel Preview, Production |

---

## 5. CI/CD Pipeline & Migration Policy

### 5.1 GitHub Actions Workflow
Run `pnpm budget` after each production build to estimate gzipped JavaScript from the shared route manifest. This does not measure interaction downloads or browser rendering time.

The checks workflow installs the frozen dependency graph, type-checks, runs Vitest, applies migrations twice against a disposable PostgreSQL 16 service, checks concurrent writes and builds the app. Playwright exercises the development preview with Chrome and axe. Hosted staging checks and performance budgets remain separate release gates.

### 5.2 Forward-Only Database Migrations
- Applied migrations are **immutable**. Corrections are made via a new forward migration.
- All migrations must maintain backward compatibility with the previous application deployment (e.g. new columns must be `NULLABLE` or declare defaults).
- Roll back the app to the previous compatible deployment if release checks fail. Do not reverse applied SQL migrations. Verify health and sign-in after rollback.

### 5.3 Backup and recovery

1. Confirm the actual Neon restore window. Configure a separate private backup bucket with a 30-day lifecycle policy. Never use the public media endpoint for backups.
2. Configure the protected GitHub backup environment with BACKUP_DATABASE_URL (direct read connection), BACKUP_KEY (independent encryption passphrase of at least 32 characters), BACKUP_BUCKET, R2_ACCOUNT_ID, BACKUP_ACCESS_KEY_ID and BACKUP_SECRET_ACCESS_KEY. Retain an independent copy of the encryption secret in a password manager.
3. Set the repository variable ANIVIO_BACKUPS_ENABLED to true after approving the destination. The weekly workflow runs Sunday at 02:40 UTC and supports manual testing. Verify the first encrypted export.
4. Restore an export into an empty isolated database. Decrypt using GPG and pipe into pg_restore with --no-owner, --no-privileges and --exit-on-error. Verify row counts, migration versions, login isolation, feed ordering and thread continuity. Record duration and recovery point. Treat database exports as sensitive and protect media separately.
5. Validate billing thresholds and alert delivery for all hosted dependencies before public launch.

# Anivio

[Shareable team handover](TEAM_HANDOVER.md) summarizes implemented features and outstanding launch work. [Detailed project context](CONTEXT.md) covers setup and verification history.

**Where anime discovery meets community discussion.**

## Ice release preparation

See the [M2 verification record](docs/DEVELOPMENT.md#m2-verification-and-regression-checks) for local Google and Discord testing, duplicate reply handling and profile HTTP status checks. Run browser tests against a disposable preview with hosted credentials unset.

Anivio connects seasonal discovery, private tracking and community discussions. Start at /, browse /season or /top, and join conversations at /feed and /communities.

Use Node 22 and pnpm 12. Run the following in the checkout.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open http://localhost:3000 and choose Sign in → Try a local account. The development preview uses temporary PostgreSQL data and a Fall 2026 sample. Artwork loads from MyAnimeList. Restarting clears local edits. For persistent PostgreSQL, export DATABASE_URL and run pnpm seed before starting. Configure OAuth and other services using .env.example.

Run `pnpm check`, `pnpm test`, `pnpm build`, `pnpm budget`, and `pnpm e2e` (`scripts/check-e2e-safe.mjs` blocks runs when `DATABASE_URL` is configured). For high-traffic anonymous reads on a custom Node host, `pnpm start:readers` runs the optional coalescing reader server. See [implementation status](docs/DEVELOPMENT.md) for unfinished release gates. Ice shader and glyphs adapted from Kedhareswer Naidu’s Mosaic Prompt Template. See THIRD_PARTY_NOTICES.

## Staging and release

Use the [credential checklist](docs/OPERATIONS.md#hosted-configuration) to configure an isolated staging environment. Keep secrets in the hosting service or ignored .env.local. Run these commands only against an authorized staging database.

1. `pnpm preflight` validates keys and formats without displaying values.
2. `pnpm seed` applies the numbered migrations and inserts starter content.
3. `pnpm verify:services` checks the schema, Redis, R2 and a known Tenrai ID.
4. `pnpm check`, `pnpm test`, `pnpm build` and `pnpm e2e` cover local checks. Run the browser suite separately in a clean development environment without hosted credentials.

Production refuses incomplete configuration. The local sample and temporary accounts are development features. See [release gates](docs/DEVELOPMENT.md) for live validation work.

## Overview

Anivio is a centralized anime community platform that unifies structured anime metadata with dynamic, community-driven social discussion. The key differentiator is **Contextualized Social Discovery** — anime tags connect discussions to show details and private tracking. Inline tag cards, hover cards with metadata, and one-click watchlist actions turn every mention of an anime into an actionable object.

## The Problem

Anime fandom is data-heavy and social, but no single platform accommodates both. Users currently split their time between database platforms like MyAnimeList and AniList for tracking, and general social platforms like Reddit for discussion. This creates friction — you can't add a show to your watchlist from within a discussion thread, and you can't see community sentiment from within a tracking page. Context is lost at every switch.

## Product Vision

Bridge the gap between discourse and database. Every anime mentioned in a post is a **live object** carrying its own score, artwork, and one-tap watchlist action. Discussion and discovery are no longer separate activities — they are the same experience.

## Core Differentiator

- **Inline anime entity tagging** with live metadata cards
- **Wilson Score confidence ranking** for trustworthy community ratings
- **Community-driven discussion** with rich-text posts and nested comments

## MVP targets

- **Authentication** — OAuth via Google and Discord
- **Anime Discovery** — Season browser, top charts, search, and detailed show pages
- **Communities** — User-created topic communities
- **Rich-Text Posts** — Tiptap editor with inline anime tagging (@mention-style entity cards)
- **Nested Comments** — Up to 8 levels deep, powered by PostgreSQL `ltree`
- **Ranking** — Wilson Score confidence ranking + Hot ranking algorithm
- **Watchlist Tracking** — Watching, Completed, Dropped, Planned statuses
- **Spoiler Protection** — Configurable spoiler tags and content warnings
- **Moderation Tools** — Community-level and platform-level moderation
- **Full-Text Search** — Search across posts, comments, communities, and anime

## Out of Scope (MVP)

The following are explicitly **not** part of the MVP:

Real-time chat · Direct messages · Native payments · Video hosting · Custom ML recommendations · Character-level tagging · Email notifications · Mobile apps · Localization beyond English

## Technology Stack

| Category | Technology |
|---|---|
| Framework | Next.js 16 (App Router, webpack) |
| Language | TypeScript (strict mode) |
| Styling | Tailwind CSS 3 + custom CSS variables (`src/app/style.css`, Ice theme) |
| Database | PostgreSQL 16+ on Neon |
| ORM | Drizzle ORM |
| Auth | Auth.js v5 (Google, Discord) |
| Cache / Rate Limiting | Upstash Redis |
| Object Storage | Cloudflare R2 (deferred for live setup) |
| Anime Metadata | Tenrai API v1 with PostgreSQL snapshots |
| Editor | Tiptap (restricted schema) |
| Testing | Vitest + Playwright (Chrome + axe) |
| Monitoring | Sentry (PII-redacted) |
| Hosting | Vercel (M9 beta); optional custom Node host (`pnpm start:readers`) on standby |

## Architecture

```mermaid
flowchart TD
    Client["Client Browser"] -->|"Server Components / Actions"| NextJS["Next.js App Router"]
    subgraph "Modular Monolith"
        NextJS --> Auth["Auth.js"]
        NextJS -->|"Zod Validated"| Drizzle["Drizzle ORM"]
        NextJS -->|"Data Fetch + Cache"| MetaLayer["Metadata Adapter Layer"]
    end
    Auth -->|"OAuth 2.0"| OAuth["Google / Discord"]
    Drizzle --> PG["PostgreSQL (Neon)"]
    MetaLayer --> Redis["Upstash Redis"]
    MetaLayer -->|"Cache Miss"| Tenrai["Tenrai API v1"]
    MetaLayer -->|"Last known data"| PG
    NextJS --> R2["Cloudflare R2"]
```

## Repository Structure

```
src/
  app/              # Catch-all page route, API routes, layout, style.css, robots.ts, sitemap.ts, icon.svg
  components/       # Interactive UI, Tiptap editor, directory, membership, upload, Ice visuals
  modules/          # Domain logic (actions, composer, feed, thread, media, metadata, controls, etc.)
  lib/              # Database client (Neon / PGlite) and Upstash Redis rate limiter
  test/             # Vitest unit and PGlite integration tests
  auth.ts           # Auth.js v5 configuration (Google, Discord, Drizzle adapter)
  instrumentation.ts # Production env validation and PII-redacted Sentry hooks
e2e/                # Playwright browser journeys (Chrome + axe)
drizzle/            # Sequential SQL migrations (0001_core.sql - 0003_release.sql)
scripts/            # Seed, preflight, connectivity, E2E safety guard, bundle budget, k6 load, reader server
docs/               # Core technical, design, operations, and roadmap documentation
vercel.json         # Daily maintenance cron schedule (03:15 UTC)
```

## Screenshots

The discovery Playwright test captures 320, 390, 768, 1024 and 1440px viewports in `test-results/`.

## Hosted deployment prerequisites

- [Node.js](https://nodejs.org/) 22+
- [pnpm](https://pnpm.io/) 12+
- PostgreSQL 16+ (or a [Neon](https://neon.tech/) account)
- [Upstash Redis](https://upstash.com/) account
- [Cloudflare R2](https://www.cloudflare.com/products/r2/) account (for live image uploads)
- Google OAuth credentials
- Discord OAuth credentials
- [Sentry](https://sentry.io/) DSN and an independent `CRON_SECRET` (32+ chars)

## Configuration

See [.env.example](.env.example) and [operations](docs/OPERATIONS.md).

## Database

See [docs/BACKEND.md](docs/BACKEND.md) for the full schema, migrations, and database architecture documentation.

## Testing

See [docs/OPERATIONS.md](docs/OPERATIONS.md) for the full test strategy, conventions, and quality gates.

## Deployment

See [docs/OPERATIONS.md](docs/OPERATIONS.md) for infrastructure, CI/CD, and deployment instructions.

## Documentation

| Document | Purpose |
|---|---|
| [docs/README.md](docs/README.md) | Documentation index and navigation map |
| [docs/PRODUCT_SPEC.md](docs/PRODUCT_SPEC.md) | Product vision, functional specs (`FR-001`–`FR-041`), and user interaction workflows |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Technology choices, directory structure, and Architecture Decision Records (ADRs) |
| [docs/BACKEND.md](docs/BACKEND.md) | PostgreSQL schemas, `ltree` functions, Server Actions, and Metadata API contracts |
| [docs/DESIGN.md](docs/DESIGN.md) | Design tokens, typography, 32 component specifications, and 10 page layouts |
| [docs/OPERATIONS.md](docs/OPERATIONS.md) | Security controls, QA testing suite, hosting topology, environment variables, and CI/CD |
| [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) | Milestones M0–M9 task board, engineering standards, and release changelog |
| [TEAM_HANDOVER.md](TEAM_HANDOVER.md) | Shareable team handover, M8 benchmark results, and demo steps |
| [DONE_SO_FAR.md](DONE_SO_FAR.md) | Historical completed-work summary through the Dec 28 handover |
| [ROHIT_NEXT_TASKS.md](ROHIT_NEXT_TASKS.md) | Remaining hosted staging and M9 launch checklist |

## Project Status

**Local code complete through M0–M8 and M9 launch polish** (`main` @ `8880968`). Public launch is pending.

- **Latest verified baseline:** `18/18` Vitest files (`74` tests), `25` isolated Chrome E2E journeys (credential-free PGlite), production build clean, `145,002 bytes` shared-route gzip estimate (under 180 KiB), live Neon + Upstash `/api/health` (`HTTP 200`, `PONG`), and Node 24 compatible GitHub Actions (`@v7`/`@v6`).
- **Hosting plan (Option C — Hybrid):** Vercel (`pnpm start` + `vercel.json` cron) for the M9 closed beta; `pnpm start:readers` on standby for high-concurrency anonymous reads (see [docs/OPERATIONS.md](docs/OPERATIONS.md#anonymous-reader-server)).
- **Remaining for public launch:** Vercel staging deploy (`https://`, live OAuth callbacks, daily cron, Sentry test), key rotation prior to launch, live Cloudflare R2 (`M4.7`), physical phone mobile LCP (`< 2.5s`) and screen-reader QA, isolated `k6` load test, encrypted backup restore drill, and the 50-person beta.

## Contributing

See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) for development standards, branching conventions, and contribution guidelines.

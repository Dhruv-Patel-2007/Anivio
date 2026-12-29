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

Run pnpm check, pnpm test, pnpm exec playwright test and pnpm build. See [implementation status](docs/DEVELOPMENT.md) for unfinished release gates. Ice shader and glyphs adapted from Kedhareswer Naidu’s Mosaic Prompt Template. See THIRD_PARTY_NOTICES.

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
| Framework | Next.js 16 (App Router, Cache Components) |
| Language | TypeScript (strict mode) |
| Styling | Tailwind CSS + shadcn/ui |
| Database | PostgreSQL 16+ on Neon |
| ORM | Drizzle ORM |
| Auth | Auth.js (Google, Discord) |
| Cache / Rate Limiting | Upstash Redis |
| Object Storage | Cloudflare R2 |
| Anime Metadata | Tenrai API v1 with PostgreSQL snapshots |
| Editor | Tiptap (restricted schema) |
| Testing | Vitest + Playwright |
| Monitoring | Sentry |
| Hosting | Vercel |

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

> [!NOTE]
> This is the target structure.

```
src/
  app/           # Routes, layouts, loading/error boundaries
  components/    # UI primitives, layout, feature components
  modules/       # Feature modules (auth, metadata, discussions, etc.)
  lib/           # DB client, Redis, storage, env, utils
  styles/        # Design tokens, globals
  test/          # Fixtures, factories, Playwright specs
drizzle/         # SQL migrations
scripts/         # Seed, maintenance scripts
docs/            # Project documentation
```

## Screenshots

The discovery Playwright test captures 320, 390, 768, 1024 and 1440px viewports in `test-results/`.

## Hosted deployment prerequisites

- [Node.js](https://nodejs.org/) 22+
- [pnpm](https://pnpm.io/)
- PostgreSQL 16+ (or a [Neon](https://neon.tech/) account)
- [Upstash Redis](https://upstash.com/) account
- [Cloudflare R2](https://www.cloudflare.com/products/r2/) account
- Google OAuth credentials
- Discord OAuth credentials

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

## Project Status

Development preview. Production launch pending.

## Contributing

See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) for development standards, branching conventions, and contribution guidelines.

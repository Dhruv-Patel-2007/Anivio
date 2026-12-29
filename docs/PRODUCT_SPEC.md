# Anivio — Product Vision, Specifications & User Workflows

> **Single Source of Truth (SSOT) for Product Identity, Functional Requirements & Interactions**  
> Status: Implementation in progress · 16 December 2026

## Ice implementation notes

Discover (/) opens with an Ice search header and a seasonal poster grid. Open a show, save it as Planned, edit progress, and open an episode discussion. The global feed lives at /feed. Follow anime pills from discussions to a preview and save without navigating away. /communities lists available groups. Watchlists stay private. Public profiles include posts and comments. FR-027, 032, 034 and 039 remain reserved.

This document is the unified product and functional authority for the Anivio Anime Community Platform. It defines the product vision, target audience, competitive positioning, comprehensive functional requirements (`FR-001` through `FR-041`), non-functional requirements (`NFR-001` through `NFR-015`), and interaction workflows (`WF-001` through `WF-018`).

---

### Release behavior

Posts use ranked cursor navigation. Long discussions show 50 roots at a time and offer continuation after three levels. Reveal is explicit for protected bodies. Authors can attach images to non-spoiler posts. Account deletion ends sessions and removes personal watchlist data. Replies and up to five distinct @username mentions on a new post or comment can notify signed-in recipients. Anime references are independent of user mentions.

## 1. Product Identity & Strategic Vision

### 1.1 The Problem Statement
Anime fandom is inherently **data-heavy and highly social**, yet no single platform accommodates both behaviors:
- **Database Platforms (MyAnimeList, AniList)**: Excellent structured data (episode counts, airing dates, voice actors, complex genre tags) but rely on antiquated, static forums that fail to drive viral or dynamic community engagement.
- **Social Platforms (Reddit, X)**: Highly engaging, algorithmically sorted discussions, but treat anime titles as plain text without structured metadata, persistent tracking, or integrated watchlists.

**The Disconnect**: When users discover an anime in a social discussion, they must open a secondary application to view metadata or update their watchlist. When they finish an episode on a tracking site, they must leave to find active discussion threads.

### 1.2 The Solution: "Contextualized Social Discovery"
Anivio operates as a **contextualized social discovery engine** that bridges discourse and database. Anime franchises, episodes, and characters are treated as **native interactive entities** within the social feed:
- An author mentions an anime in a post using an `@` tag.
- The platform dynamically embeds an interactive card with real-time ratings, genre pills, and a one-tap watchlist toggle.
- Readers can inspect metadata, preview synopses, and add the show to their private watchlist without ever navigating away from the discussion.

### 1.3 Target Audience Segments
| Audience Segment | Persona Description | Platform Utility | MVP Priority |
|---|---|---|---|
| **The Seasonal Tracker** | Watches 5–15 currently airing shows per season. Values immediate discussion post-broadcast. | Weekly episodic discussion threads, community sentiment sorting, real-time episode progress tracking. | **Primary (P0)** |
| **The Archival Reviewer** | Maintains extensive watchlists of hundreds of completed shows. Enjoys writing long-form critical reviews. | Structured review authoring, 1–10 rating scales, public profile lists, and community reputation karma. | **Primary (P0)** |
| **The Casual Discoverer** | Watches anime sporadically. Relies on community consensus and recommendations. | "Hot" and "Best" algorithmically sorted feeds, spoiler-free discovery pages, and one-tap watchlist saving. | **Secondary (P1)** |
| **The Merchandise Collector**| Invested in physical media, figures, and collectibles. | Contextual affiliate merchandise links dynamically injected into tagged anime metadata cards. | **Tertiary (Post-Launch)** |

### 1.4 Competitive Differentiation
| Competitor | Core Strengths | Critical Limitations | Anivio Differentiation |
|---|---|---|---|
| **Reddit (`r/anime`)** | Advanced algorithmic sorting (Wilson Score, Hot ranking), massive user base. | Complete lack of native anime metadata, personal watchlists, or persistent reviews; discussions are ephemeral. | Integrates structured metadata natively into feeds. One-click watchlist tracking directly from discussions. |
| **MyAnimeList (MAL)** | Largest anime database; comprehensive catalog. | Outdated UI/UX; static chronological forums; official API strictly limits commercial use. | Modern dynamic feed using MAL-compatible data; makes community discussion the primary driver. |
| **AniList** | Modern UI/UX; flexible GraphQL API. | Aggressive rate limits (30 req/min); forums remain rigid and secondary to cataloging. | Community-first focus with metadata acting as a supportive layer; zero-downtime snapshot caching. |
| **Anime-Planet** | Strong internal recommendation engine; legal streaming links. | Smaller community footprint; limited granular episode-by-episode debate. | Focuses heavily on rich-text formatting, deep nested comment trees, and statistical confidence ranking. |

### 1.5 Core Product Principles (Non-Negotiable)
1. **Colour is information, not decoration**: Accent colours signal state changes, active filters, or errors. Surfaces remain near-monochrome.
2. **Posters are the only loud element**: Anime artwork carries visual identity; the surrounding interface remains calm.
3. **One card, one idea**: Each card represents a discrete entity (a post, an anime show, a comment node).
4. **Density with air**: High information density separated by a strict 4px rhythm rather than heavy borders.
5. **Never lie about state**: Loading, empty, error, degraded, and permission states are visually distinct and honest.

---

## 2. Functional Specifications Matrix (`FR-001` – `FR-041`)

### 2.1 Authentication & Onboarding
- **`FR-001` (OAuth 2.0 Auth - P0)**: Google and Discord OAuth 2.0 with PKCE via Auth.js. Database sessions in PostgreSQL. `HttpOnly`, `Secure`, `SameSite=Lax` cookies. No password storage.
- **`FR-002` (Username Onboarding - P0)**: Mandatory unique username selection upon initial sign-in. Case-insensitive uniqueness enforced via PostgreSQL `citext`. Length: 3–24 chars (`^[a-zA-Z0-9_-]+$`). Blocklist for reserved words (`admin`, `mod`, `anivio`).
- **`FR-003` (Account Deletion - P0)**: Self-deletion in Danger Zone via exact typed confirmation `DELETE MY ACCOUNT`. Atomic transaction destroys sessions/accounts, anonymizes user row, and soft-deletes authored posts/comments to preserve thread continuity.

### 2.2 User Profiles & Karma
- **`FR-004` (Public Profile - P0)** — A public profile displays identity, karma, account age and visible posts and comments. Missing or deleted profiles and watchlists requested by anyone except the owner return HTTP 404 and the same unavailable page.
- **`FR-005` (Karma Tracking - P0)**: Karma reflects net sum of upvotes/downvotes received on authored content. Denormalized integer column updated asynchronously via background jobs and reconciled via daily repair scripts.

### 2.3 Anime Discovery & Show Pages
- **`FR-006` (Current Season Grid - P0)** — Discover and the season archive show the full eligible provider page. Genre and airing status apply before pagination across discovery, archive, anime search and rankings. Sort by popularity, score or provider title outside Top Anime. Preserve criteria in links, reset to page one on filter changes and show dated snapshots during outages.
- **`FR-007` (Top Anime List - P0)** — The numbered pages at `/top` use the provider’s global rank. Keep gaps after filtering or SFW exclusions. Show “Unranked” when the provider supplies no positive integer rank.
- **`FR-008` (Debounced Anime Search - P0)**: Search endpoint `/api/search/anime` debounced at 300ms. Returns keyboard-navigable listbox with thumbnail, title, year, and score. Cached 1h in Redis; 30 req/min per IP rate limit.
- **`FR-009` (Show Detail Page - P0)** — Show provider facts and attribution, a title fallback for missing artwork, personal progress and rating, related threads and episode pages at `/anime/[malId]?episodePage=N#episodes`. Known totals allow numbered entries with missing titles. For unknown totals show only recorded episodes. Keep sparse titles attached to their actual numbers.

### 2.4 Communities
The public directory and the Communities tab of search share a results view. Search matches a name, slug or description without regard to case and accepts a pasted `c/` or `/c/` prefix. Most popular orders by member count. Newest first orders by creation time. Name A–Z orders by display name. Signed-in users can filter to Joined or Discover. Discover excludes communities they already belong to. Guests can browse all communities and receive a sign-in prompt for personal filters.

- **`FR-010` (Community Creation - P0)** — After 72 hours, signed-in users can create up to two communities per rolling seven days with a unique slug (`^[a-z0-9-]+$`, 3–24 chars), display name and description. The creator becomes the owner. Before 72 hours, show the age requirement, community directory and a posting shortcut for c/anime members. The age rule applies only to creating communities.
- **`FR-011` (Community Feed - P0)**: Route `/c/[slug]` displaying community header, rules sidebar, sort tabs (`Hot`, `New`, `Best`), and keyset-paginated post feed.

  Both community pages and `/feed` put pins first. Hot balances votes and age, New follows publication time and Best rewards high approval backed by more votes. A valid URL sort overrides the saved preference, which defaults to Hot. Changing sort returns to page one. Readers can move both ways in groups of 30. Expired, hidden or unrelated anchors return the first page with a notice. Titles remain public, so keep spoilers in the marked body. Readers can reveal and hide that text on the card or thread.
- **`FR-012` (Membership Management - P0)** — Joining and leaving affect only the signed-in member. Repeating an action preserves the correct count. Show the expected state immediately and restore the previous state if the request fails. Owners may appoint or demote existing moderators and members in their own community. An owner cannot change their own role or assign ownership. Only ordinary members can leave through the membership control. Moderators must first return to member status.

### 2.5 Posts & Rich-Text Editor
- **`FR-013` (Post Creation - P0)**: Rich-text posting via Tiptap. Title: 3–300 chars. Structured JSON document (max 50KB). Supports inline anime entity tags, spoiler flag, and up to 4 image attachments. PostgreSQL generates the search vector on write.

  Preview the title, formatting, selected anime and spoiler notice without publishing. Restore title, body and spoiler choice on reload in the same tab. Separate drafts by account, community and edit target. Restore a draft only if its server version still matches. Clear the matching draft after confirmed publication or explicit discard. Warn if storage fails. Attachments must be selected again after recovery.
- **`FR-014` (Post Editing Window - P0)**: Authors can edit title, content, and tags within 24 hours of creation. Moderators can edit or lock posts at any time. Sets `edited_at` timestamp and displays `(edited)` badge.
- **`FR-015` (Media Uploads via Cloudflare R2 - P1)**: Presigned direct upload URL via `/api/upload/sign`. Max 5MB per file, limited to `image/webp`, `image/jpeg`, `image/png`. Max 4 images per post. Mandatory `alt_text`.

  New non-spoiler posts accept up to four static images. Each description must contain 1–500 characters after trimming. Publishing waits for uploads to finish. Remove images before marking a post as a spoiler. Unclaimed uploads expire after 24 hours.
- **`FR-016` (Post Card & Placeholders - P0)**: Post cards display community, author, timestamp, title, excerpt, tags, vote controls, and comment count. Removed posts render placeholder preserving descendant comment tree.
- **`FR-017` (Restricted Tiptap Schema - P0)**: Allow paragraphs, headings at levels 2–3, lists, quotes, text, hard breaks, code blocks and anime tags. M4.6 supports bold, italic, strike and inline code marks. Rich links and inline spoiler marks remain outside the current editor. Use the whole-post spoiler checkbox. Reject raw HTML nodes and embedded video.

### 2.6 Anime Entity Tagging & Hover Cards (The Core USP)
- **`FR-018` (Tag Insertion - P1)**: Typing `@` in editor opens combobox querying `/api/search/anime`. Inserts an `animeTag` node with an integer MAL ID and a preview label. The server verifies each MAL ID and resolves its display label. If verification fails, keep the draft and ask the author to check the tag.
- **`FR-019` (Inline Tag Pill - P1)**: Renders as pill button with 20px thumbnail, show title, and subtle cyan border. Behaves as an accessible button opening `AnimeHoverCard`.
- **`FR-020` (Anime Hover Card - P1)**: Floating card displaying poster, score, genres, synopsis excerpt, and one-tap `WatchlistControl`. Viewport-aware positioning. Dismissible with `Escape`.

### 2.7 Nested Comments & Discussion Engine
- **FR-021 reply retries** — Disable the submitting form's reply button until completion. Within 30 seconds, treat identical submissions by the same user under the same post and parent with the same spoiler flag as one reply. Allow identical text in a different branch.
- **`FR-021` (Hierarchical Commenting via `ltree` - P0)**: Comments utilize PostgreSQL `ltree` materialized paths (`1`, `1.2`, `1.2.5`). Insertion handled via stored function `add_comment()` with advisory lock (`pg_advisory_xact_lock`). Hard depth cap at **8 levels** enforced by `CHECK (depth BETWEEN 1 AND 8)`.
- **`FR-022` (Single-Query Thread Assembly - P0)**: Thread query retrieves entire conversation tree in one indexed read (`WHERE post_id = $1 AND path <@ root ORDER BY path`). Server component assembles nested tree in memory (<400ms at p95 for 1,000 comments).
- **`FR-023` (Soft Deletion - P0)**: Deleting comment sets `is_deleted = true`. Content replaced with `[deleted]`; row preserved to prevent orphaning replies.

### 2.8 Voting & Algorithmic Ranking
- **`FR-024` (Polymorphic Voting - P0)**: Upvote (+1) or Downvote (-1) on posts and comments. Composite PK `(user_id, post_id)` or `(user_id, comment_id)` physically prevents duplicate votes. Author cannot vote on own content.
- **`FR-025` (Wilson Score Ranking - P1)**: Evaluates lower bound of Wilson Score Interval with 95% confidence ($z=1.96$) via immutable PostgreSQL function `wilson_lower(ups, downs)`. Prevents single-upvote items from outranking proven discussions. Used for "Best" sort.
- **`FR-026` (Hot Ranking - P1)**: Logarithmic score decay over time via PostgreSQL function `hot_rank(score, created_at)`. Used for "Hot" sort.

### 2.9 Spoilers, Watchlists & Tracking
- **`FR-028` (Spoiler Protection - P1)**: Boolean flags on posts and comments. Content is masked server-side and withheld from the DOM accessibility tree until explicitly toggled.
- **`FR-029` (Watchlist Tracking - P0)** — The private list supports `watching`, `completed`, `dropped` and `planned`, an optional rating from 1 to 10 and nonnegative whole episode counts. Enforce the final total when known. An unknown total allows progress beyond the currently loaded page. Preserve the entry and allow owner removal when show metadata is unavailable.
- **`FR-030` (Unified WatchlistControl - P0)**: Shared client component used on Show pages, Hover Cards, and Episode views. Calls `upsertWatchlistEntry` action.
- **`FR-031` (Episode Discussion Threads - P1)**: On-demand thread generation at `/anime/[malId]/episodes/[n]` linked to composite key `(mal_id, episode_number)` in `episode_threads`. Idempotent creation.

### 2.10 Search, Moderation & Admin
- **`FR-033` (Full-Text Search - P0)**: Full-text search over posts using PostgreSQL generated `tsvector` column (title weighted `A`, body weighted `B`) with `GIN` index and `pg_trgm` fuzzy title matching.
- **`FR-035` (Reporting - P1)**: Reason codes: `spam`, `harassment`, `spoilers`, `off_topic`, `illegal`. Unique constraint prevents duplicate reports.
- **`FR-036` (Automated 3-Report Threshold - P1)**: When an item accumulates 3 unique reports from accounts >24h old, status transitions to `'filtered'`, removing it from public feeds and enqueuing in `/mod`.
- **`FR-037` (Moderation Queue - P1)**: Queue at `/mod` for community moderators and admins to approve, remove, or filter content. All actions write immutable audit log.
- **`FR-038` (Account Shadowbanning - P1)**: Admins can flag malicious bot accounts as `is_shadowbanned = true`. Content is accepted but silently omitted from public queries.
- **`FR-040` (Health Check - P0)**: `GET /api/health` probes DB, Redis, and upstream circuit breaker status.
- **`FR-041` (In-App Notifications - P2)**: In-app bell icon with unread count badge for replies and mentions.

---

## 3. Non-Functional Requirements (`NFR-001` – `NFR-015`)

- **`NFR-001` (LCP Performance)**: Largest Contentful Paint < 2.5s on simulated mid-range mobile device on 4G.
- **`NFR-002` (Thread Render Budget)**: Server processing time for 1,000-comment thread < 400ms at p95.
- **`NFR-003` (Bundle Budget)**: First-load JavaScript < 180 KB compressed for feeds, < 200 KB for show pages.
- **`NFR-004` (Layout Stability)**: Cumulative Layout Shift (CLS) < 0.1 across all routes.
- **`NFR-005` (Cache Efficiency)**: Zero outbound provider API calls on warm cache visits.
- **`NFR-006` (Provider Resilience)**: Zero user-facing 500 error pages during upstream API outages; system serves snapshots with `DegradedNotice`.
- **`NFR-007` (Hierarchy Scalability)**: Comment tree scales to tens of thousands of nodes without recursive query penalties via `ltree` with GiST index.
- **`NFR-008` (WCAG 2.1 AA Contrast)**: Minimum 4.5:1 contrast for normal text, 3:1 for large text.
- **`NFR-009` (Keyboard Operability)**: Every interactive element reachable via keyboard with visible focus ring (`--focus-ring: #22D3EE 2px`).
- **`NFR-010` (Screen Reader Support)**: Comment nesting announced as nested lists; vote totals announced as text; spoilers masked until revealed.
- **`NFR-011` (Zoom & Viewport)**: Fully functional at 200% zoom and 320px viewport without horizontal scrolling.
- **`NFR-012` (Reduced Motion)**: Honors `@media (prefers-reduced-motion: reduce)` across all transitions.
- **`NFR-013` (Content Sanitization)**: Strict schema validation prevents XSS; raw HTML injection is impossible.
- **`NFR-014` (Rate Limiting)**: Redis token bucket limits post/comment creation and search endpoints.
- **`NFR-015` (Privacy Compliance)**: Server logs never store plain IP addresses; salted hashes are retained for 30 days maximum.

---

## 4. End-to-End User Interaction Workflows (`WF-001` – `WF-018`)

### WF-002: OAuth Registration & Onboarding

```mermaid
sequenceDiagram
    autonumber
    actor User as User Browser
    participant NextJS as Next.js App Router
    participant Auth as Auth.js Module
    participant OAuth as Google / Discord
    participant DB as PostgreSQL (Neon)

    User->>NextJS: Click "Sign in with Google/Discord"
    NextJS->>Auth: Initiate OAuth Flow (PKCE)
    Auth->>OAuth: Redirect to Authorization Consent
    OAuth-->>User: Present Login & Consent Dialog
    User->>OAuth: Approve Permissions
    OAuth-->>Auth: Callback with Authorization Code
    Auth->>OAuth: Exchange Code for Access/ID Tokens
    OAuth-->>Auth: Return User Profile & Tokens
    Auth->>DB: Query `accounts` for existing link
    alt Existing User
        DB-->>Auth: Return existing `user_id`
        Auth->>DB: Insert new row into `sessions`
        Auth-->>User: Set session cookie & Redirect to return path
    else New User
        Auth->>DB: Insert placeholder row into `users` & `accounts`
        Auth->>DB: Insert new session row
        Auth-->>User: Set session cookie & Redirect to `/auth/onboarding`
        User->>NextJS: Submit username (e.g. "SpikeSpiegel")
        NextJS->>DB: Validate uniqueness & citext check
        DB-->>NextJS: Unique confirmed
        NextJS->>DB: Update `users.username` & `users.role = 'user'`
        NextJS-->>User: Redirect to original return path
    end
```

### WF-004: Real-Time Anime Search & Debounced Querying

```mermaid
sequenceDiagram
    autonumber
    actor User as User Client
    participant SearchBox as SearchBox Component
    participant API as Route Handler /api/search/anime
    participant Redis as Upstash Redis (Cache)
    participant Provider as Tenrai API
    participant Snapshots as DB `provider_snapshots`

    User->>SearchBox: Types "Cowboy Bebop"
    Note over SearchBox: Debounce timer 300ms
    SearchBox->>API: GET /api/search/anime?q=Cowboy+Bebop
    API->>Redis: Check cache for query key
    alt Cache Hit
        Redis-->>API: Return cached JSON results
        API-->>SearchBox: Return 200 OK (Results array)
    else Cache Miss
        API->>Redis: Acquire token from rate limit bucket
        API->>Provider: GET /search?q=Cowboy+Bebop
        alt Provider Responds 200
            Provider-->>API: Raw search results
            API->>Snapshots: Asynchronously upsert snapshots
            API->>Redis: SET key with 1-hour TTL
            API-->>SearchBox: Return 200 OK (Results array)
        else Provider 429 or Timeout
            API->>Snapshots: Fallback search on local snapshot records
            Snapshots-->>API: Return local matches
            API-->>SearchBox: Return 200 OK (with degraded flag)
        end
    end
    SearchBox-->>User: Render keyboard-navigable listbox
```

### WF-007: Rich-Text Post Creation with Anime Tagging

```mermaid
sequenceDiagram
    autonumber
    actor Author as Registered User
    participant Editor as PostEditor (Tiptap)
    participant Storage as Cloudflare R2
    participant Action as publishPost Server Action
    participant Zod as Zod Validator
    participant DB as PostgreSQL (Neon)
    participant Queue as Background Job Queue

    Author->>Editor: Drafts post, types @Frieren
    Editor->>Editor: Insert selected animeTag at the cursor
    alt Has Image Attachments
        Author->>Editor: Selects up to 4 images
        Editor->>Action: POST /api/upload/sign
        Action-->>Editor: Presigned R2 PUT URLs
        Editor->>Storage: PUT original JPEG, PNG or WebP into private staging
        Storage-->>Editor: 200 OK (ETags & Keys)
    end
    Author->>Editor: Clicks "Publish Post"
    Editor->>Action: Call publishPost(formData)
    Action->>Action: Compare expected account with session
    Action->>Zod: Validate structured document JSON & metadata
    Zod-->>Action: Validated clean payload
    opt Has attachments
        Action->>Storage: Fetch owned originals and write validated WebP derivatives
    end
    Action->>DB: BEGIN TRANSACTION
    Action->>DB: Verify membership in community
    Action->>DB: Insert row into `posts`
    Action->>DB: Insert rows into `post_tags` (entity_type='anime', entity_id=malId)
    Action->>DB: Insert rows into `post_media`
    Action->>DB: COMMIT TRANSACTION
    DB->>DB: Generate search vector
    Action-->>Editor: Return post URL
    Editor->>Editor: Clear matching draft
    Editor-->>Author: Redirect to /c/[slug]/p/[postId]
```

### WF-009: Nested Commenting & Discussion Tree

```mermaid
sequenceDiagram
    autonumber
    actor Commenter as Registered User
    participant UI as CommentComposer
    participant Action as createComment Action
    participant DB as PostgreSQL Function `add_comment`
    participant Job as Background Jobs

    Commenter->>UI: Enters reply text, toggles spoiler=false
    Commenter->>UI: Clicks "Reply"
    UI->>UI: Optimistically append comment node to local tree
    UI->>Action: Call createComment({ postId, parentId, content, isSpoiler })
    Action->>Action: Verify session & check rate limit
    Action->>DB: Call add_comment(p_post, p_author, p_parent, p_content, p_spoiler)
    Note over DB: Acquires pg_advisory_xact_lock(hashtext(post_id))
    Note over DB: Resolves parent ltree path; appends sequence value
    Note over DB: Verifies depth constraint (depth <= 8)
    Note over DB: Inserts comment row into `comments`
    DB-->>Action: Returns new comment UUID & ltree path
    Action->>Job: Enqueue notification to post/parent author
    Action-->>UI: Return { success: true, comment: row }
    UI->>UI: Reconcile optimistic node with server-confirmed row
```

### WF-014: Controlled Account Deletion

```mermaid
sequenceDiagram
    autonumber
    actor User as Registered User
    participant Settings as /me/settings Page
    participant Action as deleteAccount Action
    participant DB as PostgreSQL Transaction

    User->>Settings: Enters "DELETE MY ACCOUNT" in Danger Zone
    User->>Settings: Clicks "Permanently Delete Account"
    Settings->>Action: deleteAccount({ confirmation: "DELETE MY ACCOUNT" })
    Action->>Action: Verify session ownership & exact string match
    Action->>DB: BEGIN TRANSACTION
    Action->>DB: DELETE FROM `sessions` WHERE user_id = $id
    Action->>DB: DELETE FROM `accounts` WHERE user_id = $id
    Action->>DB: UPDATE `users` SET username = NULL, email = NULL, image = NULL, is_deleted = TRUE WHERE id = $id
    Action->>DB: Replace authored posts and comments with deleted placeholders and clear private tracking data
    Action->>DB: COMMIT TRANSACTION
    Action-->>Settings: Destroy session cookies
    Settings-->>User: Redirect to / with notification "Account successfully deleted"
```

---

## 5. Explicitly Excluded V1 Functionality
The following items are strictly prohibited from Version 1 implementation:
1. Real-time chat rooms or WebSocket infrastructure.
2. Direct messaging (DM) between users.
3. Native e-commerce, checkout, or payment gateway handling.
4. Native video uploading or video streaming.
5. Proprietary machine learning recommendation engines.
6. Character-level tagging inside the editor (deferred to P2).
7. Outbound email notifications or marketing digests.
8. Native iOS / Android mobile applications.
9. Localization/internationalization beyond English.
10. Bulk scraping or complete offline mirroring of external anime databases.


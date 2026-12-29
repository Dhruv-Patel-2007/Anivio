# Anivio — Database Architecture, Server Actions & API Contracts

> **Single Source of Truth (SSOT) for Relational Persistence, DDL Schemas, Server Actions & External Adapters**  
> Status: Implementation in progress · 16 December 2026

## Thread read limits

[Thread SQL](../src/modules/thread.ts) reads at most 50 siblings at the requested branch and 50 rows in each of two more levels, for a maximum of 150 rows. A 51st root signals another page. Per-parent replies are ordered by creation time and UUID. A continuation uses the parent ID and the count of its already displayed children as the next offset. Hidden rows still occupy a position so sibling order and descendants survive removal. The visibility view supplies only authorized fields and the query withholds spoiler text.

Signed-out readers see scores and a sign-in link on a visible discussion. Voting, reporting and reply forms render for authenticated readers with the existing author and lock rules. All mutation permissions remain server enforced.

## Ice implementation notes

M4.7 binds Content-Type and Content-Length on three-minute PUT URLs. Recheck the actual byte count, MIME type and decoded format. Accept static JPEG, PNG or WebP up to 5 MiB and 25 million input pixels. Rotate, fit within 1920 × 1920 without enlargement and convert to WebP. Queue a fallback cleanup job before writing the derivative. During publication consume each unexpired upload once, verify the owner and non-spoiler destination, cancel the unclaimed fallback and enqueue removal of the original. Build job payloads with PostgreSQL JSON functions. Retry failures after an hour and reclaim locks older than 15 minutes. Skip deletion of referenced derivatives.

With no development delivery origin, `GET /api/media?id=<media UUID>` checks visible, non-spoiler post membership of the image and streams only a processed WebP. The route returns 404 in production. It never accepts arbitrary storage keys.

`publishPost(FormData)` handles creation and edits. It compares `expectedUser` with the authenticated session, parses the document once and returns an error or the committed post URL. `storePost` locks the active account and membership, then checks the target community, author, lock and edit window with the same `canEditPost` rule as the page. New-account link checks cover the title and the extracted body before attachment processing. Authorized moderators can edit published posts in their scope. Write the document, plain text and deduplicated anime references in one transaction. The server resolves labels from snapshots or trusted catalogue data. Unknown IDs fail before writing. Legacy `@[123]` references remain readable.

When passing serialized JSON strings through the PostgreSQL driver, bind them as text and cast to JSONB in SQL. This keeps documents and catalogue snapshots as objects and tag lists as arrays on both Neon and PGlite. No M4.6 migration is required.

`communityPage` in `src/modules/directory.ts` filters before pagination. `q` is a literal substring capped at 80 characters. The server accepts `scope=joined|discover` and `sort=new|name`, defaulting to all communities ordered by popularity. The left join uses the session user ID only. Never cache membership rows publicly. The query reads up to 13 rows to display 12. Keyset pagination uses the current sort value and unique slug, reversing the query for previous pages. A missing cursor target offers a return to page one. Changing membership counts can change popular ordering between requests. No schema changes are needed.

The dedicated `createCommunity` action derives the account from the session and trims slug, name and description. It rejects the reserved route `create` and invalid fields. Inside one transaction, lock the active creator row, require 72 hours of account age, count creations in the preceding 168 hours and enforce a maximum of two. A unique slug conflict returns a field error. Community and owner membership commit together.

The comment action validates the target and parent, takes the same transaction advisory lock as `add_comment` on the canonical post UUID, then checks for a recent match in a separate statement under READ COMMITTED. A nondeleted reply matching author, post, parent (including null), trimmed text and spoiler flag within 30 seconds exits before insertion, counter changes and notifications. Rate checks precede this guard. This is a short retry window. Direct SQL callers of `add_comment` do not run the action guard. No schema migration is required.

Executable migrations are authoritative. Apply 0001_core.sql then 0002_platform.sql and 0003_release.sql with pnpm seed. The SQL below illustrates the original baseline. Snapshot keys include operation and normalized parameters. Posts have vote counters, Wilson rank, lock and pin flags. Comment status participates in visibility views. Auth columns match the Drizzle adapter. Notifications and temporary upload ownership have tables. Current mutations include publishPost(FormData), act(FormData), save(id,status,progress,score) and reveal(kind,id). The action matrix below describes target contracts. Current routes include GET /api/search/anime, POST /api/upload/sign, GET /api/health and POST /api/cron/daily. Local and hosted account sessions use opaque tokens. Post bodies store a validated JSON tree with server-derived text and tag rows. Inline animeTag nodes flatten to a MAL ID in square brackets after @. Uploads require alt text and use a private staging key before conversion into a separate WebP object. Scores update transactionally. Search vectors are generated by PostgreSQL.

This document is the authoritative backend specification for the Anivio Anime Community Platform. It defines the PostgreSQL 16+ relational schema, entity-relationship models, DDL statements, stored procedural functions, Server Actions, Route Handlers, external metadata adapter contracts, and the caching matrix.

---

### Release contracts

- `src/modules/feed.ts` reads 31 visible rows to display 30. The cursor is the last UUID for `after` or first UUID for `before`. The anchor must still be visible in the same scope. If a cursor is malformed or the page disappears, return the first page and set `restart` to announce recovery. Compare pinned state, rank, creation time and UUID in descending order. Reverse both query direction and returned slice for earlier pages. New omits rank. Hot computes a fallback from score and creation time for legacy zero ranks. Best uses the stored Wilson lower bound. Votes and pins can reorder a live feed between requests.
- List queries read up to 320 characters to produce a 300-character excerpt without cutting an anime marker and omit rich documents. Protected rows return null for body, document, media and tags. The reveal action validates kind and UUID, then rechecks visibility and the spoiler flag before returning plain text. Thread URLs accept branch and start for three-level subtrees and root pagination.
- The third migration adds feed, comment, retention and moderation indexes and blocks audit rewrites, except expired IP hash redaction.
- Daily cleanup supports authenticated GET for the hosting scheduler and POST for operations. A pending media cleanup job remains until the final post transaction claims the converted object.
- Read access to the editor requires membership or moderator privileges and an author or scoped moderator check for existing posts. The mutation repeats authorization and locks the post.
- Search and visibility use the PostgreSQL views. Telemetry and preflight errors must never include secrets.

## 1. Database Architecture & Extensions

Anivio is powered by **PostgreSQL 16+ on Neon**, leveraging three native extensions:
```sql
-- Migration 0001_extensions.sql
CREATE EXTENSION IF NOT EXISTS ltree;      -- Hierarchical materialized paths for comment trees
CREATE EXTENSION IF NOT EXISTS pg_trgm;     -- Trigram indexing for fuzzy title search
CREATE EXTENSION IF NOT EXISTS citext;      -- Case-insensitive text for usernames and community slugs
```

### Relational Entity-Relationship Diagram (ERD)

```mermaid
erDiagram
    USERS ||--o{ POSTS : "authors"
    USERS ||--o{ COMMENTS : "writes"
    USERS ||--o{ POST_VOTES : "casts"
    USERS ||--o{ COMMENT_VOTES : "casts"
    USERS ||--o{ WATCHLISTS : "tracks"
    USERS ||--o{ COMMUNITY_MEMBERS : "joins"
    USERS ||--o{ REPORTS : "files"
    USERS ||--o{ SESSIONS : "holds"

    COMMUNITIES ||--o{ POSTS : "contains"
    COMMUNITIES ||--o{ COMMUNITY_MEMBERS : "has"

    POSTS ||--o{ COMMENTS : "contains"
    POSTS ||--o{ POST_TAGS : "tags"
    POSTS ||--o{ POST_MEDIA : "attaches"
    POSTS ||--o{ POST_VOTES : "receives"

    COMMENTS ||--o{ COMMENTS : "replies_to"
    COMMENTS ||--o{ COMMENT_VOTES : "receives"

    EPISODES ||--o{ EPISODE_THREADS : "originates"
    POSTS ||--o| EPISODE_THREADS : "hosts"

    USERS {
        uuid id PK
        citext username UK
        text email UK
        text avatar_url
        text role
        integer karma
        boolean is_shadowbanned
        timestamptz created_at
    }

    COMMUNITIES {
        uuid id PK
        citext slug UK
        varchar name
        text description
        uuid created_by FK
        integer member_count
        timestamptz created_at
    }

    POSTS {
        uuid id PK
        uuid community_id FK
        uuid author_id FK
        varchar title
        jsonb content
        text content_text
        integer linked_mal_id
        boolean is_spoiler
        text status
        integer comment_count
        integer score
        double_precision hot_rank
        timestamptz created_at
        timestamptz edited_at
    }

    COMMENTS {
        uuid id PK
        uuid post_id FK
        uuid author_id FK
        uuid parent_id FK
        ltree path
        smallint depth
        text content
        boolean is_spoiler
        boolean is_deleted
        integer score
        double_precision wilson_lower
        timestamptz created_at
    }

    POST_VOTES {
        uuid user_id PK,FK
        uuid post_id PK,FK
        smallint value
        timestamptz created_at
    }

    COMMENT_VOTES {
        uuid user_id PK,FK
        uuid comment_id PK,FK
        smallint value
        timestamptz created_at
    }

    WATCHLISTS {
        uuid user_id PK,FK
        integer mal_id PK
        text status
        smallint score
        integer episodes_watched
        timestamptz updated_at
    }
```

---

## 2. Table Schemas & Constraints (DDL)

### 2.1 Identity & Authentication
```sql
CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username citext UNIQUE,
  email text UNIQUE,
  avatar_url text,
  role text NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'moderator', 'admin')),
  karma integer NOT NULL DEFAULT 0,
  is_shadowbanned boolean NOT NULL DEFAULT false,
  is_deleted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT users_username_length CHECK (char_length(username::text) BETWEEN 3 AND 24)
);

CREATE TABLE accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type text NOT NULL,
  provider text NOT NULL,
  provider_account_id text NOT NULL,
  refresh_token text,
  access_token text,
  expires_at bigint,
  token_type text,
  scope text,
  id_token text,
  session_state text,
  CONSTRAINT accounts_provider_unique UNIQUE (provider, provider_account_id)
);
CREATE INDEX accounts_user_id_idx ON accounts(user_id);

CREATE TABLE sessions (
  session_token text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires timestamptz NOT NULL
);
CREATE INDEX sessions_user_id_idx ON sessions(user_id);
```

### 2.2 Communities & Posts
```sql
CREATE TABLE communities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug citext UNIQUE NOT NULL,
  name varchar(50) NOT NULL,
  description text NOT NULL,
  created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  member_count integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT communities_slug_format CHECK (slug ~ '^[a-z0-9-]+$' AND char_length(slug::text) BETWEEN 3 AND 24)
);
CREATE INDEX communities_member_count_idx ON communities(member_count DESC);

CREATE TABLE community_members (
  community_id uuid NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'moderator', 'owner')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (community_id, user_id)
);
CREATE INDEX community_members_user_id_idx ON community_members(user_id);

CREATE TABLE posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  community_id uuid NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  title varchar(300) NOT NULL CHECK (char_length(title) >= 3),
  content jsonb NOT NULL,
  content_text text NOT NULL DEFAULT '',
  linked_mal_id integer,
  is_spoiler boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'removed', 'filtered')),
  comment_count integer NOT NULL DEFAULT 0,
  score integer NOT NULL DEFAULT 0,
  hot_rank double precision NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  edited_at timestamptz
);

-- Full-Text Search Generated Vector & Indexes
ALTER TABLE posts ADD COLUMN search tsvector
  GENERATED ALWAYS AS (
    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(content_text, '')), 'B')
  ) STORED;

CREATE INDEX posts_search_gin ON posts USING gin (search);
CREATE INDEX posts_title_trgm ON posts USING gin (title gin_trgm_ops);
CREATE INDEX posts_community_hot_idx ON posts (community_id, hot_rank DESC) WHERE status = 'published';
CREATE INDEX posts_community_new_idx ON posts (community_id, created_at DESC) WHERE status = 'published';
CREATE INDEX posts_author_idx ON posts (author_id, created_at DESC);

CREATE TABLE post_tags (
  post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  entity_type text NOT NULL CHECK (entity_type IN ('anime', 'character', 'episode')),
  entity_id integer NOT NULL,
  display_label text NOT NULL,
  PRIMARY KEY (post_id, entity_type, entity_id)
);
CREATE INDEX post_tags_entity_idx ON post_tags(entity_type, entity_id);

CREATE TABLE post_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  storage_key text NOT NULL,
  width integer NOT NULL,
  height integer NOT NULL,
  mime_type text NOT NULL CHECK (mime_type IN ('image/webp', 'image/jpeg', 'image/png')),
  size_bytes integer NOT NULL CHECK (size_bytes <= 5242880),
  alt_text text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX post_media_post_id_idx ON post_media(post_id);
```

### 2.3 Comments, Hierarchy & Voting
```sql
CREATE SEQUENCE comment_path_seq;

CREATE TABLE comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  parent_id uuid REFERENCES comments(id) ON DELETE RESTRICT,
  path ltree NOT NULL,
  depth smallint NOT NULL,
  content text NOT NULL CHECK (char_length(content) BETWEEN 1 AND 10000),
  is_spoiler boolean NOT NULL DEFAULT false,
  is_deleted boolean NOT NULL DEFAULT false,
  score integer NOT NULL DEFAULT 0,
  wilson_lower double precision NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT comments_depth_matches_path CHECK (nlevel(path) = depth),
  CONSTRAINT comments_depth_cap CHECK (depth BETWEEN 1 AND 8),
  CONSTRAINT comments_path_unique UNIQUE (post_id, path)
);

CREATE INDEX comments_path_gist ON comments USING gist (path);
CREATE INDEX comments_post_path ON comments (post_id, path);
CREATE INDEX comments_post_rank ON comments (post_id, wilson_lower DESC);

CREATE TABLE post_votes (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  value smallint NOT NULL CHECK (value IN (-1, 1)),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, post_id)
);

CREATE TABLE comment_votes (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  comment_id uuid NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  value smallint NOT NULL CHECK (value IN (-1, 1)),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, comment_id)
);
```

### 2.4 Watchlists, Episodes & Snapshots
```sql
CREATE TABLE watchlists (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mal_id integer NOT NULL,
  status text NOT NULL CHECK (status IN ('watching', 'completed', 'dropped', 'planned')),
  score smallint CHECK (score BETWEEN 1 AND 10 OR score IS NULL),
  episodes_watched integer NOT NULL DEFAULT 0 CHECK (episodes_watched >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, mal_id)
);
CREATE INDEX watchlists_user_status_idx ON watchlists(user_id, status);

CREATE TABLE episodes (
  mal_id integer NOT NULL,
  episode_number integer NOT NULL,
  title text,
  aired_at timestamptz,
  provider_fetched_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (mal_id, episode_number)
);

CREATE TABLE episode_threads (
  mal_id integer NOT NULL,
  episode_number integer NOT NULL,
  post_id uuid UNIQUE NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (mal_id, episode_number)
);

CREATE TABLE provider_snapshots (
  entity_type text NOT NULL CHECK (entity_type IN ('anime', 'character', 'episode', 'season')),
  entity_id integer NOT NULL,
  provider text NOT NULL,
  payload jsonb NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (entity_type, entity_id)
);
```

### 2.5 Moderation, Audit & Background Jobs
```sql
CREATE TABLE reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_type text NOT NULL CHECK (target_type IN ('post', 'comment', 'user')),
  target_id uuid NOT NULL,
  reason text NOT NULL CHECK (reason IN ('spam', 'harassment', 'spoilers', 'off_topic', 'illegal')),
  note text,
  state text NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'actioned', 'dismissed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_by uuid REFERENCES users(id),
  resolved_at timestamptz,
  CONSTRAINT reports_unique_reporter UNIQUE (reporter_id, target_type, target_id)
);
CREATE INDEX reports_queue_idx ON reports(state, created_at) WHERE state = 'open';

CREATE TABLE moderation_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  target_type text NOT NULL,
  target_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('remove', 'restore', 'filter', 'shadowban', 'unshadowban', 'ban')),
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  action text NOT NULL,
  metadata jsonb,
  ip_hash text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_actor_idx ON audit_log(actor_id, created_at);

CREATE TABLE jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL,
  payload jsonb NOT NULL,
  run_after timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0,
  locked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX jobs_queue_idx ON jobs(run_after) WHERE locked_at IS NULL;
```

---

## 3. Stored Functions & Procedural Logic

### 3.1 Transactional Hierarchical Insertion (`add_comment`)
Serializes insertions on a per-post basis using PostgreSQL advisory transaction locks, completely eliminating path insertion race conditions:
```sql
CREATE OR REPLACE FUNCTION add_comment(
  p_post uuid,
  p_author uuid,
  p_parent uuid,
  p_content text,
  p_spoiler boolean
) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE
  v_parent_path ltree;
  v_parent_depth smallint;
  v_path ltree;
  v_id uuid;
BEGIN
  -- Advisory lock scoped to transaction on post_id hash
  PERFORM pg_advisory_xact_lock(hashtext(p_post::text));

  IF p_parent IS NULL THEN
    v_path := nextval('comment_path_seq')::text::ltree;
  ELSE
    SELECT path, depth INTO v_parent_path, v_parent_depth
      FROM comments WHERE id = p_parent AND post_id = p_post;

    IF v_parent_path IS NULL THEN
      RAISE EXCEPTION 'parent comment not found in post';
    END IF;

    IF v_parent_depth >= 8 THEN
      RAISE EXCEPTION 'comments_depth_cap: maximum nesting depth exceeded';
    END IF;

    v_path := v_parent_path || nextval('comment_path_seq')::text::ltree;
  END IF;

  INSERT INTO comments (post_id, author_id, parent_id, path, depth, content, is_spoiler)
  VALUES (p_post, p_author, p_parent, v_path, nlevel(v_path), p_content, p_spoiler)
  RETURNING id INTO v_id;

  UPDATE posts SET comment_count = comment_count + 1 WHERE id = p_post;

  RETURN v_id;
END $$;
```

### 3.2 Wilson Score Lower Bound Function
```sql
CREATE OR REPLACE FUNCTION wilson_lower(ups integer, downs integer)
RETURNS double precision LANGUAGE sql IMMUTABLE AS $$
  WITH v AS (
    SELECT ups::double precision AS u,
           downs::double precision AS d,
           (ups + downs)::double precision AS n,
           1.96::double precision AS z
  )
  SELECT CASE WHEN n = 0 THEN 0::double precision ELSE
    ((u / n) + z*z/(2*n) - z * sqrt(((u/n) * (1 - u/n) + z*z/(4*n)) / n))
      / (1 + z*z/n)
  END
  FROM v;
$$;
```

### 3.3 Hot Rank Time-Decay Function
```sql
CREATE OR REPLACE FUNCTION hot_rank(score integer, created_at timestamptz)
RETURNS double precision LANGUAGE sql IMMUTABLE AS $$
  SELECT (CASE WHEN score > 0 THEN 1 WHEN score < 0 THEN -1 ELSE 0 END)
         * log(10, GREATEST(abs(score), 1)::numeric)::double precision
         + (extract(epoch FROM created_at) / 45000.0);
$$;
```

---

## 4. Server Actions Specifications

All mutations in Anivio execute via Server Actions. Every action validates authorization and arguments via Zod, returning a typed discriminated union (`ActionResult<T>`):

| Action Name | Input Arguments | Authorization | Database Effects | Error Codes |
|---|---|---|---|---|
| `publishPost` | FormData with expectedUser, slug, title, document, optional edit ID, spoiler and uploads | Signed-in member with matching account, link age and edit checks | Writes post and tags, finalizes new attachments and revalidates. PostgreSQL generates search vectors. | Inline validation, access or rate limit error |
| `createComment` | `{ postId: uuid, parentId?: uuid, content: string, isSpoiler: boolean }` | Signed in, post published, depth <= 8 | Calls `add_comment()`, increments `posts.comment_count`, enqueues score job and notification. | `RateLimited`, `DepthExceeded`, `ParentMissing`, `Unauthenticated` |
| `vote` | `{ targetType: 'post' \| 'comment', targetId: uuid, value: 1 \| -1 }` | Signed in, voter is NOT author of target | Upserts row in `post_votes` or `comment_votes`. Enqueues `recomputeScore` job. | `Forbidden`, `TargetMissing`, `RateLimited`, `Unauthenticated` |
| `createCommunity` | `{ slug: string, name: string, description: string }` | Signed in, account age >= 3 days, max 2/wk | Inserts `communities`, creates owner row in `community_members`, writes `audit_log`. | `SlugTaken`, `RateLimited`, `ValidationFailed`, `Unauthenticated` |
| `changeMembership` | Expected viewer, community ID, desired membership | Current signed-in viewer must match | Lock actor and community. Insert once or delete only a member row. Recount memberships in the transaction. | Rejected or failed requests roll back the optimistic UI. |
| `changeRole` | Expected viewer, community ID, username and destination role | Community owner | Change an existing member to moderator or the reverse. Record successful changes in `audit_log` in the same transaction. | A missing member or invalid permission returns a generic no-change message. |
| `upsertWatchlistEntry` | `{ malId: number, status: 'watching' \| 'completed' \| 'dropped' \| 'planned', score?: number, episodesWatched?: number }` | Signed in, `malId` resolvable in metadata | Upserts row in `watchlists`. Validates `episodesWatched` <= total cached episodes. | `InvalidProgress`, `UnknownAnime`, `Unauthenticated` |
| `reportTarget` | `{ targetType: 'post' \| 'comment', targetId: uuid, reason: string, note?: string }` | Signed in, reporter is NOT author of target | Inserts `reports`. If >= 3 unique valid reports, sets target `status = 'filtered'` and alerts mod. | `AlreadyReported`, `RateLimited`, `Unauthenticated` |
| `resolveReport` | `{ reportId: uuid, decision: 'approve' \| 'remove' \| 'dismiss', reason: string }` | Community moderator OR Admin | Updates report state, modifies target status, writes immutable `moderation_actions` row. | `Forbidden`, `AlreadyResolved`, `Unauthenticated` |
| `deleteAccount` | `{ confirmation: string }` | Active session owner | Anonymizes user row, deletes sessions/accounts, retains authored posts with deleted marker. | `ConfirmationMismatch`, `Unauthenticated` |

---

## 5. Route Handlers & API Endpoints

| Route Path | Method | Purpose | Cache Policy | Rate Limit |
|---|---|---|---|---|
| `/api/search/anime` | `GET` | Debounced anime search for navbar & editor combobox | 1 hour per query string in Redis | 30 requests / min per IP |
| `/api/hover/anime/[id]` | `GET` | Lightweight payload for inline tag hover cards | 24 hours in Redis & edge | 120 requests / min per IP |
| `/api/feed` | `GET` | Keyset-paginated post feed for infinite scroll | Dynamic (no cache for signed-in; 60s for anon) | 60 requests / min per IP |
| `/api/comments` | `GET` | Subtree fetch for deep "continue this thread" branches | None (always live query) | 60 requests / min per IP |
| `/api/upload/sign` | `POST` | Authorizes & returns presigned Cloudflare R2 upload URL | None (private, signed) | 10 uploads / hour per user |
| `/api/health` | `GET` | Database, Redis, and Metadata provider availability probe | None | Unrestricted (monitoring only) |
| `/api/cron/daily` | `POST` | Scheduled daily maintenance: season refresh, score sync, orphan sweep | None | Protected via `Authorization: Bearer <CRON_SECRET>` |

---

## 6. External Metadata Adapter Contract

### 6.1 TypeScript Adapter Interface
```typescript
export type AnimeSummary = {
  malId: number;
  title: string;
  titleEnglish: string | null;
  images: { small: string; medium: string; large: string };
  score: number | null;
  episodes: number | null;
  status: 'airing' | 'finished' | 'upcoming' | 'unknown';
  genres: string[];
  year: number | null;
  synopsis: string | null;
  isDegraded?: boolean;
  snapshotAgeHours?: number;
};

export interface MetadataProvider {
  name: string;
  searchAnime(query: string, page: number): Promise<Page<AnimeSummary>>;
  getSeason(season: string, year: number, page: number): Promise<Page<AnimeSummary>>;
  getTop(page: number): Promise<Page<AnimeSummary>>;
  getAnime(malId: number): Promise<AnimeSummary>;
  getEpisodes(malId: number, page: number): Promise<Page<EpisodeSummary>>;
  getCharacters(malId: number, page: number): Promise<Page<CharacterSummary>>;
}
```

### 6.2 The Six Mandatory Adapter Wrapping Rules (LOCKED)
1. **Timeout & Retries**: 5-second socket timeout; max 2 retries with exponential backoff and randomized jitter.
2. **Rate Limit Handling**: Strictly honor upstream `Retry-After` headers on HTTP 429. Cache 404 responses negatively for 10 minutes.
3. **Token bucket**. Cache hits consume no provider tokens. Before every attempt, including retries and episode pages, one Lua operation checks the shared cooldown and takes a token from a bucket with capacity two and refill rate two per second. Only token exhaustion waits 510 ms for one more attempt. A longer active cooldown wins over a shorter 429 response.
4. **Concurrent reads**. Catalogue requests share an in-process promise and a per-key Redis lock with a 40-second safety expiry. The owner rechecks Redis and releases the lock by comparing its UUID atomically. Other callers return dated snapshots or poll briefly for a cache fill. Episode reads share one promise per show within each process.
5. **Snapshot Persistence**: Automatically write an upsert row to `provider_snapshots` before returning. If outbound network fails, immediately serve the latest snapshot with `DegradedNotice`.
6. **Error Isolation**: Never throw raw network or provider errors across the module boundary. Return a typed `Result<T, ProviderError>` object.

---

## 7. Caching & Revalidation Matrix

An initial Redis read error skips further Redis work for that key. Serve a fresh PostgreSQL snapshot, a dated stale snapshot or an explicit unavailable state. Legacy episode rows use the oldest fetch time on that page. An unavailable anime search returns HTTP 503 and an empty array for autocomplete compatibility. A successful search with no matches returns HTTP 200.

Catalogue keys encode the collection, optional page number and normalized genre, status and order parameters. Default season keys stay compatible with the daily job. Search text occupies one encoded path segment. Top Anime uses `/anime?order_by=rank&sort=asc` because Tenrai's top endpoint can return tied scores out of rank order. Keep the provider's order and rank field. Use `last_visible_page`, then `has_next_page`, then the raw row count before SFW exclusions to determine navigation.

| Data Layer | Cache Strategy | Duration | Invalidation Mechanism |
|---|---|---|---|
| Season, top and show detail | Redis and PostgreSQL snapshots | 24 hours | On access. Daily job reads the current season |
| Anime search results | Redis and PostgreSQL snapshots | 1 hour | Empty search results expire in 5 minutes |
| Inline Tag Hover Payload | Route Handler + Redis | 24 Hours | Time-based |
| Episode lists | Redis and per-page PostgreSQL snapshots plus normalized `episodes` rows | 24 hours, 10 minutes for empty pages | On access by MAL ID and episode page |
| Post Body & Metadata | Next.js Server Component Cache | 60 Seconds | Tagged invalidation on post edit, removal, or report |
| Comment Tree | Direct Database Query (GiST index) | **NEVER** | Always live query (<400ms server budget) |
| User Profile | Framework Cache | 60 Seconds | Tagged invalidation on username or avatar update |
| Watchlists & Settings | Direct Database Query (owner only) | **NEVER** | Personal user state must never be cached across users |


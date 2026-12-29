# Anivio team handover — M8 hardening

**Branch** [feat/m8-reader-performance](https://github.com/Dhruv-Patel-2007/Anivio/tree/feat/m8-reader-performance) · **Base** [M4 integration, PR #5](https://github.com/Dhruv-Patel-2007/Anivio/pull/5)

Anivio connects anime discovery, personal tracking and discussion. The core journeys work locally. This branch includes Rohit’s follow-up work since PR #5. Production launch approval is still open.

## What to demo

1. Open Discover, filter a season and open a show. Check episode navigation and the artwork fallback.
2. Use a local test account, join Anime and create a post. Type @ to insert a show, preview the post and publish it.
3. In a second browser profile, reveal a spoiler, open the anime preview, save the show and update episode progress. Check that the first profile cannot see the second profile’s watchlist.
4. Return to the conversation. Try a nested reply, vote and follow a continuation link.

## Implementation status

| Area | What works | Verification boundary |
| --- | --- | --- |
| M0–M1 · Foundation | Next.js App Router, strict TypeScript, responsive Ice theme, reusable poster grid, keyboard search and navigation | Development fixtures support work without hosted credentials. |
| M2 · Accounts | Google and Discord sign-in, onboarding, private watchlists, settings, session expiry, deletion and anonymization | Development account isolation tested. Hosted callback URLs need separate verification. |
| M3 · Discovery | Seasonal browsing, rankings, filters, provider cache and snapshot fallback, show information and paged episodes | Tested missing art, unknown episode totals and simulated outages. Confirm provider permissions before launch. |
| M4 · Communities | Creation rules, membership and roles, directory filters, ranked feeds, post editor, draft recovery, mentions, spoilers, editing, locking and pinning | Attachment validation and cleanup tested locally. Live R2 upload and deletion remain deferred. |
| M5–M6 · Discussion and tracking | Nested comments, voting, protected spoilers, private progress and ratings, inline anime previews and episode discussions | Tests cover depth eight, ninth-level rejection, deleted parents and 1,000-comment discussions. |
| M7–M8 · Safety and operations | Reporting, moderation controls, search, notifications, daily cleanup, health checks, monitoring and recovery tests | Development Sentry receipt confirmed. Disposable cleanup and snapshot restore passed. Hosted jobs, alerts and encrypted restore remain unverified. |
| M9 · Launch | Demo seed, CI checks and release guidance | No production launch, recovery sign-off or beta invitation campaign. |

## What changed after PR #5

- Verified daily cleanup twice on synthetic data. Expired records disappeared and active data survived. Restored an independent database snapshot and verified thread continuity, spoiler masking and watchlist ownership.
- Fixed compact menu dismissal and keyboard focus. Composer formatting controls wrap at small widths and expose their state. Checked Chrome at 200% zoom.
- Capped discussion previews at 50 rows per visible level. The wide test thread now opens with its root and 50 replies. The continuation starts at the next unseen reply. Tests verify the full ordered set of 999 replies.
- Made signed-out pages lighter. Added an optional local Node server to combine overlapping anonymous Feed and thread reads. Requests carrying cookies, authentication, query parameters or mutations use the normal path.
- Made the first Discover poster titles available in the initial HTML, simplified the wordmark and avoided starting WebGL on narrow or reduced-motion screens.

## Current evidence and limitations

- 74 unit and integration tests and 25 Chrome journeys passed. Strict TypeScript and the release build passed. The shared route estimate was 145,524 compressed bytes.
- With 200 anonymous readers for 30 seconds and a separate local load process, the optional Node listener completed 50,014 requests with zero errors. Thread p95 was 162 ms and Feed p95 was 172 ms. With the client and server sharing one process, thread p95 reached 399 ms, just inside the 400 ms limit.
- Standard Next.js measured 6,213 ms thread p95 in the separate-process comparison. The Node change is opt-in through `pnpm start:readers` after a configured build. Vercel does not run it. Do not treat local results as hosted capacity.
- Throttled mobile Chrome measured Discover LCP of 2.248, 1.688 and 1.616 seconds with external artwork blocked. Feed measured 2.736 seconds. Real artwork, physical devices and hosted traffic still need testing.
- Tests used disposable local data. No hosted services were provisioned or production migrations run for this work.

## How to work safely

Use a fresh checkout of the linked feature branch with Node 22 and the project’s pnpm version. Start without environment files or inherited service credentials. Run `pnpm install --frozen-lockfile`, then `pnpm dev`. Open [localhost](http://localhost:3000) and choose **Try a local account**. Demo data lives in memory and resets on restart.

Run `pnpm check` and `pnpm test`. Before running `pnpm e2e`, stop other servers on port 3000. Use a disposable checkout because the browser tests create and delete records. Never put credentials, screenshots of keys, session cookies or database exports in a handover.

## What remains and suggested ownership

| Suggested owner | Next work | Done when |
| --- | --- | --- |
| Backend and infrastructure | Validate the intended hosting path, compare signed-in and anonymous load, capture server traces and repeat on isolated PostgreSQL within budget | 200-reader thread p95 below 400 ms, zero errors and no cross-account data leakage on the intended deployment |
| Frontend and accessibility | Repeat mobile testing with real permitted artwork, a screen reader and a physical touch device | Discover LCP below 2.5 seconds, CLS below 0.1, keyboard and spoken flows usable |
| Integration and QA | Exercise staged OAuth, roles, notifications, moderation, upload ownership and recovery | Record evidence for each release gate, including encrypted restore, rollback and scheduled maintenance |

Keep paid services and live media provisioning deferred. Complete policy and provider reviews before any public beta. Agree on ownership together before editing shared files.

See [performance evidence](docs/DEVELOPMENT.md#m8-reader-hardening), [operations](docs/OPERATIONS.md), [Rohit’s implementation notes](ROHIT_CONTEXT.md) and the [remaining checklist](ROHIT_NEXT_TASKS.md).

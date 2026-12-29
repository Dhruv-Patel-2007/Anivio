# Anivio team handover · Rohit · M8

See the [shareable project brief](TEAM_HANDOVER.md) for current implementation and release gaps. The M4 record below describes the earlier merge.

**Merged into main** — [PR #5](https://github.com/Dhruv-Patel-2007/Anivio/pull/5) landed at `e5479e0`. See the [integration record](docs/DEVELOPMENT.md#m4-branch-integration).

Anivio connects seasonal anime discovery, private watchlists and community discussions. The demo should let someone find a show in a post, save it without leaving the conversation and resume tracking it later.

**Integration checks** — TypeScript, formatting, 68 Vitest tests and 23 Chrome journeys passed with no hosted credentials. CI passed, including PostgreSQL concurrency. Live R2 remains deferred.

## What I implemented and verified

| Stage | Work | How to check it |
|---|---|---|
| M2 · Accounts and fixes | Fixed Discord callback validation, duplicate replies and notifications, deleted-profile and private-watchlist 404s, and the explanation of the 72-hour community creation rule. | Local Google and Discord accounts had separate sessions and lists. Sign-out, expiry and account anonymization were exercised on development data. |
| M3.4–3.5 · Discovery | Added coordinated cache fills, provider cooldowns, snapshot recovery, global rank handling and filters applied before pagination. | Browse the season archive or Top. Check that page changes keep the filters and rank gaps survive filtering. |
| M3.6–3.8 · Episodes and resilience | Built on Dhruv’s episode pagination with on-demand numbered pages, missing artwork handling, unknown episode totals and progress validation. Added outage screens, lazy poster loading, keyboard search and larger touch targets. | Test the 100/101 episode boundary. The [development record](docs/DEVELOPMENT.md#m37-outage-and-recovery-verification) explains the outage simulations. |
| M4.1 · Development setup | Initialized an isolated Neon development database with three migrations, eight communities, eight owner memberships and 30 tagged posts. | Verified the seed after reconnecting, then checked Google sign-in and Anime membership. No new M4 schema migration was needed. |
| M4.2 · Creation | Added field-specific errors, draft preservation and owner assignment. Require a 72-hour-old account and allow two creations in a rolling seven-day window. | Try an existing slug, correct it and resubmit. The name and description should survive. |
| M4.3 · Membership | Added reversible Join and Leave controls, count reconciliation, owner-managed moderator roles and scoped moderation checks. | A moderator in one community cannot moderate another. Only ordinary members can leave directly. A failed join restores the prior state. |
| M4.4 · Directory | Added responsive cards, case-insensitive name, slug and description search, All, Joined and Discover filters, three sorts, unified search and 12-result pages. | Search for `c/manga`. Join from Discover, check Joined, leave, then reload. A second account should retain its own list. |
| M4.5 · Discussion feeds | Added scoped Previous and Next links, pin-first Hot, New and Best ordering, and server-side spoiler protection. | Switch sort on both feeds, reload and check the selected link. Reveal and hide a protected post. |
| M4.6 · Composer | Added structured anime mentions, formatted preview, draft recovery and server-side account checks. | Insert a tag with Enter, reload, preview and publish. Check a second account and another community in the same tab. |

The repository history also credits Dhruv for account settings, discovery refinements and earlier pagination work. See [his handover](CONTEXT2.md) for that history and [the shared guide](CONTEXT.md) for the full application map.

Before integration, M4.7 passed 46 Vitest checks and strict TypeScript. Temporary dev-m4 tables verified attachment ownership, expiry, orphan protection and retries with simulated object deletion. The transaction rolled back. Follow the [private R2 setup](docs/OPERATIONS.md#m47-private-development-bucket) for the remaining live checks.

### M4 commit map

| Work | App | Tests | Docs |
|---|---|---|---|
| Creation and setup | `67a9064` | `7d46af6` | `8bc37c2` |
| Membership and roles | `cd4de77` | `a614ce1` | `f441ca0` |
| Directory and search | `bca63f4` | `c1c18f3` | `49c76a5` |
| Discussion feeds | `7af1480` | `7157a39` | [Verification](docs/DEVELOPMENT.md#m45-discussion-feeds) |
| Post composer | `e999959` | `68de0ff` | [Verification](docs/DEVELOPMENT.md#m46-post-composer) |
| Media handling | `d3d2b4c` | `402c1bc` | [Verification](docs/DEVELOPMENT.md#m47-media-verification-in-progress) |

## Reproduce the latest checks

Use a clean copy of the M4 branch with Node.js 22 and pnpm 12.16.1. Keep private environment files out of the checkout and ensure the shell has no inherited database or service credentials. The development preview uses disposable PGlite data and provides **Try a local account**. Restarting the server resets that data.

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm test
pnpm dev
```

Open [Communities](http://localhost:3000/communities). Use two browser profiles for isolation checks. Before running browser tests, stop your preview and make sure port 3000 is free. Playwright can reuse an existing server and its tests create and delete data. Use a disposable checkout only.

```sh
pnpm exec playwright test --workers=1 --timeout=240000
```

**M4.6 results** — Strict TypeScript, 43 Vitest tests and 17 Chrome journeys passed. The build and bundle check passed at 145,288 estimated gzip bytes. Two-account publishing tests passed on dev-m4 using temporary tables and rollback. All three sorts returned 30 global and five Anime posts on dev-m4. Temporary feed fixtures rolled back. The browser suite used a credential-free preview. Read-only M4 directory checks found eight communities, one joined and seven discoverable for the test account. Temporary database role tests rolled back. The two populated directory views passed the selected automated accessibility checks. These results cover local development. Hosted verification is still open.

## What remains

| Stage | Next deliverable and acceptance check |
|---|---|
| M4.7 · Media (deferred) | Configure an isolated R2 bucket. Test signed uploads, file and alt-text rejection, ownership, publishing and abandoned upload cleanup. |
| M8 · Daily maintenance | Development Sentry delivery is confirmed. [Isolated cleanup](docs/DEVELOPMENT.md#isolated-daily-maintenance) passed twice. Hosted scheduling remains pending. |
| M8 · Accessibility | [Compact navigation and composer fixes](docs/DEVELOPMENT.md#m8-accessibility-and-responsive-layout) verified in Chrome. Screen-reader and touch-device checks remain open. |
| M5–M6 · Discussion and tracking | [Local 1,000-comment tests](docs/DEVELOPMENT.md#m8-thread-performance-and-recovery) and snapshot recovery passed functional checks. The [optional Node listener](docs/DEVELOPMENT.md#m8-reader-hardening) met the local target in the separate-process test. Hosted performance remains open. Follow up on concurrency and episode creation. Verify mobile anime previews and private progress across accounts. |
| M7–M8 · Safety and hardening | Verify report thresholds, moderation visibility, limits, notifications, hosted scheduling and staging monitoring. Finish staging OAuth, provider rights and fallback decisions, manual accessibility, performance and policy checks. |
| M9 · Beta | Verify backup restoration and rollback, configure hosting and domain, review starter content and run the planned 50-person beta. |

**Release risk** — Discover and Feed exceeded the 2.5-second LCP target in local development. Measure again on staging under mobile 4G conditions. Live R2, hosted OAuth and production recovery remain unverified.

## Where to start coding

- Feed rendering and pagination live in `src/app/[[...path]]/page.tsx`. Search for `const posts` and `activeSort`. Ranking and vote updates are in [actions.ts](src/modules/actions.ts). Coordinate edits to these shared files.
- [Directory queries](src/modules/directory.ts), [directory UI](src/components/CommunityDirectory.tsx), [membership rules](src/modules/membership.ts) and [creation rules](src/modules/community.ts) cover M4.2–4.4.
- [Feed query](src/modules/feed.ts), [pagination cases](src/test/feedCases.ts) and [browser coverage](e2e/feed.spec.ts) document M4.5.
- [Composer](src/components/Editor.tsx), [post storage](src/modules/composer.ts), [database cases](src/test/composerCases.ts) and [browser coverage](e2e/composer.spec.ts) document M4.6.
- Suggested split for the next session: one teammate checks feed ordering and database queries, another checks mobile cards and accessibility, and the third writes cross-account tests. Agree on file ownership before editing.

Never send credentials, OAuth downloads, cookies or database exports with this handover. Keep development and production separate. See [the configuration guide](CONTEXT.md#8-configuration-and-external-services) and [the milestone record](docs/DEVELOPMENT.md#m4-community-verification) for details.

import { threadPageSize, threadQuery } from "@/modules/thread";
import { feedPage, feedSort, sorts, type FeedScope } from "@/modules/feed";
import { positive, pageOf, MAX_INTEGER } from "@/modules/metadata/episodes";
import { episodePage } from "@/modules/metadata";
import { Suspense } from "react";
import Loading from "@/components/Loading";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { viewer } from "@/auth";
import { q, demo, Row } from "@/lib/db";
import {
  browse,
  genreOptions,
  statusOptions,
  PAGE_SIZE,
} from "@/modules/metadata/browse";
import { catalog, Show, seasonOptions } from "@/modules/metadata";
import { act } from "@/modules/actions";
import { canCreateCommunity } from "@/modules/community";
import { canEditPost, isUuid } from "@/modules/controls";
import { CreateCommunity } from "@/components/CreateCommunity";
import {
  CommunityDirectory,
  SearchTabs,
} from "@/components/CommunityDirectory";
import { Membership, ModeratorForm } from "@/components/Membership";
import Pixel from "@/components/Pixel";
import Sky from "@/components/Sky";
import {
  SearchBox,
  MobileMenu,
  ReplyButton,
  Watch,
  Tag,
  Spoiler,
  Filters,
  Poster,
} from "@/components/Interactive";
import {
  Compass,
  MessagesSquare,
  Users,
  Bookmark,
  User,
  Star,
  CalendarDays,
  ArrowUpRight,
  Menu,
  Bell,
  SlidersHorizontal,
} from "lucide-react";
import { Document } from "@/components/Document";
import { isEnabled } from "@/modules/media";
import Editor from "@/components/LazyEditor";
export const dynamic = "force-dynamic";
type Params = {
  params: Promise<{ path?: string[] }>;
  searchParams: Promise<Record<string, string>>;
};
const pageTitles: Record<string, string> = {
  feed: "Discussions",
  communities: "Communities",
  top: "Top anime",
  season: "Season archive",
  search: "Search",
  notifications: "Notifications",
  me: "Settings",
  mod: "Moderation",
  auth: "Sign in",
  problem: "Action unavailable",
  about: "About",
  guidelines: "Guidelines",
  privacy: "Privacy",
  terms: "Terms",
};
export async function generateMetadata({ params }: Params) {
  const path = (await params).path || [];
  let title: string | undefined;
  if (path[0] === "anime" && positive(Number(path[1]))) {
    const show = (await catalog("show/" + Number(path[1]))).items[0]?.title;
    title =
      show && path[2] === "episodes" && positive(Number(path[3]))
        ? `${show} · Episode ${path[3]}`
        : show;
  } else if (path[0] === "c") {
    title =
      path[1] === "create"
        ? "Create community"
        : path[2] === "submit"
          ? "Write post"
          : path[2] === "p"
            ? "Discussion"
            : path[1]
              ? "c/" + path[1]
              : "Communities";
  } else if (path[0] === "u" && path[1]) {
    title = path[2] === "watchlist" ? "My watchlist" : "@" + path[1];
  } else if (path[0]) {
    title =
      path[0] === "mod" && path[1] === "log"
        ? "Moderation history"
        : (pageTitles[path[0]] ?? path[0]);
  }
  const canonical = new URL(
    "/" + path.map(encodeURIComponent).join("/"),
    (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(
      /\/+$/,
      "",
    ),
  ).href;
  return {
    title: title ? title + " · Anivio" : "Anivio · Discover anime",
    alternates: { canonical },
    openGraph: { title: title || "Anivio", url: canonical },
    robots: {
      index:
        ![
          "auth",
          "mod",
          "me",
          "search",
          "notifications",
          "problem",
          "watchlist",
        ].includes(path[0]) &&
        path[2] !== "watchlist" &&
        path[2] !== "submit",
    },
  };
}
const policies: Record<string, string> = {
  about:
    "Anivio connects seasonal anime, private tracking and community discussions. Anime information via Tenrai and MyAnimeList.",
  guidelines:
    "Keep discussions safe for work. Respect other fans, label spoilers and report harassment or spam.",
  privacy:
    "Your profile and discussions are public. Your watchlist is private. We store account and session details to sign you in. Posters load from external providers.",
  terms:
    "Share only content you have permission to publish. Follow community rules. Moderators may remove material that breaks these rules.",
};
export default async function Page(props: Params) {
  // Send Discover and Feed content in the first HTML so mobile LCP does not wait
  // for the poster loading skeleton swap. Resolve route guards before HTTP 200.
  const path = (await props.params).path || [];
  if (
    path.length === 0 ||
    ["feed", "u", "anime", "mod"].includes(path[0] ?? "") ||
    (path[0] === "c" && ["submit", "p"].includes(path[2] ?? ""))
  )
    return PageContent(props);
  return (
    <Suspense fallback={<Loading />}>
      <PageContent {...props} />
    </Suspense>
  );
}

async function PageContent({ params, searchParams }: Params) {
  const path = (await params).path || [],
    [section = "", key = "", sub = "", detail = ""] = path,
    url = "/" + path.join("/"),
    s = Object.fromEntries(
      Object.entries(await searchParams).filter(
        ([, v]) => typeof v === "string",
      ),
    );
  const me = await viewer(),
    uid = me?.id,
    jar = await cookies(),
    prefSortRaw = jar.get("pref_sort")?.value,
    prefSort = feedSort(prefSortRaw),
    prefView = jar.get("pref_view")?.value === "grid" ? "grid" : "list",
    profile = me?.username
      ? "/u/" + me.username
      : "/auth/signin?back=" +
        encodeURIComponent(section === "auth" ? "/" : url),
    list = me?.username
      ? profile + "/watchlist"
      : "/auth/signin?back=/watchlist";
  if (me && !me.username && url !== "/auth/onboarding")
    redirect("/auth/onboarding?back=" + encodeURIComponent(url));
  if (section === "watchlist") redirect(list);
  const back = /^\/(?![\/\\])[^\\\s]*$/.test(s.back) ? s.back : "/";
  const directory =
    section === "communities" ||
    (section === "search" && s.tab === "Communities");
  const needsCommunities =
    !directory &&
    (uid || section === "feed" || (section === "c" && sub !== "p"));
  const [counts, watch, communities] = await Promise.all([
    uid
      ? q(
          "select count(*)::int n from notifications n join visible_posts p on p.id=n.post_id where n.recipient=$1 and not seen",
          uid,
        )
      : [],
    uid && !directory
      ? q(
          "select mal_id,status,episodes_watched,score from watchlists where user_id=$1",
          uid,
        )
      : [],
    needsCommunities
      ? q(
          "select c.*,m.role from communities c left join community_members m on m.community_id=c.id and m.user_id=$1 order by member_count desc,name",
          uid || null,
        )
      : [],
  ]);
  const unread = counts[0]?.n ?? 0;
  const byId = new Map(watch.map((w) => [w.mal_id, w]));
  const entry = (a: Pick<Show, "id">) => byId.get(a.id);
  const nav = [
    ["/", "Discover", Compass],
    ["/feed", "Feed", MessagesSquare],
    ["/communities", "Communities", Users],
    ["/top", "Top Anime", Star],
  ] as const;
  const mod = (c?: Row) =>
    me?.role === "admin" || ["moderator", "owner"].includes(c?.role ?? "");
  const membership = (c: Row) => (
    <Membership
      key={c.id}
      viewer={uid ?? null}
      community={c.id}
      name={c.name}
      role={c.role}
      count={c.member_count}
      back={url}
    />
  );
  const hidden = (op: string, id = "", kind = "post") => (
    <>
      <input type="hidden" name="op" value={op} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="kind" value={kind} />
      <input
        type="hidden"
        name="back"
        value={section === "auth" ? back : url}
      />
    </>
  );
  const button = (op: string, label: string, id = "", kind = "post") => (
    <form action={act}>
      {hidden(op, id, kind)}
      <button>{label}</button>
    </form>
  );
  const artwork = ({ title, image }: Show) => ({ title, image });
  const tracking = ({ id, title, episodes }: Show) => ({ id, title, episodes });
  const card = (a: Show, index: number) => (
    <article key={a.id}>
      <a href={"/anime/" + a.id}>
        <div className="art">
          <Poster show={artwork(a)} priority={index < 2} />
          <span className="score">
            <Star size={14} fill="currentColor" />
            {a.score?.toFixed(2) || "—"}
          </span>
        </div>
        <h3>{a.title}</h3>
      </a>
      <small>
        {a.format || "Anime"} · {a.episodes || "TBA"} ep · {a.genres[0]}
      </small>
      <Watch show={tracking(a)} entry={entry(a)} compact />
    </article>
  );
  const options = (items: string[]) =>
    items.map((x) => <option key={x}>{x}</option>);
  const link = (changes: Record<string, string>) =>
    url + "?" + new URLSearchParams({ ...s, ...changes });
  const actions = (r: Row, kind = "post") =>
    !uid ? (
      <span>
        {r.score} {r.score === 1 ? "point" : "points"}
      </span>
    ) : r.author_id === uid ? (
      button("remove", "Delete", r.id, kind)
    ) : (
      <>
        <form action={act}>
          {hidden("vote", r.id, kind)}
          <button name="value" value="1" aria-label="Upvote">
            ↑
          </button>{" "}
          {r.score}{" "}
          <button name="value" value="-1" aria-label="Downvote">
            ↓
          </button>
        </form>
        <details>
          <summary>Report</summary>
          <form action={act}>
            {hidden("report", r.id, kind)}
            <select name="title" aria-label="Reason">
              {options([
                "spam",
                "harassment",
                "spoilers",
                "off_topic",
                "illegal",
              ])}
            </select>
            <button>Send report</button>
          </form>
        </details>
      </>
    );
  const activeSort = feedSort(s.sort, prefSort);
  const posts = async (scope: FeedScope) => {
    const community =
      scope.kind === "community"
        ? communities.find((x) => x.id === scope.id)
        : undefined;
    const seasonPending =
      scope.kind === "all" || scope.kind === "community"
        ? catalog("season/now").catch(() => null)
        : null;
    const { rows, previous, next, restart } = await feedPage(
      q,
      scope,
      activeSort,
      s,
    );
    function pageLink(boundary: Record<string, string> = {}) {
      const params = new URLSearchParams(s);
      params.delete("after");
      params.delete("before");
      params.set("sort", activeSort);
      for (const [key, value] of Object.entries(boundary))
        params.set(key, value);
      return url + "?" + params;
    }
    if (!rows.length)
      return community ? (
        <p>
          No discussions in c/{community.slug} yet.{" "}
          {community.role ? (
            <a href={"/c/" + community.slug + "/submit"}>
              Start the first discussion →
            </a>
          ) : (
            <a href="/communities">Explore communities →</a>
          )}
        </p>
      ) : (
        <p>
          No discussions yet. <a href="/communities">Explore communities →</a>
        </p>
      );
    const ids = Array.from(
      new Set(rows.flatMap((p) => (p.is_spoiler ? [] : p.tags || []))),
    );
    const shows = ids.length
      ? [...((await (seasonPending ?? catalog("season/now")))?.items ?? [])]
      : [];
    const missing = ids.filter((id) => !shows.some((a) => a.id === id));
    if (missing.length) {
      const snapshots = await q(
        "select distinct on (obj->>'id') obj from provider_snapshots,jsonb_array_elements(payload->'items') obj where obj->>'id' in (select jsonb_array_elements_text($1::text::jsonb)) order by obj->>'id',fetched_at desc",
        JSON.stringify(missing),
      );
      shows.push(...snapshots.map((r) => r.obj));
    }
    const preview = (a: Show) => ({
      id: a.id,
      title: a.title,
      image: a.image,
      score: a.score ?? null,
      episodes: a.episodes ?? null,
      genres: Array.isArray(a.genres) ? a.genres : [],
      synopsis: a.synopsis,
    });
    const cards = rows.map((p) => {
      const dest = "/c/" + p.slug + "/p/" + p.id,
        c = communities.find((x) => x.id === p.community_id);
      const tags = shows.filter((a) => p.tags?.includes(a.id)).map(preview);
      return (
        <section className="panel" key={p.id}>
          <small>
            <a href={"/c/" + p.slug}>c/{p.slug}</a> ·{" "}
            <a href={"/u/" + p.username}>{p.username}</a> ·{" "}
            {new Date(p.created_at).toLocaleDateString("en-GB")}{" "}
            {p.pinned && " · Pinned"} {p.locked && " · Locked"}
          </small>
          <h2>
            <a href={dest}>{p.title}</a>
          </h2>
          {p.is_spoiler ? (
            <Spoiler kind="post" id={p.id} />
          ) : (
            <>
              <div className="copy">
                <Document
                  block={
                    dest === url && p.content?.type
                      ? p.content
                      : {
                          type: "text",
                          text: dest === url ? p.content_text : p.content_text,
                        }
                  }
                  render={(text) =>
                    text.split(/(@\[\d+\])/).map((t: string, i: number) => {
                      const a = tags.find((x) => "@[" + x.id + "]" === t);
                      return a ? <Tag key={i} show={a} entry={entry(a)} /> : t;
                    })
                  }
                />
              </div>
              {tags
                .filter((a) => !p.content_text.includes("@[" + a.id + "]"))
                .map((a) => (
                  <Tag key={a.id} show={a} entry={entry(a)} />
                ))}
            </>
          )}
          {p.media?.map((m: Row) => (
            <img
              loading="lazy"
              decoding="async"
              style={{ maxWidth: "100%", height: "auto" }}
              key={m.id}
              width={m.width}
              height={m.height}
              alt={m.alt_text}
              src={
                process.env.R2_PUBLIC_URL
                  ? process.env.R2_PUBLIC_URL.replace(/\/+$/, "") +
                    "/" +
                    m.storage_key
                  : "/api/media?id=" + m.id
              }
            />
          ))}
          <div className="line">
            {actions(p)}
            <a href={dest}>{p.comment_count} replies</a>
            {(mod(c) || c?.role) && canEditPost(p, uid, mod(c)) && (
              <a href={"/c/" + p.slug + "/submit?edit=" + p.id}>Edit</a>
            )}
            {mod(c) && (
              <>
                {button("lock", p.locked ? "Unlock" : "Lock", p.id)}
                {button("pin", p.pinned ? "Unpin" : "Pin", p.id)}
              </>
            )}
          </div>
        </section>
      );
    });
    return (
      <>
        {restart && (
          <p role="status">
            That page link is outdated — showing the latest discussions.
          </p>
        )}
        {cards}
        {(previous || next) && (
          <nav className="line" aria-label="Discussion pages">
            {previous && (
              <a rel="prev" href={pageLink({ before: previous })}>
                ← Previous discussions
              </a>
            )}
            {next && (
              <a rel="next" href={pageLink({ after: next })}>
                Next discussions →
              </a>
            )}
          </nav>
        )}
      </>
    );
  };
  const reply = (id: string, parent = "") => (
    <form className="stack" action={act}>
      {hidden("comment", id)}
      <input type="hidden" name="parent" value={parent} />
      <textarea
        name="body"
        aria-label="Reply text"
        placeholder="Share your thoughts…"
        required
        maxLength={10000}
      />
      <div className="line">
        <label>
          <input type="checkbox" name="spoiler" /> Spoiler
        </label>
        <ReplyButton />
      </div>
    </form>
  );
  async function thread(id: string) {
    if (!isUuid(id)) notFound();
    const [raw] = await q(
      `select c.slug,v.id as visible,v.locked from posts p
       join communities c on c.id=p.community_id
       left join visible_posts v on v.id=p.id where p.id=$1`,
      id,
    );
    if (!raw || (section === "c" && raw.slug !== key)) notFound();
    const canReply = uid && raw.visible && !raw.locked;
    let branch = isUuid(s.branch || "") ? s.branch : null;
    if (branch) {
      const [found] = await q(
        "select 1 from comments where id=$1 and post_id=$2",
        branch,
        id,
      );
      if (!found) branch = null;
    }
    const offset = Math.min(
      100000,
      Math.max(0, Math.trunc(Number(s.start) || 0)),
    );
    const rows = await q(threadQuery, id, branch, offset);
    const children = new Map<string | null, Row[]>();
    for (const r of rows) {
      if (!children.has(r.parent_id)) children.set(r.parent_id, []);
      children.get(r.parent_id)!.push(r);
    }
    function tree(parent: string | null): React.ReactNode {
      return (
        <ul>
          {children.get(parent)?.map((r) => (
            <li key={r.id}>
              <details open>
                <summary>{r.username || "[deleted]"}</summary>
                {r.username && (
                  <>
                    {r.is_spoiler ? (
                      <Spoiler id={r.id} kind="comment" />
                    ) : (
                      <p>{r.body}</p>
                    )}
                    <div className="line">
                      {actions(r, "comment")}
                      {r.depth < 8 && canReply && (
                        <details>
                          <summary>Reply</summary>
                          {reply(id, r.id)}
                        </details>
                      )}
                    </div>
                  </>
                )}
                {children.has(r.id) && tree(r.id)}
                {r.deeper && (
                  <a
                    className="row"
                    href={link({
                      branch: r.id,
                      start: String(children.get(r.id)?.length ?? 0),
                    })}
                  >
                    Continue this thread →
                  </a>
                )}
              </details>
            </li>
          ))}
        </ul>
      );
    }
    return (
      <div className="reading">
        {raw.visible ? await posts({ kind: "post", id }) : <p>[Removed]</p>}
        {canReply && reply(id)}
        {raw.visible && !uid && (
          <p>
            <a
              href={
                "/auth/signin?back=" +
                encodeURIComponent(branch || offset ? link({}) : url)
              }
            >
              Sign in to{" "}
              {raw.locked ? "vote or report" : "reply, vote or report"}
            </a>
          </p>
        )}
        <h2>Conversation</h2>
        {branch && <a href={url}>← Full discussion</a>}
        {tree(branch)}
        {rows[0]?.more && (
          <a href={link({ start: String(offset + threadPageSize) })}>
            More replies →
          </a>
        )}
      </div>
    );
  }
  async function Discussions({ showId }: { showId?: number }) {
    return posts(showId ? { kind: "anime", id: showId } : { kind: "trending" });
  }
  async function render() {
    if (section === "auth") {
      if (key === "onboarding" && me?.username) redirect(back);
      if (key === "signin" && me) redirect(back);
      return (
        <section className="reading panel">
          <h1>{me ? "Choose a username" : "Welcome to Anivio"}</h1>
          {me ? (
            <form action={act}>
              {hidden("onboard")}
              <input
                name="title"
                required
                pattern="[a-zA-Z0-9_\-]{3,24}"
                placeholder="Username"
              />
              <button>Continue</button>
            </form>
          ) : demo ? (
            <>
              <p>
                Local preview · Temporary account, reset when the development
                server stops.
              </p>
              {button("login", "Try a local account")}
            </>
          ) : (
            <>
              {button("login", "Continue with Google", "google")}
              {button("login", "Continue with Discord", "discord")}
            </>
          )}
        </section>
      );
    }
    if (section === "problem")
      return (
        <>
          <h1>Couldn’t complete this action</h1>
          <p>Check your inputs, account permissions and activity limits.</p>
          <a href={back}>Go back</a>
        </>
      );
    if (section === "anime") {
      const inThread = sub === "episodes";
      const n = Number(detail);
      if (
        !positive(Number(key)) ||
        String(Number(key)) !== key ||
        path.length !== (inThread ? 4 : 2) ||
        (inThread && (!positive(n) || String(n) !== detail))
      )
        notFound();
      const { items, source, notice, state } = await catalog(
          "show/" + Number(key),
        ),
        a = items[0];
      if (!a && state === "unavailable")
        return (
          <>
            <h1>Show unavailable</h1>
            <p role="status">{notice}</p>
            <a href={url}>Retry</a>
          </>
        );
      if (!a || a.id !== Number(key)) notFound();
      const total = positive(a.episodes) ? a.episodes : null;
      if (inThread && total && n > total) notFound();
      const requested = Number(s.episodePage);
      const page = inThread
        ? pageOf(n)
        : positive(requested) && requested <= pageOf(MAX_INTEGER)
          ? requested
          : 1;
      const base = "/anime/" + a.id;
      const listUrl = (p: number) => base + "?episodePage=" + p + "#episodes";
      const threadUrl = (i: number) => base + "/episodes/" + i;
      if (!inThread && total && page > pageOf(total))
        redirect(listUrl(pageOf(total)));
      const {
        rows,
        lastPage,
        hasNext,
        notice: episodeNotice,
        state: episodeState,
      } = await episodePage(a, page);
      if (!inThread && lastPage && page > lastPage) redirect(listUrl(lastPage));
      if (inThread) {
        const index = rows.findIndex((r) => r.episode_number === n);
        if (index < 0) {
          if (episodeNotice)
            return (
              <>
                <h1>Episode data unavailable</h1>
                <p>{episodeNotice}</p>
                <a href={url}>Retry</a> · <a href={base}>Back to show</a>
              </>
            );
          notFound();
        }
        // Across an unknown-length page boundary the next recorded number
        // may not be consecutive. Resolve just the adjacent page at the edge.
        let previous: number | undefined = rows[index - 1]?.episode_number;
        let next: number | undefined = rows[index + 1]?.episode_number;
        if (!previous && page > 1)
          previous = total
            ? n - 1
            : (await episodePage(a, page - 1)).rows.at(-1)?.episode_number;
        if (!next && hasNext)
          next = total
            ? n + 1
            : (await episodePage(a, page + 1)).rows[0]?.episode_number;
        const [t] = await q(
          "select post_id from episode_threads where mal_id=$1 and episode_number=$2",
          a.id,
          Number(detail),
        );
        return (
          <>
            <h1>
              {a.title} · Episode {detail}
            </h1>
            {rows[index].title && <p>{rows[index].title}</p>}
            {(notice || episodeNotice) && (
              <p role="status">
                {episodeNotice || notice} <a href={url}>Retry</a>
              </p>
            )}
            <div
              className="line pagination"
              role="navigation"
              aria-label="Episode navigation"
            >
              <a href={base}>Back to show</a>
              {previous && (
                <a rel="prev" href={threadUrl(previous)}>
                  ← Previous episode
                </a>
              )}
              <a href={listUrl(page)}>All episodes</a>
              {next && (
                <a rel="next" href={threadUrl(next)}>
                  Next episode →
                </a>
              )}
            </div>
            <Watch show={tracking(a)} entry={entry(a)} />
            {t ? (
              await thread(t.post_id)
            ) : (
              <form action={act}>
                {hidden("episode", key)}
                <input type="hidden" name="n" value={detail} />
                <button>Start episode discussion</button>
              </form>
            )}
          </>
        );
      }
      return (
        <div className="detail">
          <aside>
            <Poster show={artwork(a)} priority />
            <p>
              {[a.studio, [a.season, a.year].filter(Boolean).join(" ")]
                .filter(Boolean)
                .join(" · ") || "Studio and season unavailable"}
            </p>
            <a href={"https://myanimelist.net/anime/" + a.id}>
              {source} / MyAnimeList ↗
            </a>
          </aside>
          <div>
            <h1>{a.title}</h1>
            {notice && (
              <p role="status">
                {notice} {state && <a href={listUrl(page)}>Retry</a>}
              </p>
            )}
            {a.original && a.original !== a.title && <p>{a.original}</p>}
            <p>
              ★ {a.score ?? "Unrated"} · {a.format || "Anime"} · {a.status} ·{" "}
              {total
                ? total + " episode" + (total === 1 ? "" : "s")
                : "Episode total unknown"}
            </p>
            <Watch show={tracking(a)} entry={entry(a)} />{" "}
            {entry(a)?.score && (
              <small>My rating · {entry(a)?.score}/10 </small>
            )}
            <a href="#discussion">Discuss ↓</a>
            <h2>Overview</h2>
            <small>{a.genres.join(" · ")}</small>
            <p>{a.synopsis || "Read the full synopsis on MyAnimeList."}</p>
            <details
              id="episodes"
              open={!!s.episodePage || !!entry(a) || !!episodeState}
            >
              <summary>Episodes</summary>
              {episodeNotice && (
                <p role="status">
                  Episode list · {episodeNotice}{" "}
                  <a href={listUrl(page)}>Retry episodes</a>
                </p>
              )}
              {!rows.length && !episodeNotice && (
                <p>No episode details are available yet.</p>
              )}
              {(page > 1 || hasNext) && (
                <div
                  className="line pagination"
                  role="navigation"
                  aria-label="Episode pages"
                >
                  {page > 2 && <a href={listUrl(1)}>First</a>}
                  {page > 1 && <a href={listUrl(page - 1)}>← Previous page</a>}
                  <span>
                    Page {page}
                    {lastPage ? " of " + lastPage : ""}
                  </span>
                  {hasNext && <a href={listUrl(page + 1)}>Next page →</a>}
                  {lastPage && lastPage > page + 1 && (
                    <a href={listUrl(lastPage)}>Last</a>
                  )}
                </div>
              )}
              {rows.map(({ episode_number: i, title }) => (
                <a className="row" href={threadUrl(i)} key={i}>
                  Episode {i}
                  {title ? " · " + title : ""}{" "}
                  {i <= (entry(a)?.episodes_watched ?? 0) && (
                    <small>Watched</small>
                  )}{" "}
                  <ArrowUpRight />
                </a>
              ))}
            </details>
            <h2 id="discussion">Community discussions</h2>
            <Suspense fallback={<p role="status">Loading discussions…</p>}>
              <Discussions showId={a.id} />
            </Suspense>
          </div>
        </div>
      );
    }
    if (directory)
      return (
        <CommunityDirectory
          params={s}
          search={section === "search"}
          viewer={uid ?? null}
        />
      );
    if (section === "c" && key === "create") {
      if (!me) redirect("/auth/signin?back=/c/create");
      if (!canCreateCommunity(me.created_at)) {
        const anime = communities.find((group) => group.slug === "anime");
        return (
          <section className="reading stack">
            <h1>Create community</h1>
            <p>
              You can create a community once your account is three days old.
            </p>
            <p>You can join existing communities and publish posts now.</p>
            {anime?.role && (
              <a href="/c/anime/submit">Create a post in c/anime</a>
            )}
            <a href="/communities">Browse communities</a>
          </section>
        );
      }
      return <CreateCommunity />;
    }
    if (section === "feed" || section === "c") {
      if (section === "c" && sub === "p") return thread(detail);
      const c = communities.find((x) => x.slug === key);
      if (section === "c" && !c) notFound();
      if (c && sub === "submit") {
        if (!uid) redirect("/auth/signin?back=" + encodeURIComponent(url));
        if (!c.role && !(s.edit && mod(c))) notFound();
        if (s.edit && !isUuid(s.edit)) notFound();
        const [p] = s.edit
          ? await q(
              "select * from visible_posts where id=$1 and community_id=$2",
              s.edit,
              c.id,
            )
          : [];
        if (s.edit && (!p || !canEditPost(p, uid, mod(c)))) notFound();
        const [latest] = p
          ? [p]
          : await q(
              "select id from posts where author_id=$1 and community_id=$2 order by created_at desc,id desc limit 1",
              uid,
              c.id,
            );
        const draftVersion = p
          ? new Date(p.edited_at || p.created_at).toISOString()
          : String(latest?.id || "none");
        return (
          <Editor
            key={uid + ":" + key + ":" + (p?.id || "new") + ":" + draftVersion}
            version={draftVersion}
            viewer={uid}
            slug={key}
            community={c.name}
            edit={p?.id || ""}
            initial={p?.content?.type ? p.content : undefined}
            initialText={p?.content_text || ""}
            initialTitle={p?.title || ""}
            initialSpoiler={!!p?.is_spoiler}
            uploads={isEnabled() && !p}
            shows={(await catalog("season/now")).items.map(({ id, title }) => ({
              id,
              title,
            }))}
          />
        );
      }
      return (
        <div className="columns">
          <div>
            <h1>{c?.name || "Discussions"}</h1>
            <nav aria-label="Feed sort" className="line">
              {sorts.map((t) => (
                <a
                  key={t}
                  href={"?sort=" + t}
                  aria-current={activeSort === t ? "page" : undefined}
                  className={activeSort === t ? "active" : ""}
                >
                  {t}
                </a>
              ))}
            </nav>
            <small>
              {activeSort === "Hot"
                ? "Recent activity ranked by votes and post age."
                : activeSort === "Best"
                  ? "Highest approval, weighted by vote count."
                  : "Most recently published first."}{" "}
              Pinned posts appear first.
            </small>
            {await posts(c ? { kind: "community", id: c.id } : { kind: "all" })}
          </div>
          <aside>
            {c && (
              <>
                <p>{c.description}</p>
                {membership(c)}
                {c.role && <a href={url + "/submit"}>Create post →</a>}
                {c.role === "owner" && (
                  <ModeratorForm viewer={uid} community={c.id} />
                )}
              </>
            )}
            <h2>Communities</h2>
            {communities.map((x) => (
              <a className="row" key={x.id} href={"/c/" + x.slug}>
                c/{x.slug}
              </a>
            ))}
          </aside>
        </div>
      );
    }
    if (section === "u") {
      const [u] = await q(
        "select id,username,karma,created_at from users where username=$1 and not is_deleted",
        key,
      );
      if (!u) notFound();
      if (sub === "watchlist") {
        if (u.id !== uid) notFound();
        const activeView = s.view || prefView;
        const shows = await Promise.all(
          watch
            .filter((w) => !s.status || w.status === s.status)
            .map(
              async (w): Promise<Show> =>
                (await catalog("show/" + w.mal_id)).items[0] ?? {
                  id: w.mal_id,
                  title: "Anime #" + w.mal_id + " (details unavailable)",
                  original: "",
                  image: "",
                  score: null,
                  episodes: null,
                  status: "Unavailable",
                  genres: [],
                  popularity: 0,
                },
            ),
        );
        return (
          <>
            <h1>My watchlist</h1>
            <form className="line">
              <input type="hidden" name="view" value={activeView} />
              <input name="q" placeholder="Filter titles" defaultValue={s.q} />
              <select name="status" defaultValue={s.status}>
                <option value="">All</option>
                {options(["watching", "planned", "completed", "dropped"])}
              </select>
              <button>Filter</button>
              <a href={link({ view: activeView === "grid" ? "list" : "grid" })}>
                Switch view
              </a>
            </form>
            {!watch.length && <a href="/">Discover a show to save →</a>}
            <div className={activeView === "grid" ? "grid" : ""}>
              {shows
                .filter((a) =>
                  a?.title.toLowerCase().includes((s.q || "").toLowerCase()),
                )
                .map((a, index) =>
                  activeView === "grid" ? (
                    card(a, index)
                  ) : (
                    <div className="row media-row" key={a.id}>
                      <Poster
                        show={artwork(a)}
                        priority={index < 2}
                        width={56}
                      />
                      <a href={"/anime/" + a.id}>
                        {a.title} · {entry(a)?.score || "—"}/10
                      </a>
                      <Watch show={tracking(a)} entry={entry(a)} />
                    </div>
                  ),
                )}
            </div>
          </>
        );
      }
      return (
        <>
          <h1>{u.username}</h1>
          <small>
            {u.karma} karma · Since {new Date(u.created_at).toDateString()}
          </small>
          {uid === u.id && (
            <div className="line">
              <a href={list}>Watchlist</a>
              <a href="/me/settings">Settings</a>
              {communities.some(mod) && <a href="/mod">Moderation</a>}
            </div>
          )}
          <h2>Posts</h2>
          {await posts({ kind: "author", id: u.id })}
          <h2>Comments</h2>
          {await comments("c.author_id=$1", u.id)}
        </>
      );
    }
    if (section === "me" && me) {
      const [[accountInfo], providers, [sessionCount]] = await Promise.all([
        q("select email,karma from users where id=$1", uid),
        q(
          'select provider from accounts where "userId"=$1 order by provider',
          uid,
        ),
        q(
          'select count(*)::int n from sessions where "userId"=$1 and expires>now()',
          uid,
        ),
      ]);
      const joinedCount = communities.filter((c) => c.role).length;
      return (
        <div className="reading">
          <h1>Settings · {me.username}</h1>
          <section className="panel">
            <h2>Account information</h2>
            <p className="copy">
              <small>
                Only visible to you. Private details stay off your public
                profile.
              </small>
            </p>
            <div className="row">
              <span>Username</span>
              <a href={"/u/" + me.username}>@{me.username} →</a>
            </div>
            {accountInfo?.email && (
              <div className="row">
                <span>Email (private)</span>
                <span>{accountInfo.email}</span>
              </div>
            )}
            <div className="row">
              <span>Role</span>
              <span>{me.role}</span>
            </div>
            <div className="row">
              <span>Karma</span>
              <span>{accountInfo?.karma ?? 0}</span>
            </div>
            <div className="row">
              <span>Member since</span>
              <span>{new Date(me.created_at).toLocaleDateString("en-GB")}</span>
            </div>
            <div className="row">
              <span>Sign-in method</span>
              <span>
                {providers.length
                  ? providers
                      .map(
                        (p) =>
                          String(p.provider).charAt(0).toUpperCase() +
                          String(p.provider).slice(1),
                      )
                      .join(", ")
                  : demo
                    ? "Local preview account"
                    : "None linked"}
              </span>
            </div>
            <div className="row">
              <span>Active sessions</span>
              <span>{sessionCount?.n ?? 0}</span>
            </div>
            <div className="row">
              <span>Saved shows</span>
              <a href={list}>{watch.length} in watchlist →</a>
            </div>
            <div className="row">
              <span>Joined communities</span>
              <a href="/communities?scope=joined">{joinedCount} joined →</a>
            </div>
          </section>
          <section className="panel">
            <h2>Preferences</h2>
            {s.saved === "1" && (
              <p role="status">
                <small>Preferences saved.</small>
              </p>
            )}
            <form
              key={prefSort + ":" + prefView}
              className="stack"
              action={act}
            >
              {hidden("preferences")}
              <label>
                Default feed sort
                <select name="sort" defaultValue={prefSort}>
                  {options(["Hot", "New", "Best"])}
                </select>
              </label>
              <label>
                Default watchlist view
                <select name="view" defaultValue={prefView}>
                  <option value="list">List</option>
                  <option value="grid">Grid</option>
                </select>
              </label>
              <button className="primary">Save preferences</button>
            </form>
          </section>
          <section className="panel">
            <h2>Session</h2>
            {button("logout", "Sign out")}
            <h2>Delete account</h2>
            <p>
              <small>
                Permanently deletes your sessions, linked providers, watchlist,
                and notifications, and removes your authored posts and comments.
              </small>
            </p>
            <form className="line" action={act}>
              {hidden("delete")}
              <input
                name="title"
                aria-label="Type DELETE MY ACCOUNT"
                placeholder="DELETE MY ACCOUNT"
              />
              <button>Delete permanently</button>
            </form>
          </section>
        </div>
      );
    }
    if (section === "notifications" && uid) {
      const offset = Math.min(
        100000,
        Math.max(0, Math.trunc(Number(s.start) || 0)),
      );
      const fetched = await q(
        "select n.*,slug from notifications n join visible_posts p on p.id=n.post_id where recipient=$1 order by n.created_at desc, n.id desc limit 51 offset $2",
        uid,
        offset,
      );
      const items = fetched.slice(0, 50);
      return (
        <>
          <h1>Notifications</h1>
          {items.length > 0 && button("read", "Mark all read")}
          {!items.length && <p>No notifications yet.</p>}
          {items.map((n) => (
            <a
              className="row"
              key={n.id}
              href={"/c/" + n.slug + "/p/" + n.post_id}
            >
              {n.seen ? "" : "● "}
              {n.message}
            </a>
          ))}
          {fetched.length > 50 && (
            <a className="row" href={url + "?start=" + (offset + 50)}>
              Older notifications →
            </a>
          )}
        </>
      );
    }
    if (url === "/mod/log") {
      if (me?.role !== "admin") notFound();
      const offset = Math.min(
        100000,
        Math.max(0, Math.trunc(Number(s.start) || 0)),
      );
      const fetched = await q(
        "select a.id,a.action,a.metadata,a.created_at,u.username from audit_log a left join users u on u.id=a.actor_id order by a.created_at desc, a.id desc limit 51 offset $1",
        offset,
      );
      const events = fetched.slice(0, 50);
      return (
        <>
          <h1>Moderation history</h1>
          {!events.length && <p>No moderation events yet.</p>}
          {events.map((item) => (
            <p key={item.id}>
              {new Date(item.created_at).toISOString()} ·{" "}
              {item.username || "[deleted]"} · {item.action} ·{" "}
              {item.metadata?.id}
            </p>
          ))}
          {fetched.length > 50 && (
            <a className="row" href={url + "?start=" + (offset + 50)}>
              Older events →
            </a>
          )}
        </>
      );
    }
    if (section === "mod" && communities.some(mod)) {
      const offset = Math.min(
        100000,
        Math.max(0, Math.trunc(Number(s.start) || 0)),
      );
      const fetched = await q(
        "select r.*,p.id post_id,p.community_id,cm.slug,coalesce(c.content,p.title) body from reports r left join comments c on r.target_type='comment' and c.id=r.target_id join posts p on p.id=case when r.target_type='comment' then c.post_id else r.target_id end join communities cm on cm.id=p.community_id where r.state='open' and ($1::boolean or exists(select from community_members m where m.community_id=p.community_id and m.user_id=$2 and m.role in ('owner','moderator'))) order by r.created_at asc, r.id asc limit 51 offset $3",
        me?.role === "admin",
        uid,
        offset,
      );
      const reports = fetched.slice(0, 50);
      return (
        <>
          <h1>Reports</h1>
          {!reports.length && <p>No open reports.</p>}
          {reports.map((r) => (
            <section className="panel" key={r.id}>
              <p>
                {r.reason} · {r.body}
              </p>
              <div className="line">
                <a href={"/c/" + r.slug + "/p/" + r.post_id}>
                  View discussion →
                </a>
                {[
                  "resolve",
                  "remove",
                  ...(me?.role === "admin" ? ["ban"] : []),
                ].map((op) => (
                  <div key={op}>
                    {button(op, op, r.target_id, r.target_type)}
                  </div>
                ))}
              </div>
            </section>
          ))}
          {fetched.length > 50 && (
            <a className="row" href={url + "?start=" + (offset + 50)}>
              More reports →
            </a>
          )}
        </>
      );
    }
    if (Object.hasOwn(policies, section))
      return (
        <div className="reading">
          <h1>{section}</h1>
          <p>{policies[section]}</p>
        </div>
      );
    if (!["", "season", "top", "search"].includes(section)) notFound();
    const search = section === "search",
      top = section === "top";
    const {
      key: collection,
      query,
      season,
      page,
      genre,
      status,
      sort,
      href,
    } = browse(section, s);
    const otherTab = search && (s.tab === "Posts" || s.tab === "Comments");
    const data = otherTab ? undefined : await catalog(collection);
    if (data?.lastPage && page > data.lastPage) redirect(href(data.lastPage));
    const results = data?.items ?? [];
    const hasNext = data?.hasNext ?? results.length >= PAGE_SIZE;
    const seasons = seasonOptions();
    const validSeason = /^\d{4}-(winter|spring|summer|fall)$/.test(season);
    if (validSeason && !seasons.includes(season)) seasons.unshift(season);
    return (
      <>
        {!section ? (
          <div className="hero">
            <Sky />
            <h1 aria-label="Anivio">
              <Pixel text="ANIVIO" />
            </h1>
            <p>Discover anime. Join the conversation.</p>
            <SearchBox hero />
          </div>
        ) : (
          <h1>
            {top ? "Top anime" : search ? "Search results" : "Season archive"}
          </h1>
        )}
        {search && <SearchTabs query={query} active={s.tab || "Anime"} />}
        {search && s.tab === "Posts" ? (
          await posts({ kind: "search", query })
        ) : search && s.tab === "Comments" ? (
          await comments(
            "not c.is_spoiler and strpos(lower(c.content),lower($1))>0",
            query,
          )
        ) : (
          <>
            <div className="bar">
              <h2>
                {search ? query : top ? "Global ranking" : "Seasonal anime"}
              </h2>
              <Filters>
                {search && <input type="hidden" name="q" value={query} />}
                {!search && !top && (
                  <label>
                    <CalendarDays />
                    <select
                      name="season"
                      aria-label="Season"
                      defaultValue={season}
                    >
                      <option value="now">Current season</option>
                      {seasons.map((value) => {
                        const [y, t] = value.split("-");
                        return (
                          <option key={value} value={value}>
                            {t} {y}
                          </option>
                        );
                      })}
                    </select>
                  </label>
                )}
                <select name="genre" aria-label="Genre" defaultValue={genre}>
                  <option value="">All genres</option>
                  {options(genreOptions)}
                </select>
                <select name="status" aria-label="Status" defaultValue={status}>
                  <option value="">All statuses</option>
                  {options(statusOptions)}
                </select>
                {!top && (
                  <label>
                    <SlidersHorizontal />
                    <select name="sort" aria-label="Sort" defaultValue={sort}>
                      {options(["Popularity", "Score", "Title"])}
                    </select>
                  </label>
                )}
              </Filters>
            </div>
            {data?.state && (
              <div className="panel" role="status">
                <p>{data.notice}</p>
                <a className="primary" href={href(page)}>
                  Try again
                </a>
              </div>
            )}
            {!results.length && data?.state !== "unavailable" && (
              <p>
                {hasNext || page > 1
                  ? "No matching shows on this page."
                  : "No matching shows."}{" "}
                <a href={href(1, true)}>Clear filters</a>
              </p>
            )}
            {top ? (
              results.map((a, index) => (
                <div key={a.id} className="row media-row">
                  <span className="rank">
                    {a.rank ? "#" + a.rank : "Unranked"}
                  </span>
                  <Poster show={artwork(a)} priority={index < 2} width={56} />
                  <a href={"/anime/" + a.id}>
                    {a.title} · ★ {a.score ?? "—"}
                  </a>
                  <Watch show={tracking(a)} entry={entry(a)} />
                </div>
              ))
            ) : (
              <div className="grid">
                {results.map(card)}
                {!section && (
                  <div className="trends">
                    <div className="bar">
                      <h2>Trending discussions</h2>
                      <a href="/feed">View all →</a>
                    </div>
                    <Suspense
                      fallback={<p role="status">Loading discussions…</p>}
                    >
                      <Discussions />
                    </Suspense>
                  </div>
                )}
              </div>
            )}
            {(page > 1 || hasNext) && (
              <div
                className="line pagination"
                role="navigation"
                aria-label="Anime pages"
              >
                {page > 2 && <a href={href(1)}>First</a>}
                {page > 1 && (
                  <a rel="prev" href={href(page - 1)}>
                    ← Previous page
                  </a>
                )}
                <span aria-current="page">
                  Page {page}
                  {data?.lastPage ? " of " + data.lastPage : ""}
                </span>
                {hasNext && (
                  <a rel="next" href={href(page + 1)}>
                    Next page →
                  </a>
                )}
                {data?.lastPage && data.lastPage > page + 1 && (
                  <a href={href(data.lastPage)}>Last</a>
                )}
              </div>
            )}
            <p>
              {data?.state ? data.source : data?.notice || data?.source} ·{" "}
              <a href="https://myanimelist.net">MyAnimeList ↗</a>
            </p>
          </>
        )}
      </>
    );
  }
  async function comments(where: string, arg: string) {
    const offset = Math.min(
      100000,
      Math.max(0, Math.trunc(Number(s.commentStart) || 0)),
    );
    const fetched = await q(
      "select c.id,c.post_id,c.is_spoiler,c.created_at,p.slug,case when not c.is_spoiler then c.content end content from visible_comments c join visible_posts p on p.id=c.post_id where " +
        where +
        " order by c.created_at desc, c.id desc limit 51 offset $2",
      arg,
      offset,
    );
    const items = fetched.slice(0, 50);
    if (!items.length) return <p>No comments yet.</p>;
    return (
      <>
        {items.map((r) => (
          <a
            className="row"
            key={r.id}
            href={"/c/" + r.slug + "/p/" + r.post_id}
          >
            <span>
              <small>
                c/{r.slug} ·{" "}
                {new Date(r.created_at).toLocaleDateString("en-GB")}
              </small>
              <br />
              {r.is_spoiler ? "[Spoiler]" : r.content}
            </span>
          </a>
        ))}
        {fetched.length > 50 && (
          <a
            className="row"
            href={
              url +
              "?" +
              new URLSearchParams({
                ...s,
                commentStart: String(offset + 50),
              })
            }
          >
            Older comments →
          </a>
        )}
      </>
    );
  }
  return (
    <>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <header>
        <div>
          <a className="brand" href="/">
            <svg width="34" height="32" viewBox="0 0 34 32" fill="currentColor">
              <path d="M1 29 15 3h6L8 29zm12 0 10-19 10 19h-7l-3-6-3 6z" />
            </svg>
            Anivio
          </a>
          <nav aria-label="Primary">
            {nav.map(([href, label]) => (
              <a
                aria-current={url === href ? "page" : undefined}
                className={url === href ? "active" : ""}
                key={href}
                href={href}
              >
                {label}
              </a>
            ))}
          </nav>
          <div className="right">
            {section && <SearchBox />}
            <a aria-label="Watchlist" href={list}>
              <Bookmark />
            </a>
            {uid && (
              <a
                aria-label={
                  unread
                    ? "Notifications, " + unread + " unread"
                    : "Notifications"
                }
                href="/notifications"
              >
                <Bell />
                {unread > 0 && <small>{unread}</small>}
              </a>
            )}
            <a className="primary" href={profile}>
              {me?.username || "Sign in"}
            </a>
            <MobileMenu>
              <summary aria-label="Menu">
                <Menu />
              </summary>
              <div className="results">
                {[
                  ...nav,
                  ["/season", "Season archive"],
                  ["/search", "Search"],
                ].map(([h, l]) => (
                  <a
                    href={h}
                    key={h}
                    aria-current={url === h ? "page" : undefined}
                  >
                    {l}
                  </a>
                ))}
              </div>
            </MobileMenu>
          </div>
        </div>
      </header>
      <main id="main-content" tabIndex={-1}>
        {await render()}
      </main>
      <footer>
        <a href="https://tenrai.org">Data via Tenrai</a>
        <a href="https://myanimelist.net">MyAnimeList</a>
        {Object.keys(policies).map((k) => (
          <a key={k} href={"/" + k}>
            {k}
          </a>
        ))}
        <a href="/season">Season archive</a>
      </footer>
      <nav className="bottom" aria-label="Mobile">
        {(
          [
            ...nav.slice(0, 3),
            [list, "Watchlist", Bookmark],
            [profile, "Profile", User],
          ] as const
        ).map(([h, l, I]) => (
          <a href={h} key={l} aria-current={url === h ? "page" : undefined}>
            <I />
            {l}
          </a>
        ))}
      </nav>
    </>
  );
}

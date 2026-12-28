import { Suspense } from "react";
import {
  BookOpen,
  CalendarDays,
  Clapperboard,
  Compass,
  Film,
  Headphones,
  MessagesSquare,
  Plus,
  Search,
  Star,
  Users,
} from "lucide-react";
import { q } from "@/lib/db";
import {
  communityPage,
  directoryFilters,
  type DirectoryFilters,
} from "@/modules/directory";
import { Membership } from "./Membership";

const icons = new Map<string, typeof Users>([
  ["anime", Film],
  ["seasonal", CalendarDays],
  ["reviews", Star],
  ["animation", Clapperboard],
  ["recommendations", Compass],
  ["soundtracks", Headphones],
  ["manga", BookOpen],
  ["episodes", MessagesSquare],
]);

export function SearchTabs({
  query,
  active,
}: {
  query: string;
  active: string;
}) {
  return (
    <nav className="line search-tabs" aria-label="Search results">
      {["Anime", "Posts", "Communities", "Comments"].map((tab) => (
        <a
          key={tab}
          href={"/search?" + new URLSearchParams({ tab, q: query })}
          aria-current={active === tab ? "page" : undefined}
          className={active === tab ? "active" : ""}
        >
          {tab}
        </a>
      ))}
    </nav>
  );
}

export function CommunityDirectory({
  params,
  viewer,
  search,
}: {
  params: Record<string, string>;
  viewer: string | null;
  search: boolean;
}) {
  const filters = directoryFilters(params, search);
  const { href, scope, sort, path, query } = filters;
  return (
    <>
      <div className="bar directory-heading">
        <h1>{search ? "Search results" : "Communities"}</h1>
        <a href="/c/create" className="primary">
          <Plus aria-hidden />
          Create a community
        </a>
      </div>
      {search && <SearchTabs query={query} active="Communities" />}
      <form
        role="search"
        aria-label="Community directory"
        className="directory-controls"
        action={path}
      >
        {search && <input type="hidden" name="tab" value="Communities" />}
        {scope !== "all" && <input type="hidden" name="scope" value={scope} />}
        <label>
          <Search aria-hidden />
          <input
            type="search"
            name="q"
            aria-label="Search communities"
            placeholder="Search communities"
            defaultValue={query}
            maxLength={80}
          />
        </label>
        <select aria-label="Sort communities" name="sort" defaultValue={sort}>
          <option value="popular">Most popular</option>
          <option value="new">Newest first</option>
          <option value="name">Name A–Z</option>
        </select>
        <button>Search</button>
      </form>
      <nav className="line directory-scopes" aria-label="Community filters">
        {(
          [
            ["all", "All communities"],
            ["joined", "Joined"],
            ["discover", "Discover"],
          ] as const
        ).map(([value, label]) => (
          <a
            key={value}
            href={href({ scope: value, cursor: "" })}
            aria-current={scope === value ? "page" : undefined}
            className={scope === value ? "active" : ""}
          >
            {label}
          </a>
        ))}
        {(query || scope !== "all" || sort !== "popular" || filters.cursor) && (
          <a
            className="directory-reset"
            href={href({ scope: "all", sort: "popular", q: "", cursor: "" })}
          >
            Reset
          </a>
        )}
      </nav>
      <Suspense
        key={href()}
        fallback={<p role="status">Loading communities…</p>}
      >
        <DirectoryResults filters={filters} viewer={viewer} />
      </Suspense>
    </>
  );
}

async function DirectoryResults({
  filters,
  viewer,
}: {
  filters: DirectoryFilters;
  viewer: string | null;
}) {
  const { scope, query, href, cursor } = filters;
  if (!viewer && scope !== "all")
    return (
      <section className="panel">
        <h2>
          {scope === "joined" ? "Your communities" : "Find communities to join"}
        </h2>
        <p>Sign in to filter by your memberships.</p>
        <a
          className="primary"
          href={"/auth/signin?back=" + encodeURIComponent(href())}
        >
          Sign in
        </a>
      </section>
    );
  const result = await communityPage(q, viewer, filters).catch(() => null);
  if (!result)
    return (
      <div className="panel line" role="alert">
        Couldn’t load communities. <a href={href()}>Retry</a>
      </div>
    );
  const { items, prev, next } = result;
  if (!items.length)
    return (
      <section className="panel">
        <h2>
          {cursor
            ? "This page is empty"
            : query
              ? "No matching communities"
              : scope === "joined"
                ? "You haven’t joined any communities yet"
                : scope === "discover"
                  ? "No more communities to join"
                  : "No communities yet"}
        </h2>
        <div className="line">
          {cursor ? (
            <a href={href({ cursor: "" })}>Back to first page</a>
          ) : query ? (
            <a href={href({ q: "" })}>Clear search</a>
          ) : (
            <a href="/communities">Browse all communities</a>
          )}
        </div>
      </section>
    );
  return (
    <>
      <div className="directory-grid">
        {items.map((c) => {
          const Icon = icons.get(c.slug) ?? Users;
          return (
            <section key={c.id} className="panel community-card">
              <a href={"/c/" + c.slug}>
                <span className="community-icon">
                  <Icon aria-hidden />
                </span>
                <div>
                  <h2>{c.name}</h2>
                  <small>c/{c.slug}</small>
                </div>
              </a>
              <p>{c.description}</p>
              <Membership
                viewer={viewer}
                community={c.id}
                name={c.name}
                role={c.role}
                count={c.member_count}
                back={href()}
              />
            </section>
          );
        })}
      </div>
      {(prev || next) && (
        <nav className="line pagination" aria-label="Community pages">
          {prev && (
            <a rel="prev" href={prev}>
              ← Previous page
            </a>
          )}
          {next && (
            <a rel="next" href={next}>
              Next page →
            </a>
          )}
        </nav>
      )}
    </>
  );
}

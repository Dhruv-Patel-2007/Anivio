import type { Query } from "@/lib/db";

export const pageSize = 12;
export function directoryFilters(
  params: Record<string, string>,
  search = false,
) {
  const query = Array.from((params.q || "").replaceAll("\0", "").trim())
    .slice(0, 80)
    .join("");
  const scope =
    params.scope === "joined" || params.scope === "discover"
      ? params.scope
      : "all";
  const sort =
    params.sort === "new" || params.sort === "name" ? params.sort : "popular";
  const cursor = /^[a-z0-9-]{3,24}$/.test(params.cursor) ? params.cursor : "";
  const previous = !!cursor && params.direction === "previous";
  const path = search ? "/search" : "/communities";
  function href(
    changes: Partial<
      Record<"q" | "scope" | "sort" | "cursor" | "direction", string>
    > = {},
  ) {
    const values = {
      q: query,
      scope,
      sort,
      cursor,
      direction: previous ? "previous" : "",
      ...changes,
    };
    const url = new URLSearchParams();
    if (search) url.set("tab", "Communities");
    if (values.q) url.set("q", values.q);
    if (values.scope !== "all") url.set("scope", values.scope);
    if (values.sort !== "popular") url.set("sort", values.sort);
    if (values.cursor) {
      url.set("cursor", values.cursor);
      if (values.direction) url.set("direction", values.direction);
    }
    return path + (url.size ? "?" + url : "");
  }
  return { query, scope, sort, cursor, previous, path, search, href };
}

export type DirectoryFilters = ReturnType<typeof directoryFilters>;

export async function communityPage(
  run: Query,
  viewer: string | null,
  filters: DirectoryFilters,
) {
  const { query, scope, sort, previous, cursor } = filters;
  const field =
    sort === "name"
      ? "lower(name)"
      : sort === "new"
        ? "created_at"
        : "member_count";
  const ascending = (sort === "name") !== previous;
  const direction = ascending ? "asc" : "desc";
  const membership =
    scope === "joined"
      ? "m.user_id is not null"
      : scope === "discover"
        ? "m.user_id is null"
        : "true";
  // Slug is unique and breaks ties, including identical creation timestamps.
  const boundary = cursor
    ? `and (${field},c.slug::text) ${ascending ? ">" : "<"}
       (select ${field},slug::text from communities where slug=$3)`
    : "";
  const rows = await run(
    `
    select c.id,c.slug,c.name,left(c.description,240) as description,c.member_count,m.role
    from communities c left join community_members m on m.community_id=c.id and m.user_id=$1
    where ${membership} and (
      strpos(lower(c.name),lower($2))>0 or strpos(lower(c.slug::text),lower($2))>0
      or strpos(lower(c.description),lower($2))>0
    ) ${boundary}
    order by ${field} ${direction}, c.slug::text ${direction} limit ${pageSize + 1}`,
    viewer,
    query.replace(/^\/?c\//i, "").trim(),
    ...(cursor ? [cursor] : []),
  );
  const items = rows.slice(0, pageSize);
  if (previous) items.reverse();
  const more = rows.length > pageSize;
  return {
    items,
    prev:
      items.length && (previous ? more : !!cursor)
        ? filters.href({ cursor: items[0].slug, direction: "previous" })
        : null,
    next:
      items.length && (previous ? !!cursor : more)
        ? filters.href({ cursor: items[items.length - 1].slug, direction: "" })
        : null,
  };
}

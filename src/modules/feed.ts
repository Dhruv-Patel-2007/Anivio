import type { Query } from "@/lib/db";

export type FeedScope =
  | { kind: "all" | "trending" }
  | { kind: "community" | "author" | "post"; id: string }
  | { kind: "anime"; id: number }
  | { kind: "search"; query: string };

export const sorts = ["Hot", "New", "Best"] as const;
type Sort = (typeof sorts)[number];
export function feedSort(value?: string, preference?: string): Sort {
  return (
    sorts.find((t) => t === value) ??
    sorts.find((t) => t === preference) ??
    "Hot"
  );
}
const filters = {
  all: "true",
  trending: "true",
  community: "community_id=$1",
  author: "author_id=$1",
  post: "id=$1",
  anime:
    "id in (select post_id from post_tags where entity_id=$1) or linked_mal_id=$1",
  search:
    "not is_spoiler and (search @@ plainto_tsquery('english',$1) or title % $1)",
};
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
export async function feedPage(
  run: Query,
  scope: FeedScope,
  sort: Sort,
  params: { after?: string; before?: string } = {},
) {
  const single = scope.kind === "post";
  const limit = single ? 1 : scope.kind === "trending" ? 2 : 30;
  const backwards = limit === 30 && !!params.before;
  const cursor = limit === 30 ? params.before || params.after : undefined;
  const filter = filters[scope.kind];
  const args: (string | number)[] =
    "id" in scope ? [scope.id] : scope.kind === "search" ? [scope.query] : [];
  // Older seeds and episode threads have a zero rank until their first vote.
  const rank = scope.kind === "trending" ? "Hot" : sort;
  const keys = [
    "coalesce(pinned,false)",
    ...(rank === "New"
      ? []
      : [
          rank === "Best"
            ? "coalesce(wilson_lower,0)"
            : "coalesce(nullif(hot_rank,0),hot_rank(score,created_at))",
        ]),
    "created_at",
    "id",
  ];
  const order = keys.map((k) => k + (backwards ? " asc" : " desc")).join(",");
  const tuple = keys.join(",");
  // Recheck visibility and scope in the same statement as the page read.
  const boundary = cursor
    ? `and (${tuple}) ${backwards ? ">" : "<"} (select ${tuple} from visible_posts where (${filter}) and id=$${args.length + 1})`
    : "";
  if (cursor)
    args.push(
      uuid.test(cursor) ? cursor : "00000000-0000-0000-0000-000000000000",
    );
  const result = await run(
    `select p.id,p.community_id,p.author_id,p.slug,p.username,p.title,p.created_at,
    p.pinned,p.locked,p.score,p.comment_count,p.is_spoiler,
    case when not p.is_spoiler then ${single ? "p.content_text" : "left(p.content_text,300)"} end content_text,
    ${single ? "case when not p.is_spoiler then p.content end" : "null"} as content,
    case when not p.is_spoiler then (select json_agg(m) from post_media m where m.post_id=p.id) end media,
    case when not p.is_spoiler then (select json_agg(entity_id) from post_tags where post_id=p.id) end tags
    from visible_posts p where (${filter}) ${boundary} order by ${order} limit ${limit === 30 ? 31 : limit}`,
    ...args,
  );
  const more = result.length > limit;
  const rows = result.slice(0, limit);
  if (backwards) rows.reverse();
  return {
    rows,
    restart: !!cursor && !rows.length,
    previous: (backwards ? more : !!cursor) ? rows[0]?.id : undefined,
    next: (backwards ? !!cursor : more) ? rows.at(-1)?.id : undefined,
  };
}

import type { Query } from "@/lib/db";
import { isUuid } from "./controls";

export const feedPageSize = 30;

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
export function excerpt(text: string, max = 300): string {
  if (text.length <= max) return text;
  let cut = max;
  const slice = text.slice(0, cut);
  const partialTag = slice.match(/@\[\d*$/);
  if (partialTag) {
    const start = partialTag.index ?? 0;
    if (start > 0) {
      cut = start;
    } else {
      const closing = text.indexOf("]", cut);
      if (closing !== -1) cut = closing + 1;
    }
  }
  return text.slice(0, cut).trimEnd() + "…";
}

const filters = {
  all: "true",
  trending: "true",
  community: "community_id=$1",
  author: "author_id=$1",
  post: "id=$1",
  anime:
    "id in (select post_id from post_tags where entity_type='anime' and entity_id=$1) or linked_mal_id=$1",
  search:
    "not is_spoiler and (search @@ plainto_tsquery('english',$1) or title % $1)",
};
export async function feedPage(
  run: Query,
  scope: FeedScope,
  sort: Sort,
  params: { after?: string; before?: string } = {},
) {
  const single = scope.kind === "post";
  const paginated = !single && scope.kind !== "trending";
  const limit = single ? 1 : paginated ? feedPageSize : 2;
  const cursor = paginated ? params.before || params.after : undefined;
  const filter = filters[scope.kind];
  const args =
    "id" in scope ? [scope.id] : scope.kind === "search" ? [scope.query] : [];
  const rank = scope.kind === "trending" ? "Hot" : sort;
  // Some older seed posts have no stored hot score before the first vote.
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
  const tuple = keys.join(",");
  async function readPage(anchor?: string, previous = false) {
    const order = keys
      .map((key) => key + (previous ? " asc" : " desc"))
      .join(",");
    // Resolve the cursor in the same visible scope and query as the post rows.
    const boundary = anchor
      ? "and (" +
        tuple +
        ") " +
        (previous ? ">" : "<") +
        " (select " +
        tuple +
        " from visible_posts where (" +
        filter +
        ") and id=$" +
        (args.length + 1) +
        ")"
      : "";
    return run(
      `select p.id,p.community_id,p.author_id,p.slug,p.username,p.title,p.created_at,
      p.pinned,p.locked,p.score,p.comment_count,p.is_spoiler,p.status,
      case when not p.is_spoiler then ${single ? "p.content_text" : "left(p.content_text,320)"} end content_text,
      ${single ? "case when not p.is_spoiler then p.content end" : "null"} as content,
      case when not p.is_spoiler then (select json_agg(m) from post_media m where m.post_id=p.id) end media,
      case when not p.is_spoiler then (select json_agg(entity_id) from post_tags where post_id=p.id and entity_type='anime') end tags
      from visible_posts p where (${filter}) ${boundary} order by ${order} limit ${paginated ? limit + 1 : limit}`,
      ...args,
      ...(anchor ? [anchor] : []),
    );
  }
  let anchor = isUuid(cursor) ? cursor : undefined;
  let backwards = !!anchor && !!params.before;
  let result = await readPage(anchor, backwards);
  if (anchor && !result.length) {
    anchor = undefined;
    backwards = false;
    result = await readPage();
  }
  const more = result.length > limit;
  const rows = result.slice(0, limit);
  if (backwards) rows.reverse();
  if (!single) {
    for (const row of rows) {
      if (typeof row.content_text === "string")
        row.content_text = excerpt(row.content_text);
    }
  }
  return {
    rows,
    restart: !!cursor && !anchor,
    previous: (backwards ? more : !!anchor) ? rows[0]?.id : undefined,
    next: (backwards ? !!anchor : more) ? rows.at(-1)?.id : undefined,
  };
}

import type { Query, Row } from "@/lib/db";

export const feedPageSize = 30;
export const feedSorts = ["Hot", "New", "Best"] as const;
export type FeedSort = (typeof feedSorts)[number];

const uuidPattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

export function normalizeFeedSort(
  value?: string,
  fallback: FeedSort = "Hot",
): FeedSort {
  return value === "New" || value === "Best" || value === "Hot"
    ? value
    : fallback;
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

export async function feedPage(
  run: Query,
  {
    where = "true",
    args = [],
    sort = "Hot",
    after = "",
    limit = feedPageSize,
    paginate = limit === feedPageSize && where !== "id=$1",
  }: {
    where?: string;
    args?: unknown[];
    sort?: FeedSort;
    after?: string;
    limit?: number;
    paginate?: boolean;
  } = {},
): Promise<{ rows: Row[]; nextCursor: string | null; staleCursor: boolean }> {
  const order =
    sort === "New"
      ? "created_at"
      : sort === "Best"
        ? "wilson_lower"
        : "hot_rank";
  const candidate = paginate && uuidPattern.test(after) ? after : "";
  let cursor = "";
  let staleCursor = false;
  if (candidate) {
    const [exists] = await run(
      `select 1 from visible_posts p where (${where}) and p.id=$${args.length + 1}`,
      ...args,
      candidate,
    );
    if (exists) cursor = candidate;
    else staleCursor = true;
  }
  const tuple = `(p.pinned,p.${order},p.created_at,p.id)`;
  const boundary = cursor
    ? ` and ${tuple} < (select pinned,${order},created_at,id from visible_posts where id=$${args.length + 1})`
    : "";
  const fetched = await run(
    `select p.*, (select json_agg(m) from post_media m where m.post_id=p.id and not p.is_spoiler) media, (select json_agg(entity_id) from post_tags where post_id=p.id) tags from visible_posts p where (${where})${boundary} order by pinned desc,${order} desc,created_at desc,id desc limit ${paginate ? limit + 1 : limit}`,
    ...args,
    ...(cursor ? [cursor] : []),
  );
  const rows = fetched.slice(0, limit);
  const nextCursor =
    paginate && fetched.length > limit ? String(rows[limit - 1].id) : null;
  return { rows, nextCursor, staleCursor };
}

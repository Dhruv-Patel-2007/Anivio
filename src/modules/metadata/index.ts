import {
  episodeRows,
  episodeWindow,
  positive,
  pageOf,
  EPISODES_PER_PAGE,
  MAX_INTEGER,
  type Episode,
} from "./episodes";
import { parseKey, filterSample, PAGE_SIZE } from "./browse";
import sample from "./sample.json";
import { q, demo } from "@/lib/db";
import { allowProvider, pauseProvider, redis } from "@/lib/limits";
export { redis };
import { safeTitle, cachedNotice, cachedResult } from "./policy";
import { unstable_cache } from "next/cache";
import { cache } from "react";
export type Show = {
  id: number;
  title: string;
  original: string;
  image: string;
  score: number | null;
  rank?: number | null;
  episodes: number | null;
  status: string;
  genres: string[];
  studio?: string;
  format?: string;
  season?: string | null;
  year?: number | null;
  popularity: number;
  synopsis?: string;
};

const pending = new Map<string, Promise<Result>>();
type Result = {
  items: Show[];
  source: string;
  state?: "stale" | "unavailable";
  notice?: string;
  hasNext?: boolean;
  lastPage?: number;
  episodeRows?: Episode[];
};
const normalize = (x: any): Show => ({
  id: x.mal_id,
  title: x.title_english || x.title,
  original: x.title,
  image:
    [
      x.images?.webp?.large_image_url,
      x.images?.jpg?.large_image_url,
      x.images?.webp?.image_url,
      x.images?.jpg?.image_url,
    ].find((src) => typeof src === "string" && src.startsWith("https://")) ??
    "",
  score:
    typeof x.score === "number" && x.score > 0 && x.score <= 10
      ? x.score
      : null,
  rank: Number.isSafeInteger(x.rank) && x.rank > 0 ? x.rank : null,
  episodes: positive(x.episodes) ? x.episodes : null,
  status: x.status || "Status unknown",
  genres: Array.isArray(x.genres)
    ? x.genres.map((g: any) => g?.name).filter(Boolean)
    : [],
  studio: x.studios?.[0]?.name,
  format: x.type,
  season: x.season,
  year: x.year,
  popularity: x.members ?? 0,
  synopsis: x.synopsis?.slice(0, 480),
});
async function request(url: string) {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (!(await allowProvider())) throw Error("Provider throttled");
    try {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(5000),
        cache: "no-store",
      });
      if (res.status === 429) {
        await pauseProvider(res.headers.get("retry-after"));
        return res;
      }
      if (res.status < 500) return res;
    } catch {}
    if (attempt < 2)
      await new Promise((r) =>
        setTimeout(r, 200 * 2 ** attempt + Math.random() * 120),
      );
  }
  throw Error("Metadata unavailable");
}
export async function episodePage(show: Show, page: number) {
  if (!positive(show.id) || !positive(page) || page > pageOf(MAX_INTEGER))
    throw Error("Invalid episode page");
  const total = positive(show.episodes) ? show.episodes : null;
  const result =
    demo && process.env.LIVE_METADATA !== "true"
      ? undefined
      : await catalog("episodes/" + show.id + "/" + page);
  let rows = result?.episodeRows;
  let notice = result?.notice;
  let state = result?.state;
  if (!rows && result?.notice) {
    // Older snapshots predate per-page metadata. Keep those episodes readable.
    const start = (page - 1) * EPISODES_PER_PAGE;
    const saved = await q(
      "select episode_number,title,provider_fetched_at from episodes where mal_id=$1 and episode_number>$2 and episode_number<=$3 order by episode_number",
      show.id,
      start,
      Math.min(MAX_INTEGER, start + EPISODES_PER_PAGE),
    );
    if (saved.length) {
      rows = saved.map(({ episode_number, title }) => ({
        episode_number,
        title,
      }));
      const oldest = Math.min(
        ...saved.map((row) => new Date(row.provider_fetched_at).getTime()),
      );
      notice = cachedNotice(new Date(oldest));
      state = "stale";
    }
  }
  const lastPage = total ? pageOf(total) : result?.lastPage;
  return {
    rows: episodeWindow(total, page, rows ?? []),
    lastPage,
    hasNext: lastPage ? page < lastPage : !!result?.hasNext,
    notice,
    state,
  };
}
async function upstream(key: string) {
  const { kind, val, path, page } = parseKey(key);
  const url =
    (process.env.TENRAI_BASE_URL || "https://api.tenrai.org/v1") + "/" + path;
  const res = await request(url);
  if (res.status === 404 && kind !== "episodes") {
    await redis
      ?.set(key, { source: "Tenrai", items: [] }, { ex: 600 })
      .catch(() => null);
    return { source: "Tenrai", items: [], missing: true };
  }
  if (!res.ok) throw Error();
  const payload = await res.json();
  const data = payload.data;
  if (kind === "episodes") {
    const rows = episodeRows(data, page);
    const last = payload.pagination?.last_visible_page;
    const lastPage = positive(last) ? last : undefined;
    const hasNext = lastPage
      ? page < lastPage
      : !!payload.pagination?.has_next_page;
    if (!rows.length && hasNext) throw Error("Incomplete episode page");
    return {
      source: "Tenrai",
      items: [],
      episodeRows: rows,
      lastPage,
      hasNext,
    };
  }
  if (
    kind === "show"
      ? data?.mal_id !== Number(val) || !data.title || !data.rating
      : !Array.isArray(data)
  )
    throw Error("Invalid provider response");
  const rows = [data].flat();
  const last = payload.pagination?.last_visible_page;
  const lastPage = Number.isSafeInteger(last) && last > 0 ? last : undefined;
  const hasNext = lastPage
    ? page < lastPage
    : (payload.pagination?.has_next_page ?? rows.length >= PAGE_SIZE);
  return {
    source: "Tenrai",
    items: rows
      .filter((x) => safeTitle(x, kind === "show" ? Number(val) : undefined))
      .map(normalize),
    hasNext,
    lastPage,
  };
}
function lifetime(key: string, result: Result) {
  if (result.episodeRows?.length === 0) return 600;
  if (!key.startsWith("search/")) return 86400;
  return result.items.length ? 3600 : 300;
}
const unlock = `if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("DEL", KEYS[1])
end return 0`;

async function load(key: string): Promise<Result> {
  // A transport failure is different from a miss. Do not pay another timeout
  // for a refill or lock, or call the provider without its rate limiter.
  let redisFailed = false;
  const cached = await redis?.get<Result>(key).catch(() => {
    redisFailed = true;
    return null;
  });
  if (cached) return cached;
  const [old] = await q(
    "select * from provider_snapshots where cache_key=$1",
    key,
  );
  if (old) {
    const age = Math.max(0, Date.now() - new Date(old.fetched_at).getTime());
    const remaining = lifetime(key, old.payload) * 1000 - age;
    if (remaining > 0) {
      if (redisFailed) return old.payload;
      await redis
        ?.set(key, old.payload, { px: remaining, nx: true })
        .catch(() => null);
      return old.payload;
    }
    if (redisFailed) return cachedResult(old.payload, old.fetched_at);
  }
  if (!redisFailed && (!demo || process.env.LIVE_METADATA === "true")) {
    const lock = "fetch:" + key;
    const owner = crypto.randomUUID();
    let acquired = false;
    try {
      if (redis) {
        // A failed Redis command is not a competing reader. Fail closed.
        acquired = !!(await redis.set(lock, owner, { nx: true, ex: 40 }));
        if (!acquired && old) return cachedResult(old.payload, old.fetched_at);
        // A previous owner may have filled the cache during our SQL read.
        for (const delay of acquired
          ? [0]
          : [150, 300, 600, 1200, 1500, 1500]) {
          if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
          const hit = await redis.get<Result>(key);
          if (hit) return hit;
        }
        if (!acquired) throw Error("Busy");
      }
      const result = await upstream(key);
      if (result.missing) return result;
      if ("episodeRows" in result && result.episodeRows) {
        if (!result.episodeRows.length && old?.payload.episodeRows?.length)
          return cachedResult(old.payload, old.fetched_at);
        if (result.episodeRows.length)
          await q(
            "insert into episodes(mal_id,episode_number,title,aired_at) select $1,episode_number,title,aired_at from jsonb_to_recordset($2::text::jsonb) as ep(episode_number int,title text,aired_at timestamptz) on conflict(mal_id,episode_number) do update set title=excluded.title,aired_at=excluded.aired_at,provider_fetched_at=now()",
            Number(key.split("/")[1]),
            JSON.stringify(result.episodeRows),
          );
      }
      await q(
        "insert into provider_snapshots(cache_key,provider,payload) values($1,$2,$3::text::jsonb) on conflict(cache_key) do update set payload=excluded.payload,provider=excluded.provider,fetched_at=now()",
        key,
        result.source,
        JSON.stringify(result),
      );
      await redis
        ?.set(key, result, { ex: lifetime(key, result) })
        .catch(() => null);
      return result;
    } catch {
      if (old) return cachedResult(old.payload, old.fetched_at);
    } finally {
      if (acquired)
        await redis?.eval(unlock, [lock], [owner]).catch(() => null);
    }
  }
  if (!demo || key.startsWith("episodes/"))
    return {
      items: [],
      source: "Tenrai",
      state: "unavailable",
      notice: "Anime data temporarily unavailable. Try again shortly.",
    };
  const { kind, val, page, params } = parseKey(key);
  const items = sample.filter((x) =>
    kind === "search"
      ? (x.title + x.original)
          .toLowerCase()
          .includes(decodeURIComponent(val).toLowerCase())
      : kind === "show"
        ? x.id === Number(val)
        : kind === "top" || val === "now" || val === x.year + "-" + x.season,
  );
  const filtered = filterSample(items, params);
  const lastPage = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  return {
    source: "Tenrai",
    items: filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    lastPage,
    hasNext: page < lastPage,
    notice: "Fall 2026 seasonal sample · Tenrai / MyAnimeList",
  };
}
const SEASON_ORDER = ["fall", "summer", "spring", "winter"] as const;
export function seasonOptions(): string[] {
  if (demo && process.env.LIVE_METADATA !== "true") {
    return [
      ...new Set(
        sample
          .filter(
            (x) =>
              x.year &&
              x.season &&
              SEASON_ORDER.includes(x.season as (typeof SEASON_ORDER)[number]),
          )
          .map((x) => `${x.year}-${x.season}`),
      ),
    ].sort((a, b) => {
      const [ya, sa] = a.split("-");
      const [yb, sb] = b.split("-");
      if (ya !== yb) return Number(yb) - Number(ya);
      return (
        SEASON_ORDER.indexOf(sa as (typeof SEASON_ORDER)[number]) -
        SEASON_ORDER.indexOf(sb as (typeof SEASON_ORDER)[number])
      );
    });
  }
  const currentYear = new Date().getUTCFullYear();
  const years = Array.from({ length: 12 }, (_, i) => currentYear + 1 - i);
  return years.flatMap((y) => SEASON_ORDER.map((t) => `${y}-${t}`));
}
// Return degraded responses to this caller without caching them as successes.
class DegradedResult extends Error {
  constructor(readonly result: Result) {
    super("Metadata unavailable");
  }
}
// Metadata, body and discussion previews can read the same key sequentially.
// Share it within one render, including failures, but allow the next request to retry.
export const catalog = cache(function catalog(key: string) {
  if (!pending.has(key))
    pending.set(
      key,
      unstable_cache(
        async () => {
          const result = await load(key);
          if (result.state) throw new DegradedResult(result);
          return result;
        },
        [demo ? "preview" : "live", "m37", key],
        {
          revalidate: 300,
        },
      )()
        .catch((error: unknown) => {
          if (error instanceof DegradedResult) return error.result;
          throw error;
        })
        .finally(() => pending.delete(key)),
    );
  return pending.get(key)!;
});

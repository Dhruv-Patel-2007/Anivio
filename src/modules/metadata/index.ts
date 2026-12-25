import { parseKey, filterSample, PAGE_SIZE } from "./browse";
import sample from "./sample.json";
import { q, demo } from "@/lib/db";
import { allowProvider, pauseProvider, redis } from "@/lib/limits";
export { redis };
import { safeTitle, cachedResult } from "./policy";
import { unstable_cache } from "next/cache";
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
  notice?: string;
  hasNext?: boolean;
  lastPage?: number;
};
const normalize = (x: any): Show => ({
  id: x.mal_id,
  title: x.title_english || x.title,
  original: x.title,
  image: x.images?.webp?.large_image_url || x.images?.jpg?.image_url || "",
  score: x.score,
  rank: Number.isSafeInteger(x.rank) && x.rank > 0 ? x.rank : null,
  episodes: x.episodes,
  status: x.status,
  genres: x.genres.map((g: any) => g.name),
  studio: x.studios?.[0]?.name,
  format: x.type,
  season: x.season,
  year: x.year,
  popularity: x.members,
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
const MAX_EPISODE_PAGES = 20;
const episodeReads = new Map<number, ReturnType<typeof loadEpisodes>>();
export function episodes(id: number) {
  const active = episodeReads.get(id);
  if (active) return active;
  const read = loadEpisodes(id).finally(() => episodeReads.delete(id));
  episodeReads.set(id, read);
  return read;
}
async function loadEpisodes(id: number) {
  if (!Number.isSafeInteger(id) || id <= 0) return [];
  const existing = await q(
    "select * from episodes where mal_id=$1 order by episode_number",
    id,
  );
  if (
    (demo && process.env.LIVE_METADATA !== "true") ||
    (existing.length &&
      Date.now() - Number(new Date(existing[0].provider_fetched_at)) < 86400000)
  )
    return existing;
  try {
    const base = process.env.TENRAI_BASE_URL || "https://api.tenrai.org/v1";
    const collected = new Map<number, any>();
    let complete = true;
    for (let page = 1; page <= MAX_EPISODE_PAGES; page++) {
      const response = await request(
        base + "/anime/" + id + "/episodes?page=" + page,
      );
      if (!response.ok) {
        complete = false;
        break;
      }
      const payload = await response.json();
      const rows = Array.isArray(payload.data) ? payload.data : [];
      for (const ep of rows) {
        const num = ep?.mal_id;
        if (Number.isSafeInteger(num) && num > 0 && !collected.has(num))
          collected.set(num, ep);
      }
      if (!payload.pagination?.has_next_page || !rows.length) break;
    }
    const data = [...collected.values()];
    if (data.length && (complete || !existing.length)) {
      await q(
        "insert into episodes(mal_id,episode_number,title,aired_at) select $1,mal_id,title,aired from jsonb_to_recordset($2::jsonb) as ep(mal_id int,title text,aired timestamptz) where mal_id>0 on conflict(mal_id,episode_number) do update set title=excluded.title,aired_at=excluded.aired_at,provider_fetched_at=now()",
        id,
        JSON.stringify(data),
      );
      return await q(
        "select * from episodes where mal_id=$1 order by episode_number",
        id,
      );
    }
  } catch {}
  return existing;
}
async function upstream(key: string) {
  const { kind, val, path, page } = parseKey(key);
  const url =
    (process.env.TENRAI_BASE_URL || "https://api.tenrai.org/v1") + "/" + path;
  const res = await request(url);
  if (res.status === 404) {
    await redis
      ?.set(key, { source: "Tenrai", items: [] }, { ex: 600 })
      .catch(() => null);
    return { source: "Tenrai", items: [], missing: true };
  }
  if (!res.ok) throw Error();
  const payload = await res.json();
  const data = payload.data;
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
  if (!key.startsWith("search/")) return 86400;
  return result.items.length ? 3600 : 300;
}
const unlock = `if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("DEL", KEYS[1])
end return 0`;

async function load(key: string): Promise<Result> {
  const cached = await redis?.get<Result>(key).catch(() => null);
  if (cached) return cached;
  const [old] = await q(
    "select * from provider_snapshots where cache_key=$1",
    key,
  );
  if (old) {
    const age = Math.max(0, Date.now() - new Date(old.fetched_at).getTime());
    const remaining = lifetime(key, old.payload) * 1000 - age;
    if (remaining > 0) {
      await redis
        ?.set(key, old.payload, { px: remaining, nx: true })
        .catch(() => null);
      return old.payload;
    }
  }
  if (!demo || process.env.LIVE_METADATA === "true") {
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
      await q(
        "insert into provider_snapshots(cache_key,provider,payload) values($1,$2,$3) on conflict(cache_key) do update set payload=excluded.payload,provider=excluded.provider,fetched_at=now()",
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
  if (!demo)
    return {
      items: [],
      source: "Tenrai",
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
// Keep transient outages out of the framework's five-minute success cache.
class Unavailable extends Error {
  constructor(readonly result: Result) {
    super("Metadata unavailable");
  }
}
export function catalog(key: string) {
  if (!pending.has(key))
    pending.set(
      key,
      unstable_cache(
        async () => {
          const result = await load(key);
          if (result.notice && !result.items.length && !demo)
            throw new Unavailable(result);
          return result;
        },
        [demo ? "preview" : "live", "m35", key],
        {
          revalidate: 300,
        },
      )()
        .catch((error: unknown) => {
          if (error instanceof Unavailable) return error.result;
          throw error;
        })
        .finally(() => pending.delete(key)),
    );
  return pending.get(key)!;
}

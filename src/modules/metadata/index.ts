import sample from "./sample.json";
import { q, demo } from "@/lib/db";
import { allow, redis } from "@/lib/limits";
export { redis };
import { safeTitle, cachedResult } from "./policy";
import { unstable_cache } from "next/cache";
export type Show = {
  id: number;
  title: string;
  original: string;
  image: string;
  score: number | null;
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
};
const normalize = (x: any): Show => ({
  id: x.mal_id,
  title: x.title_english || x.title,
  original: x.title,
  image: x.images?.webp?.large_image_url || x.images?.jpg?.image_url || "",
  score: x.score,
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
    try {
      if (!(await allow("outbound", 2, 1))) throw Error("Provider throttled");
      const res = await fetch(url, {
        signal: AbortSignal.timeout(5000),
        cache: "no-store",
      });
      if (res.status === 429) {
        const after = res.headers.get("retry-after") || "60";
        const seconds =
          Number(after) ||
          Math.max(1, Math.ceil((Date.parse(after) - Date.now()) / 1000)) ||
          60;
        await redis?.set("tenrai:pause", 1, { ex: seconds });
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
export async function episodes(id: number) {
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
    if (await redis?.get("tenrai:pause")) return existing;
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
  const [kind, val, page = "1"] = key.split("/");
  const path =
    kind === "show"
      ? "anime/" + val
      : kind === "top"
        ? "top/anime"
        : kind === "search"
          ? "anime?q=" + val
          : "seasons/" + val.replace("-", "/");
  const url =
    (process.env.TENRAI_BASE_URL || "https://api.tenrai.org/v1") +
    "/" +
    path +
    (path.includes("?") ? "&" : "?") +
    "sfw=true&page=" +
    page;
  if (await redis?.get("tenrai:pause").catch(() => true)) throw Error();
  const res = await request(url);
  if (res.status === 404) {
    await redis?.set(key, { source: "Tenrai", items: [] }, { ex: 600 });
    return { source: "Tenrai", items: [], missing: true };
  }
  if (!res.ok) throw Error();
  const payload = await res.json();
  const data = payload.data;
  const hasNext =
    typeof payload.pagination?.has_next_page === "boolean"
      ? payload.pagination.has_next_page
      : undefined;
  return {
    source: "Tenrai",
    items: [data]
      .flat()
      .filter((x) => safeTitle(x, kind === "show" ? Number(val) : undefined))
      .map(normalize),
    ...(hasNext !== undefined ? { hasNext } : {}),
  };
}
async function load(key: string): Promise<Result> {
  const [kind, val] = key.split("/");
  const ttl = kind === "search" ? 3600 : 86400;
  const cached = await redis?.get<Result>(key).catch(() => null);
  if (cached) return cached;
  const [old] = await q(
    "select * from provider_snapshots where cache_key=$1",
    key,
  );
  if (old && Date.now() - Number(new Date(old.fetched_at)) < ttl * 1000)
    return old.payload;
  if (!demo || process.env.LIVE_METADATA === "true") {
    try {
      const lock = "fetch:" + key;
      if (
        redis &&
        !(await redis.set(lock, 1, { nx: true, ex: 20 }).catch(() => false))
      ) {
        if (old) return cachedResult(old.payload, old.fetched_at);
        for (let i = 0; i < 8; i++) {
          await new Promise((r) => setTimeout(r, 250));
          const hit = await redis.get<Result>(key);
          if (hit) return hit;
        }
        throw Error("Busy");
      }
      const result = await upstream(key);
      if (result.missing) return result;
      await q(
        "insert into provider_snapshots(cache_key,provider,payload) values($1,$2,$3) on conflict(cache_key) do update set payload=excluded.payload,provider=excluded.provider,fetched_at=now()",
        key,
        result.source,
        JSON.stringify(result),
      );
      await redis?.set(key, result, { ex: ttl }).catch(() => null);
      return result;
    } catch {
      if (old) return cachedResult(old.payload, old.fetched_at);
    }
  }
  if (!demo)
    return {
      items: [],
      source: "Tenrai",
      notice: "Anime data temporarily unavailable. Try again shortly.",
    };
  const items = sample.filter((x) =>
    kind === "search"
      ? (x.title + x.original)
          .toLowerCase()
          .includes(decodeURIComponent(val).toLowerCase())
      : kind === "show"
        ? x.id === Number(val)
        : kind === "top" || val === "now" || val === x.year + "-" + x.season,
  );
  return {
    source: "Tenrai",
    items: Number(key.split("/")[2]) > 1 ? [] : items,
    notice: "Fall 2026 seasonal sample · Tenrai / MyAnimeList",
  };
}
export const PAGE_SIZE = 25;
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
export function catalog(key: string) {
  if (!pending.has(key))
    pending.set(
      key,
      unstable_cache(() => load(key), [demo ? "preview" : "live", key], {
        revalidate: 300,
      })().finally(() => pending.delete(key)),
    );
  return pending.get(key)!;
}

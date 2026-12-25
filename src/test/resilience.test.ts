import { afterEach, beforeEach, expect, test, vi } from "vitest";
const { query, allow } = vi.hoisted(() => ({ query: vi.fn(), allow: vi.fn() }));
vi.mock("@/lib/db", () => ({ demo: false, q: query }));
vi.mock("@/lib/limits", () => ({
  allowProvider: allow,
  pauseProvider: vi.fn(),
  redis: null,
}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
import { catalog, episodePage, type Show } from "../modules/metadata";
import { browse } from "../modules/metadata/browse";
beforeEach(() => {
  query.mockReset();
  allow.mockResolvedValue(true);
  vi.stubGlobal("fetch", vi.fn());
});
afterEach(() => vi.unstubAllGlobals());
test("fresh snapshots perform no outbound requests", async () => {
  const payload = { items: [{ id: 42 }], source: "Tenrai" };
  query.mockResolvedValue([{ fetched_at: new Date(), payload }]);
  expect(await catalog("show/42")).toEqual(payload);
  expect(fetch).not.toHaveBeenCalled();
});

test("provider rank gaps survive SFW exclusions, snapshots and missing ranks", async () => {
  query.mockResolvedValue([]);
  const key = browse("top", { genre: "Action", page: "2" }).key;
  const data = [47, 48, 55, null].map((rank, i) => ({
    mal_id: i + 1,
    title: "Title",
    rating: i === 1 ? "Rx" : "PG - Children",
    genres: [],
    rank,
  }));
  vi.mocked(fetch).mockResolvedValue(
    Response.json({
      data,
      pagination: { last_visible_page: 3, has_next_page: true },
    }),
  );
  const result = await catalog(key);
  expect(result.items.map((x) => x.rank)).toEqual([47, 55, null]);
  expect(result.lastPage).toBe(3);
  expect(result.hasNext).toBe(true);
  expect(JSON.parse(query.mock.calls[1][3])).toEqual(result);
  expect(fetch).toHaveBeenCalledTimes(1);
});

test("stale filtered pages retain navigation metadata", async () => {
  const payload = {
    items: [{ id: 42, rank: 90 }],
    source: "Tenrai",
    lastPage: 5,
    hasNext: true,
  };
  query.mockResolvedValue([{ payload, fetched_at: new Date(0) }]);
  vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 429 }));
  const result = await catalog(
    browse("top", { page: "3", genre: "Adventure" }).key,
  );
  expect(result).toMatchObject(payload);
  expect(result.notice).toContain("1970");
});
test("throttling returns a dated snapshot", async () => {
  query.mockResolvedValue([
    { fetched_at: new Date(0), payload: { items: [{ id: 42 }] } },
  ]);
  vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 429 }));
  const r = await catalog("show/42");
  expect(r.notice).toContain("1970");
  expect(r.items[0].id).toBe(42);
});
test("cold outage does not substitute sample data", async () => {
  query.mockResolvedValue([]);
  vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 403 }));
  const r = await catalog("season/now");
  expect(r.items).toEqual([]);
  expect(r.notice).toContain("unavailable");
});
test("concurrent reads share a request and persist one snapshot", async () => {
  query.mockResolvedValue([]);
  vi.mocked(fetch).mockResolvedValue(
    Response.json({
      data: { title: "Title", mal_id: 42, rating: "PG - Children", genres: [] },
    }),
  );
  const results = await Promise.all([catalog("show/42"), catalog("show/42")]);
  expect(results[0].items[0].id).toBe(42);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(query).toHaveBeenCalledTimes(2);
});
const ongoing: Show = {
  id: 21,
  title: "Series",
  original: "Series",
  status: "Currently Airing",
  image: "",
  episodes: null,
  score: null,
  genres: [],
  popularity: 1,
};
test("deep episode pages need a single request and preserve actual episode numbers", async () => {
  query.mockResolvedValue([]);
  vi.mocked(fetch).mockResolvedValue(
    Response.json({
      data: [
        { mal_id: 2104, title: "Four" },
        { mal_id: 2101, title: "One" },
        { mal_id: 2101, title: "Duplicate" },
      ],
      pagination: { last_visible_page: 22, has_next_page: false },
    }),
  );
  const result = await episodePage(ongoing, 22);
  expect(result.rows.map((row) => row.episode_number)).toEqual([2101, 2104]);
  expect(result.rows[0].title).toBe("One");
  expect(result.hasNext).toBe(false);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(vi.mocked(fetch).mock.calls[0][0]).toContain("/episodes?page=22");
  expect(JSON.parse(query.mock.calls[1][2])).toEqual(result.rows);
  expect(query.mock.calls[2][1]).toBe("episodes/21/22");
});
test("a failed episode refresh retains the matching cached page and numbering", async () => {
  const payload = {
    items: [],
    episodeRows: [{ episode_number: 101, title: "Cached" }],
    lastPage: 12,
    hasNext: true,
    source: "Tenrai",
  };
  query.mockResolvedValue([{ payload, fetched_at: new Date(0) }]);
  vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 429 }));
  const result = await episodePage(ongoing, 2);
  expect(result.rows).toEqual(payload.episodeRows);
  expect(result.notice).toContain("1970");
  expect(result.hasNext).toBe(true);
  expect(query).toHaveBeenCalledTimes(1);
});
test("concurrent episode readers share a refresh and release it on failure", async () => {
  query.mockResolvedValue([]);
  vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 403 }));
  await Promise.all([
    episodePage(ongoing, 1),
    episodePage(ongoing, 1),
    episodePage(ongoing, 1),
  ]);
  expect(fetch).toHaveBeenCalledTimes(1);
  await episodePage(ongoing, 1);
  expect(fetch).toHaveBeenCalledTimes(2);
});
test("missing optional metadata and zero episode totals normalize safely", async () => {
  query.mockResolvedValue([]);
  vi.mocked(fetch).mockResolvedValue(
    Response.json({
      data: {
        mal_id: 21,
        title: "Series",
        rating: "PG - Children",
        episodes: 0,
      },
    }),
  );
  expect((await catalog("show/21")).items[0]).toMatchObject({
    id: 21,
    image: "",
    episodes: null,
    genres: [],
    score: null,
  });
});

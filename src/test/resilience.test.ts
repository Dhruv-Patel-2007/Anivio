import { afterEach, beforeEach, expect, test, vi } from "vitest";
const { query, allow } = vi.hoisted(() => ({ query: vi.fn(), allow: vi.fn() }));
vi.mock("@/lib/db", () => ({ demo: false, q: query }));
vi.mock("@/lib/limits", () => ({
  allowProvider: allow,
  pauseProvider: vi.fn(),
  redis: null,
}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
import { catalog, episodes } from "../modules/metadata";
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
test("episodes paginates across pages and deduplicates results", async () => {
  const saved = [
    { episode_number: 1, title: "Ep 1" },
    { episode_number: 2, title: "Ep 2" },
  ];
  query
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce(saved);
  vi.mocked(fetch)
    .mockResolvedValueOnce(
      Response.json({
        data: [{ mal_id: 1, title: "Ep 1", aired: null }],
        pagination: { has_next_page: true },
      }),
    )
    .mockResolvedValueOnce(
      Response.json({
        data: [
          { mal_id: 1, title: "Ep 1 dup", aired: null },
          { mal_id: 2, title: "Ep 2", aired: null },
        ],
        pagination: { has_next_page: false },
      }),
    );
  const rows = await episodes(21);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(vi.mocked(fetch).mock.calls[0][0]).toContain("/episodes?page=1");
  expect(vi.mocked(fetch).mock.calls[1][0]).toContain("/episodes?page=2");
  expect(JSON.parse(query.mock.calls[1][2] as string)).toEqual([
    { mal_id: 1, title: "Ep 1", aired: null },
    { mal_id: 2, title: "Ep 2", aired: null },
  ]);
  expect(rows).toEqual(saved);
});
test("episodes keeps existing cache on partial refresh failure", async () => {
  const stale = [{ episode_number: 1, provider_fetched_at: new Date(0) }];
  query.mockResolvedValueOnce(stale);
  vi.mocked(fetch)
    .mockResolvedValueOnce(
      Response.json({
        data: [{ mal_id: 1, title: "Ep 1", aired: null }],
        pagination: { has_next_page: true },
      }),
    )
    .mockResolvedValueOnce(new Response(null, { status: 429 }));
  const rows = await episodes(21);
  expect(rows).toEqual(stale);
  expect(query).toHaveBeenCalledTimes(1);
});

test("concurrent episode readers share a refresh and release it on failure", async () => {
  query.mockResolvedValue([]);
  vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 403 }));
  await Promise.all([episodes(21), episodes(21), episodes(21)]);
  expect(fetch).toHaveBeenCalledTimes(1);
  await episodes(21);
  expect(fetch).toHaveBeenCalledTimes(2);
});

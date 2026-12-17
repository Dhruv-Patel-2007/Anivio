import { afterEach, beforeEach, expect, test, vi } from "vitest";
const { query, allow } = vi.hoisted(() => ({ query: vi.fn(), allow: vi.fn() }));
vi.mock("@/lib/db", () => ({ demo: false, q: query }));
vi.mock("@/lib/limits", () => ({ allow, redis: null }));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
import { catalog } from "../modules/metadata";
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

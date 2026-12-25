import { beforeEach, afterEach, expect, test, vi } from "vitest";

const { query, redis, successes } = vi.hoisted(() => ({
  query: vi.fn(),
  redis: { get: vi.fn(), set: vi.fn(), eval: vi.fn(), ping: vi.fn() },
  successes: new Map<string, unknown>(),
}));
vi.mock("@/lib/db", () => ({ demo: false, q: query }));
vi.mock("@/lib/limits", () => ({
  redis,
  allow: async () => true,
  allowProvider: async () => true,
  pauseProvider: vi.fn(),
}));
// Reproduce the framework's success-only persistence across successive renders.
vi.mock("next/cache", () => ({
  unstable_cache:
    (read: () => Promise<unknown>, parts: string[]) => async () => {
      const key = JSON.stringify(parts);
      if (!successes.has(key)) successes.set(key, await read());
      return successes.get(key);
    },
}));
import { catalog, episodePage } from "../modules/metadata";
import { GET as health } from "../app/api/health/route";
import { GET as search } from "../app/api/search/anime/route";

const payload = {
  source: "Tenrai",
  items: [{ id: 42, title: "Cached" }],
  hasNext: true,
};
beforeEach(() => {
  vi.resetAllMocks();
  successes.clear();
  query.mockResolvedValue([]);
  redis.get.mockResolvedValue(null);
  redis.set.mockResolvedValue("OK");
  redis.eval.mockResolvedValue(1);
  redis.ping.mockResolvedValue("PONG");
  vi.stubGlobal("fetch", vi.fn());
});
afterEach(() => {
  vi.unstubAllGlobals();
});

test("a stale nonempty catalogue is readable and the next render recovers", async () => {
  query.mockResolvedValueOnce([{ payload, fetched_at: new Date(0) }]);
  vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 429 }));
  const result = await catalog("season/now");
  expect(result).toMatchObject({ ...payload, state: "stale" });
  expect(result.notice).toContain("1970");
  expect(successes.size).toBe(0);
  vi.mocked(fetch).mockResolvedValueOnce(
    Response.json({
      data: [
        { mal_id: 42, title: "Recovered", genres: [], rating: "PG - Children" },
      ],
    }),
  );
  const fresh = await catalog("season/now");
  expect(fresh.items[0].title).toBe("Recovered");
  expect(fresh.notice).toBeUndefined();
  expect(await catalog("season/now")).toEqual(fresh);
  expect(fetch).toHaveBeenCalledTimes(2);
});

test("Redis failure uses one read per key and never attempts a lock or provider call", async () => {
  redis.get.mockRejectedValue(Error("offline"));
  query
    .mockResolvedValueOnce([{ payload, fetched_at: new Date() }])
    .mockResolvedValueOnce([{ payload, fetched_at: new Date(0) }]);
  expect(await catalog("season/now")).toEqual(payload);
  expect((await catalog("show/42")).state).toBe("stale");
  expect((await catalog("show/43")).state).toBe("unavailable");
  expect(redis.get).toHaveBeenCalledTimes(3);
  expect(redis.set).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
  redis.get.mockResolvedValue(payload);
  expect(await catalog("show/42")).toEqual(payload);
});

test("legacy episode rows retain the oldest timestamp while an empty page remains unavailable", async () => {
  const show = {
    id: 21,
    title: "Series",
    original: "Series",
    image: "",
    status: "Currently Airing",
    episodes: null,
    score: null,
    genres: [],
    popularity: 1,
  };
  redis.get.mockRejectedValue(Error("offline"));
  query.mockResolvedValueOnce([]).mockResolvedValueOnce([
    { episode_number: 101, title: "One", provider_fetched_at: new Date(10000) },
    { episode_number: 104, title: "Four", provider_fetched_at: new Date(0) },
  ]);
  const cached = await episodePage(show, 2);
  expect(cached.state).toBe("stale");
  expect(cached.notice).toContain("1970-01-01T00:00:00.000Z");
  expect(cached.rows.map((row) => row.episode_number)).toEqual([101, 104]);
  expect(await episodePage(show, 3)).toMatchObject({
    state: "unavailable",
    rows: [],
  });
  expect(fetch).not.toHaveBeenCalled();
});

test("health distinguishes Redis and database outages without leaking exceptions", async () => {
  redis.get.mockRejectedValueOnce(Error("private diagnostics"));
  const down = await health();
  expect(down.status).toBe(503);
  expect(await down.json()).toEqual({
    database: true,
    redis: "unavailable",
    metadata: "not probed",
  });
  query.mockRejectedValueOnce(Error("private diagnostics"));
  const sql = await health();
  expect(sql.status).toBe(503);
  expect(await sql.json()).toEqual({
    database: false,
    redis: "PONG",
    metadata: "not probed",
  });
  const recovered = await health();
  expect(recovered.status).toBe(200);
  expect(recovered.headers.get("cache-control")).toBe("no-store");
  expect(fetch).not.toHaveBeenCalled();
});

test("unavailable search is distinct from a valid empty result on retry", async () => {
  const request = new Request("http://localhost/api/search/anime?q=test");
  vi.mocked(fetch)
    .mockResolvedValueOnce(new Response(null, { status: 403 }))
    .mockResolvedValueOnce(Response.json({ data: [] }));
  const failed = await search(request);
  expect(failed.status).toBe(503);
  expect(await failed.json()).toEqual([]);
  const recovered = await search(request);
  expect(recovered.status).toBe(200);
  expect(await recovered.json()).toEqual([]);
});

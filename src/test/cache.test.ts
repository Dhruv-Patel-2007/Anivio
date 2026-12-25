import { afterEach, beforeEach, expect, test, vi } from "vitest";

const { redis, query } = vi.hoisted(() => ({
  redis: { get: vi.fn(), set: vi.fn(), eval: vi.fn() },
  query: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ demo: false, q: query }));
vi.mock("@upstash/redis", () => ({ Redis: { fromEnv: () => redis } }));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));

const payload = { source: "Tenrai", items: [{ id: 42 }] };
const stale = { payload, fetched_at: new Date(0) };
beforeEach(() => {
  vi.resetAllMocks();
  vi.resetModules();
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://example.invalid");
  vi.stubGlobal("fetch", vi.fn());
  query.mockResolvedValue([]);
  redis.get.mockResolvedValue(null);
  redis.set.mockResolvedValue("OK");
  redis.eval.mockResolvedValue(1);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test("warm Redis reads bypass PostgreSQL, locking and provider tokens", async () => {
  const { catalog } = await import("../modules/metadata");
  redis.get.mockResolvedValue(payload);
  expect(await catalog("show/42")).toEqual(payload);
  expect(query).not.toHaveBeenCalled();
  expect(redis.eval).not.toHaveBeenCalled();
  expect(redis.set).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

test("repopulates a missing key without extending snapshot freshness", async () => {
  const { catalog } = await import("../modules/metadata");
  vi.useFakeTimers();
  query.mockResolvedValue([
    { payload, fetched_at: new Date(Date.now() - 3599000) },
  ]);
  expect(await catalog("search/test")).toEqual(payload);
  expect(redis.set).toHaveBeenCalledWith("search/test", payload, {
    px: 1000,
    nx: true,
  });
  expect(fetch).not.toHaveBeenCalled();
});

test("rechecks after acquiring a lock and releases only its own token", async () => {
  const { catalog } = await import("../modules/metadata");
  redis.get.mockResolvedValueOnce(null).mockResolvedValueOnce(payload);
  expect(await catalog("show/42")).toEqual(payload);
  expect(redis.eval).toHaveBeenCalledWith(
    expect.stringContaining("ARGV[1]"),
    ["fetch:show/42"],
    [redis.set.mock.calls[0][1]],
  );
  expect(fetch).not.toHaveBeenCalled();
});

test("a competing reader gets a dated result without unlocking the winner", async () => {
  const { catalog } = await import("../modules/metadata");
  redis.set.mockResolvedValue(null);
  query.mockResolvedValue([stale]);
  expect((await catalog("show/42")).notice).toContain("1970");
  expect(redis.eval).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

test("Redis downtime serves stale data or an unavailable result, then recovers", async () => {
  const { catalog } = await import("../modules/metadata");
  redis.get.mockRejectedValue(Error());
  redis.set.mockRejectedValue(Error());
  query.mockResolvedValueOnce([stale]);
  expect((await catalog("show/42")).notice).toContain("1970");
  expect((await catalog("show/42")).notice).toContain("unavailable");
  redis.get.mockResolvedValue(payload);
  expect(await catalog("show/42")).toEqual(payload);
  expect(fetch).not.toHaveBeenCalled();
});

test("negative 404s expire in ten minutes and never replace good snapshots", async () => {
  const { catalog } = await import("../modules/metadata");
  vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 404 }));
  await catalog("show/42");
  expect(redis.set).toHaveBeenCalledWith(
    "show/42",
    { source: "Tenrai", items: [] },
    { ex: 600 },
  );
  expect(query).toHaveBeenCalledTimes(1);
});

test("a mismatched provider identity cannot replace a stored show", async () => {
  const { catalog } = await import("../modules/metadata");
  query.mockResolvedValue([stale]);
  vi.mocked(fetch).mockResolvedValue(
    Response.json({
      data: { mal_id: 43, title: "Other", rating: "PG - Children", genres: [] },
    }),
  );
  expect((await catalog("show/42")).items).toEqual(payload.items);
  expect(query).toHaveBeenCalledTimes(1);
});

test("a pause between retries prevents a second provider request", async () => {
  const { catalog } = await import("../modules/metadata");
  redis.eval.mockResolvedValueOnce(1).mockResolvedValueOnce(-1);
  vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 503 }));
  expect((await catalog("show/42")).notice).toContain("unavailable");
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(redis.eval.mock.calls[1][1]).toEqual([
    "limit:outbound",
    "tenrai:pause",
  ]);
});

test("provider cooldown accepts seconds, HTTP dates and a safe default", async () => {
  const { pauseProvider } = await import("../lib/limits");
  vi.useFakeTimers({ now: 0 });
  await pauseProvider("27");
  await pauseProvider(new Date(45000).toUTCString());
  await pauseProvider(null);
  expect(redis.eval.mock.calls.map((call) => call[2][0])).toEqual([27, 45, 60]);
});

test("token exhaustion waits once and Redis errors fail closed", async () => {
  const { allowProvider, allow } = await import("../lib/limits");
  vi.useFakeTimers();
  redis.eval.mockResolvedValueOnce(0);
  const attempt = allowProvider();
  await vi.advanceTimersByTimeAsync(510);
  expect(await attempt).toBe(true);
  expect(redis.eval).toHaveBeenCalledTimes(2);
  redis.eval.mockRejectedValue(Error());
  expect(await allowProvider()).toBe(false);
  expect(await allow("test", 30, 60)).toBe(false);
});

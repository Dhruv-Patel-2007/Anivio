import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { ltree } from "@electric-sql/pglite/contrib/ltree";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { migrations, seed } from "../../scripts/seed.mjs";
import { sweep } from "@/modules/attachments";

const {
  mockQ,
  mockCatalog,
  mockCleanup,
  mockAllow,
  mockSentryInit,
  mockCaptureMessage,
  mockFlush,
  mockState,
} = vi.hoisted(() => ({
  mockQ: vi.fn(),
  mockCatalog: vi.fn(),
  mockCleanup: vi.fn(),
  mockAllow: vi.fn(),
  mockSentryInit: vi.fn(),
  mockCaptureMessage: vi.fn(),
  mockFlush: vi.fn(),
  mockState: {
    redis: null as null | {
      get: ReturnType<typeof vi.fn>;
      ping: ReturnType<typeof vi.fn>;
    },
  },
}));

vi.mock("@/lib/db", () => ({
  q: mockQ,
}));

vi.mock("@/lib/limits", () => ({
  allow: mockAllow,
}));

vi.mock("@/modules/metadata", () => ({
  catalog: mockCatalog,
  get redis() {
    return mockState.redis;
  },
}));

vi.mock("@/modules/media", () => ({
  cleanup: mockCleanup,
}));

vi.mock("@sentry/node", () => ({
  init: mockSentryInit,
  captureMessage: mockCaptureMessage,
  flush: mockFlush,
}));

import { GET as cronGet, POST as cronPost } from "@/app/api/cron/daily/route";
import { GET as healthGet } from "@/app/api/health/route";
import { GET as searchGet } from "@/app/api/search/anime/route";
import { onRequestError, register } from "@/instrumentation";
import sitemap from "@/app/sitemap";
import robots from "@/app/robots";

const savedEnv = { ...process.env };

describe("M7-M8 safety, telemetry, and cron hardening", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockQ.mockResolvedValue([]);
    mockCatalog.mockResolvedValue({ items: [] });
    mockCleanup.mockResolvedValue(undefined);
    mockAllow.mockResolvedValue(true);
    mockFlush.mockResolvedValue(true);
    mockState.redis = null;
    process.env.CRON_SECRET = "a".repeat(32);
    delete process.env.SENTRY_DSN;
  });

  afterEach(() => {
    for (const k of [
      "CRON_SECRET",
      "SENTRY_DSN",
      "NEXT_RUNTIME",
      "NODE_ENV",
      "NEXT_PUBLIC_SITE_URL",
      "AUTH_SECRET",
    ]) {
      if (k in savedEnv)
        (process.env as Record<string, string>)[k] = savedEnv[k]!;
      else delete (process.env as Record<string, string | undefined>)[k];
    }
  });

  it("enforces timing-safe bearer auth on cron GET and POST", async () => {
    delete process.env.CRON_SECRET;
    expect(
      (
        await cronPost(
          new Request("http://localhost/api/cron/daily", { method: "POST" }),
        )
      ).status,
    ).toBe(403);

    process.env.CRON_SECRET = "   ";
    expect(
      (
        await cronGet(
          new Request("http://localhost/api/cron/daily", {
            headers: { authorization: "Bearer    " },
          }),
        )
      ).status,
    ).toBe(403);

    process.env.CRON_SECRET = "x".repeat(32);
    for (const bad of [
      "",
      "Basic " + "x".repeat(32),
      "Bearer short",
      "Bearer " + "y".repeat(32),
    ]) {
      const res = await cronPost(
        new Request("http://localhost/api/cron/daily", {
          method: "POST",
          headers: bad ? { authorization: bad } : {},
        }),
      );
      expect(res.status).toBe(403);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
    expect(mockQ).not.toHaveBeenCalled();

    const ok = await cronPost(
      new Request("http://localhost/api/cron/daily", {
        method: "POST",
        headers: { authorization: "Bearer " + "x".repeat(32) },
      }),
    );
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe("no-store");
    expect(await ok.json()).toEqual({ ok: true });
    expect(mockCleanup).toHaveBeenCalledOnce();
    expect(mockCatalog).toHaveBeenCalledWith("season/now");
    expect(mockQ).toHaveBeenCalledTimes(4);
  });

  it("runs daily maintenance twice without removing active data or repeating object deletion", async () => {
    const db = new PGlite({ extensions: { ltree, citext, pg_trgm } });
    const remove = vi.fn(async (_key: string) => {});
    const expiredKey = "staging/" + crypto.randomUUID();
    try {
      for (const [, sql] of migrations()) await db.exec(sql);
      await db.exec(`
        insert into users(username) values ('cron_test');
        insert into sessions("sessionToken","userId",expires)
          select token,id,now()+ttl from users cross join
            (values ('expired',interval '-1 hour'),('active',interval '1 hour')) t(token,ttl)
          where username='cron_test';
        insert into audit_log(actor_id,action,metadata,ip_hash,created_at)
          select id,'remove','{}','retained',now()-age_days*interval '1 day'
          from users cross join (values (31),(29)) t(age_days) where username='cron_test';
        insert into provider_snapshots(cache_key,provider,payload,fetched_at) values
          ('search/stale','test','{}',now()-interval '25 hours'),
          ('search/fresh','test','{}',now()-interval '23 hours'),
          ('anime/1','test','{}',now()-interval '2 days');
      `);
      await db.query(
        `insert into uploads(owner_id,storage_key,created_at)
         select id,key,now()-hours*interval '1 hour' from users cross join
           (values ($1::text,25),('staging/active',23)) t(key,hours) where username='cron_test'`,
        [expiredKey],
      );
      mockQ.mockImplementation(
        async (sql: string, ...args: unknown[]) =>
          (await db.query(sql, args)).rows,
      );
      mockCleanup.mockImplementation(() => sweep(mockQ, remove));
      for (const [method, handler] of [
        ["GET", cronGet],
        ["POST", cronPost],
      ] as const) {
        const response = await handler(
          new Request("http://localhost/api/cron/daily", {
            method,
            headers: { authorization: "Bearer " + process.env.CRON_SECRET },
          }),
        );
        expect(response.status).toBe(200);
        expect(response.headers.get("cache-control")).toBe("no-store");
        expect(await response.json()).toEqual({ ok: true });
        expect(
          (await db.query('select "sessionToken" from sessions')).rows,
        ).toEqual([{ sessionToken: "active" }]);
        expect(
          (await db.query("select ip_hash from audit_log order by created_at"))
            .rows,
        ).toEqual([{ ip_hash: null }, { ip_hash: "retained" }]);
        expect(
          (
            await db.query(
              "select cache_key from provider_snapshots order by cache_key",
            )
          ).rows,
        ).toEqual([{ cache_key: "anime/1" }, { cache_key: "search/fresh" }]);
        expect(
          (await db.query("select storage_key from uploads")).rows,
        ).toEqual([{ storage_key: "staging/active" }]);
        expect((await db.query("select id from jobs")).rows).toEqual([]);
        expect(remove).toHaveBeenCalledExactlyOnceWith(expiredKey);
      }
      expect(mockCatalog.mock.calls).toEqual([["season/now"], ["season/now"]]);
    } finally {
      mockQ.mockReset();
      mockCleanup.mockReset();
      await db.close();
    }
  }, 60000);

  it("reports health accurately across database and Redis failures", async () => {
    const okUnconfigured = await healthGet();
    expect(okUnconfigured.status).toBe(200);
    expect(okUnconfigured.headers.get("cache-control")).toBe("no-store");
    expect(await okUnconfigured.json()).toEqual({
      database: true,
      metadata: "not probed",
      redis: "unconfigured",
    });

    mockState.redis = {
      get: vi.fn().mockResolvedValue(1),
      ping: vi.fn().mockResolvedValue("PONG"),
    };
    const paused = await healthGet();
    expect(paused.status).toBe(200);
    expect(await paused.json()).toEqual({
      database: true,
      metadata: "paused",
      redis: "PONG",
    });

    mockQ.mockRejectedValueOnce(new Error("db down"));
    const dbDown = await healthGet();
    expect(dbDown.status).toBe(503);
    expect((await dbDown.json()).database).toBe(false);

    mockState.redis = {
      get: vi.fn().mockRejectedValue(new Error("redis timeout")),
      ping: vi.fn(),
    };
    const redisDown = await healthGet();
    expect(redisDown.status).toBe(503);
    expect(await redisDown.json()).toEqual({
      database: true,
      redis: "unavailable",
      metadata: "not probed",
    });
  });

  it("returns Retry-After on rate-limited anime search and 503 when unavailable", async () => {
    const empty = await searchGet(
      new Request("http://localhost/api/search/anime?q=%20%20"),
    );
    expect(empty.status).toBe(200);
    expect(await empty.json()).toEqual([]);
    expect(mockAllow).not.toHaveBeenCalled();

    mockAllow.mockResolvedValueOnce(false);
    const limited = await searchGet(
      new Request("http://localhost/api/search/anime?q=bebop", {
        headers: { "x-real-ip": "203.0.113.1" },
      }),
    );
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBe("2");
    expect(limited.headers.get("cache-control")).toBe("no-store");

    mockCatalog.mockResolvedValueOnce({ state: "unavailable", items: [] });
    const down = await searchGet(
      new Request("http://localhost/api/search/anime?q=bebop"),
    );
    expect(down.status).toBe(503);
    expect(down.headers.get("cache-control")).toBe("no-store");
  });

  it("redacts PII in Sentry init and onRequestError tags", async () => {
    process.env.NEXT_RUNTIME = "nodejs";
    process.env.SENTRY_DSN = "https://public@example.ingest.sentry.io/1";
    (process.env as Record<string, string>).NODE_ENV = "test";
    await register();
    expect(mockSentryInit).toHaveBeenCalledWith(
      expect.objectContaining({
        defaultIntegrations: false,
        beforeSend: expect.any(Function),
      }),
    );
    const beforeSend = mockSentryInit.mock.calls[0][0].beforeSend;
    const cleaned = beforeSend({
      message: "safe",
      user: { email: "a@b.c" },
      request: { cookies: "secret" },
      extra: { token: "xyz" },
      breadcrumbs: [{ message: "private" }],
      contexts: { runtime: { name: "node" } },
    });
    expect(cleaned).toEqual({ message: "safe" });

    await onRequestError(
      Object.assign(new Error("raw cookie=secret"), { digest: "d123" }),
      { path: "/secret", method: "GET", headers: { cookie: "secret" } },
      {
        routerKind: "App Router",
        routePath: "/c/[slug]",
        routeType: "render",
        revalidateReason: undefined,
      },
    );
    expect(mockCaptureMessage).toHaveBeenCalledWith(
      "Unhandled Anivio request error",
      {
        level: "error",
        tags: { route: "/c/[slug]", kind: "render", digest: "d123" },
      },
    );
    expect(mockFlush).toHaveBeenCalledWith(1500);
  });

  it("normalizes trailing slashes in sitemap and robots metadata", async () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://anivio.example///";
    mockQ.mockResolvedValueOnce([{ slug: "anime" }]);
    const entries = await sitemap();
    expect(entries.some((e) => e.url === "https://anivio.example/season")).toBe(
      true,
    );
    expect(
      entries.some((e) => e.url === "https://anivio.example/c/anime"),
    ).toBe(true);
    expect(entries.every((e) => !e.url.includes(".example//"))).toBe(true);

    const rules = robots();
    expect(rules.sitemap).toBe("https://anivio.example/sitemap.xml");
    expect(rules.rules).toMatchObject({
      userAgent: "*",
      allow: "/",
      disallow: expect.arrayContaining([
        "/api/",
        "/auth/",
        "/mod",
        "/me/",
        "/u/*/watchlist",
        "/c/*/submit",
      ]),
    });
  });

  it("enforces report age threshold, duplicate guard, and 30-day audit_log retention in PGlite", async () => {
    const db = new PGlite({ extensions: { ltree, citext, pg_trgm } });
    try {
      for (const [, sql] of migrations()) await db.exec(sql);
      await db.exec(seed());

      const [{ id: postId }] = (
        await db.query<{ id: string }>("select id from posts limit 1")
      ).rows;
      const newUsers: string[] = [];
      const agedUsers: string[] = [];
      for (let i = 1; i <= 3; i++) {
        const [{ id: nu }] = (
          await db.query<{ id: string }>(
            "insert into users(username) values($1) returning id",
            [`newrep${i}`],
          )
        ).rows;
        newUsers.push(nu);
        const [{ id: au }] = (
          await db.query<{ id: string }>(
            "insert into users(username,created_at) values($1,now()-interval '2 days') returning id",
            [`oldrep${i}`],
          )
        ).rows;
        agedUsers.push(au);
      }

      for (const uid of newUsers) {
        await db.query(
          "insert into reports(reporter_id,target_type,target_id,reason) values($1,'post',$2,'spam')",
          [uid, postId],
        );
      }
      const thresholdSql =
        "select 1 from reports r join users u on u.id=r.reporter_id where target_id=$1 and target_type='post' and state='open' and u.created_at<r.created_at-interval '24 hours' having count(*)>=3";
      expect((await db.query(thresholdSql, [postId])).rows).toHaveLength(0);

      await expect(
        db.query(
          "insert into reports(reporter_id,target_type,target_id,reason) values($1,'post',$2,'spam')",
          [newUsers[0], postId],
        ),
      ).rejects.toThrow(/duplicate|unique/i);

      for (const uid of agedUsers) {
        await db.query(
          "insert into reports(reporter_id,target_type,target_id,reason) values($1,'post',$2,'spam')",
          [uid, postId],
        );
      }
      expect((await db.query(thresholdSql, [postId])).rows).toHaveLength(1);

      const [{ id: auditId }] = (
        await db.query<{ id: string }>(
          "insert into audit_log(actor_id,action,metadata,ip_hash) values($1,'remove','{}','hash123') returning id",
          [agedUsers[0]],
        )
      ).rows;
      await expect(
        db.query("delete from audit_log where id=$1", [auditId]),
      ).rejects.toThrow(/rewritten/i);
      await expect(
        db.query("update audit_log set ip_hash=null where id=$1", [auditId]),
      ).rejects.toThrow(/rewritten/i);
      await expect(
        db.query("update audit_log set action='ban' where id=$1", [auditId]),
      ).rejects.toThrow(/rewritten/i);

      // Verify 30-day retention rule permits nulling ip_hash once row is aged via initial insert.
      const [{ id: oldAuditId }] = (
        await db.query<{ id: string }>(
          "insert into audit_log(actor_id,action,metadata,ip_hash,created_at) values($1,'remove','{}','oldhash',now()-interval '31 days') returning id",
          [agedUsers[0]],
        )
      ).rows;
      await db.query("update audit_log set ip_hash=null where id=$1", [
        oldAuditId,
      ]);
      expect(
        (
          await db.query<{ ip_hash: string | null }>(
            "select ip_hash from audit_log where id=$1",
            [oldAuditId],
          )
        ).rows[0].ip_hash,
      ).toBeNull();
    } finally {
      await db.close();
    }
  }, 60000);
});

import { once } from "node:events";
import type { IncomingMessage, ServerResponse } from "node:http";
import { expect, test } from "vitest";
import { createReaderServer } from "../../scripts/reader-server.mjs";

async function withServer(
  handle: (req: IncomingMessage, res: ServerResponse) => void,
  run: (origin: string) => Promise<void>,
) {
  const server = createReaderServer(handle);
  server.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const addr = server.address();
    if (!addr || typeof addr === "string") throw Error("Missing test listener");
    await run("http://127.0.0.1:" + addr.port);
  } finally {
    server.close();
    server.closeAllConnections();
  }
}

test("overlapping anonymous reads share only the current render of the same page", async () => {
  let renders = 0;
  await withServer(
    (req, res) => {
      const number = ++renders;
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Cache-Control", "private, no-store");
      setTimeout(() => res.end(req.url + " " + number), 80);
    },
    async (origin) => {
      const path = "/c/anime/p/" + crypto.randomUUID();
      const read = async (url: string) => {
        const res = await fetch(origin + url);
        expect(res.headers.get("cache-control")).toBe("private, no-store");
        return res.text();
      };
      const [a, b, c] = await Promise.all([
        read(path),
        read(path),
        read("/feed"),
      ]);
      expect(a).toBe(b);
      expect(a.startsWith(path)).toBe(true);
      expect(c.startsWith("/feed")).toBe(true);
      expect(renders).toBe(2);
      expect(await read(path)).not.toBe(a);
    },
  );
});

test("sessions, preferences, mutations, API calls and partial responses bypass sharing", async () => {
  await withServer(
    (req, res) => {
      res.setHeader("Content-Type", "text/html");
      res.end(req.headers["x-anivio-render"] ? "shared" : "direct");
    },
    async (origin) => {
      const bypassHeaders: Record<string, string>[] = [
        { cookie: "local=example" },
        { cookie: "pref_sort=New" },
        { authorization: "Bearer test" },
        { rsc: "1" },
        { "next-router-prefetch": "1" },
        { accept: "application/json" },
        { range: "bytes=0-1" },
      ];
      for (const headers of bypassHeaders) {
        expect(await (await fetch(origin + "/feed", { headers })).text()).toBe(
          "direct",
        );
      }
      for (const path of [
        "/feed?sort=New",
        "/api/health",
        "/me/settings",
        "/u/test/watchlist",
      ]) {
        expect(await (await fetch(origin + path)).text()).toBe("direct");
      }
      expect(
        await (await fetch(origin + "/feed", { method: "POST" })).text(),
      ).toBe("direct");
    },
  );
});

test("a response that sets cookies is never replayed to another client", async () => {
  let id = 0;
  await withServer(
    (req, res) => {
      res.setHeader("Content-Type", "text/html");
      res.setHeader("Set-Cookie", "example=" + ++id);
      res.end(req.headers["x-anivio-render"] ? "shared" : "direct");
    },
    async (origin) => {
      const [a, b] = await Promise.all([
        fetch(origin + "/feed"),
        fetch(origin + "/feed"),
      ]);
      expect(await a.text()).toBe("direct");
      expect(await b.text()).toBe("direct");
      expect(a.headers.get("set-cookie")).not.toBe(b.headers.get("set-cookie"));
    },
  );
});

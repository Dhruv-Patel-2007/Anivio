import { createServer, get } from "node:http";

// Only anonymous full-page navigations can share a render. Never forward
// caller headers to the renderer or retain a response once it finishes.
const publicPage = /^\/(?:feed|c\/[a-z0-9_-]+\/p\/[a-f0-9-]{36})$/;
const maxBytes = 1024 * 1024;

function eligible(req) {
  const h = req.headers;
  return (
    req.method === "GET" &&
    publicPage.test(req.url) &&
    !Object.keys(h).some((key) =>
      /^(cookie$|authorization$|proxy-authorization$|x-anivio-render$|rsc$|next-|if-|range$|purpose$|sec-purpose$|cache-control$|pragma$)/.test(
        key,
      ),
    ) &&
    (!h.accept || h.accept === "*/*" || h.accept.includes("text/html"))
  );
}

function render(port, path) {
  return new Promise((resolve, reject) => {
    const request = get(
      {
        hostname: "127.0.0.1",
        port,
        path,
        headers: { "x-anivio-render": "1", accept: "text/html" },
        signal: AbortSignal.timeout(15000),
      },
      (response) => {
        const h = response.headers;
        response.on("error", reject);
        if (
          response.statusCode !== 200 ||
          !h["content-type"]?.startsWith("text/html") ||
          h["set-cookie"] ||
          h["content-encoding"] ||
          h.location
        ) {
          response.resume();
          resolve(null);
          return;
        }
        const chunks = [];
        let bytes = 0;
        response.on("data", (chunk) => {
          bytes += chunk.length;
          if (bytes > maxBytes) {
            resolve(null);
            response.destroy();
            return;
          }
          chunks.push(chunk);
        });
        response.on("end", () => {
          const headers = { ...h, "content-length": String(bytes) };
          for (const name of [
            "connection",
            "keep-alive",
            "transfer-encoding",
            "trailer",
          ])
            delete headers[name];
          resolve({ headers, body: Buffer.concat(chunks) });
        });
      },
    );
    request.on("error", reject);
  });
}

export function createReaderServer(handle) {
  const pending = new Map();
  const server = createServer(async (req, res) => {
    if (!eligible(req)) return handle(req, res);
    const path = req.url;
    let job = pending.get(path);
    if (!job) {
      if (pending.size >= 32) return handle(req, res);
      job = render(server.address().port, path)
        .catch(() => null)
        .finally(() => pending.delete(path));
      pending.set(path, job);
    }
    const result = await job;
    if (res.destroyed) return;
    if (!result) return handle(req, res);
    res.writeHead(200, result.headers);
    res.end(result.body);
  });
  // Keep idle connections alive across bursts while the next page renders.
  server.keepAliveTimeout = 60_000;
  return server;
}

import { createReaderServer } from "./reader-server.mjs";

process.env.NODE_ENV = "production";
const { default: next } = await import("next");
const hostname = "127.0.0.1";
const port = Number(process.env.PORT || 3000);
const app = next({ dev: false, hostname, port });
await app.prepare();
createReaderServer(app.getRequestHandler()).listen(port, hostname, () => {
  console.log(`Anivio reader server listening on http://${hostname}:${port}`);
});

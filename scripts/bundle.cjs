const { readFileSync } = require("node:fs");
const { gzipSync } = require("node:zlib");
require("../.next/server/app/[[...path]]/page_client-reference-manifest.js");
const manifest = Object.values(global.__RSC_MANIFEST)[0];
const chunks = new Set([
  ...require("../.next/build-manifest.json").rootMainFiles,
  ...Object.values(manifest.clientModules)
    .flatMap((m) => m.chunks)
    .filter((f) => f.endsWith(".js")),
]);
const size = [...chunks].reduce(
  (sum, x) =>
    sum + gzipSync(readFileSync(".next/" + decodeURIComponent(x))).length,
  0,
);
console.log("Shared app route gzip estimate:", size, "bytes");
if (!chunks.size || size >= 180 * 1024) process.exitCode = 1;

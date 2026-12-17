import postgres from "postgres";
import { Redis } from "@upstash/redis";
import { S3Client, HeadBucketCommand } from "@aws-sdk/client-s3";
import { check } from "./environment.mjs";
import { migrations } from "./seed.mjs";
const env = check(process.env);
const sql = postgres(env.DATABASE_URL, {
  connect_timeout: 8,
  max: 1,
  prepare: false,
});
async function probe(name, fn) {
  try {
    await fn();
    console.log(name, "OK");
  } catch {
    console.error(name, "unavailable or not configured correctly");
    process.exitCode = 1;
  }
}
await probe("PostgreSQL schema", async () => {
  const applied = await sql`select name from migrations`;
  if (migrations().some(([name]) => !applied.some((r) => r.name === name)))
    throw Error();
  await sql`select id from visible_posts limit 1`;
});
await sql.end({ timeout: 2 });
await probe("Upstash", () => Redis.fromEnv().ping());
await probe("R2", () =>
  new S3Client({
    region: "auto",
    endpoint: "https://" + env.R2_ACCOUNT_ID + ".r2.cloudflarestorage.com",
    credentials: {
      accessKeyId: env.R2_ACCESS_KEY_ID,
      secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    },
  }).send(new HeadBucketCommand({ Bucket: env.R2_BUCKET })),
);
await probe("Tenrai", async () => {
  const result = await fetch(
    (env.TENRAI_BASE_URL || "https://api.tenrai.org/v1") + "/anime/1",
    { signal: AbortSignal.timeout(8000) },
  );
  if ((await result.json()).data?.mal_id !== 1) throw Error();
});

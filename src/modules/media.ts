import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import sharp from "sharp";
import { q, Query } from "@/lib/db";
import { redis } from "./metadata";
import { allow } from "@/lib/limits";
const env = process.env,
  Bucket = env.R2_BUCKET;
export const enabled = !!(
  Bucket &&
  env.R2_ACCESS_KEY_ID &&
  env.R2_SECRET_ACCESS_KEY &&
  env.R2_PUBLIC_URL &&
  env.R2_ACCOUNT_ID &&
  redis
);
const store = () =>
  new S3Client({
    region: "auto",
    endpoint: "https://" + env.R2_ACCOUNT_ID + ".r2.cloudflarestorage.com",
    credentials: {
      accessKeyId: env.R2_ACCESS_KEY_ID!,
      secretAccessKey: env.R2_SECRET_ACCESS_KEY!,
    },
  });
const cap = 5242880;
export async function signUpload(owner: string, type: string, size: number) {
  if (
    !enabled ||
    !redis ||
    !["image/jpeg", "image/png", "image/webp"].includes(type) ||
    !Number.isInteger(size) ||
    size < 1 ||
    size > cap
  )
    throw Error();
  const key = "uploads:" + owner;
  if (!(await allow(key, 10, 3600))) throw Error();
  const id = crypto.randomUUID(),
    Key = "staging/" + id;
  await q(
    "insert into uploads(id,owner_id,storage_key) values($1,$2,$3)",
    id,
    owner,
    Key,
  );
  return {
    id,
    url: await getSignedUrl(
      store(),
      new PutObjectCommand({
        Bucket,
        Key,
        ContentType: type,
        ContentLength: size,
      }),
      { expiresIn: 180 },
    ),
  };
}
export async function prepare(owner: string, f: FormData) {
  const ids = f.getAll("upload").map(String);
  if (ids.length > 4 || new Set(ids).size !== ids.length) throw Error();
  const files: {
    id: string;
    alt: string;
    info: { width: number; height: number; size: number };
    Key: string;
  }[] = [];
  for (const id of ids) {
    const alt = String(f.get("alt-" + id) || "").trim();
    if (!alt || alt.length > 500) throw Error();
    const [row] = await q(
      "select * from uploads where id=$1 and owner_id=$2",
      id,
      owner,
    );
    const result = await store().send(
      new GetObjectCommand({ Bucket, Key: row.storage_key }),
    );
    if (!result.ContentLength || result.ContentLength > cap) throw Error();
    const img = sharp(await result.Body!.transformToByteArray(), {
      limitInputPixels: 25000000,
    });
    if (!["jpeg", "png", "webp"].includes((await img.metadata()).format))
      throw Error();
    const { data, info } = await img
      .rotate()
      .resize({
        width: 1920,
        height: 1920,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp()
      .toBuffer({ resolveWithObject: true });
    if (data.length > cap) throw Error();
    const Key = "posts/" + crypto.randomUUID() + ".webp";
    // Keep an orphan sweep queued until the database commit claims this object.
    await q(
      "insert into jobs(kind,payload,run_after) values('cleanup',$1,now()+interval '1 day')",
      JSON.stringify({ key: Key }),
    );
    await store().send(
      new PutObjectCommand({
        Bucket,
        Key,
        Body: data,
        ContentType: "image/webp",
      }),
    );
    files.push({ id, alt, info, Key });
  }
  return async (run: Query, pid: string) => {
    for (const { id, alt, info, Key } of files) {
      if (
        !(
          await run(
            "delete from uploads where id=$1 and owner_id=$2 returning id",
            id,
            owner,
          )
        ).length
      )
        throw Error();
      await run(
        "delete from jobs where kind='cleanup' and payload->>'key'=$1",
        Key,
      );
      await run(
        "insert into post_media(post_id,storage_key,width,height,mime_type,size_bytes,alt_text) values($1,$2,$3,$4,'image/webp',$5,$6)",
        pid,
        Key,
        info.width,
        info.height,
        info.size,
        alt,
      );
      await run(
        "insert into jobs(kind,payload) values('cleanup',$1)",
        JSON.stringify({ key: "staging/" + id }),
      );
    }
  };
}
export async function cleanup() {
  if (!enabled) return;
  const claimed = await q(
    "update jobs set locked_at=now(),attempts=attempts+1 where id in (select id from jobs where kind='cleanup' and run_after<=now() and (locked_at is null or locked_at<now()-interval '15 minutes') limit 50 for update skip locked) returning *",
  );
  for (const job of claimed) {
    try {
      await store().send(
        new DeleteObjectCommand({ Bucket, Key: job.payload.key }),
      );
      await q("delete from jobs where id=$1", job.id);
    } catch {
      await q(
        "update jobs set locked_at=null,run_after=now()+interval '1 hour' where id=$1",
        job.id,
      );
    }
  }
}

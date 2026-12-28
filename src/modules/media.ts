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
import { isUuid } from "./controls";
const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const allowedFormats = new Set(["jpeg", "png", "webp"]);
const cap = 5242880;
function config() {
  const env = process.env;
  return {
    bucket: env.R2_BUCKET,
    accountId: env.R2_ACCOUNT_ID,
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    publicUrl: env.R2_PUBLIC_URL,
  };
}
export function isEnabled() {
  const c = config();
  return !!(
    c.bucket &&
    c.accessKeyId &&
    c.secretAccessKey &&
    c.publicUrl &&
    c.accountId &&
    redis
  );
}
const store = () => {
  const c = config();
  return new S3Client({
    region: "auto",
    endpoint: "https://" + c.accountId + ".r2.cloudflarestorage.com",
    credentials: {
      accessKeyId: c.accessKeyId!,
      secretAccessKey: c.secretAccessKey!,
    },
  });
};
export async function signUpload(owner: string, type: string, size: number) {
  const c = config();
  if (
    !isEnabled() ||
    !redis ||
    !allowedTypes.has(type) ||
    !Number.isInteger(size) ||
    size < 1 ||
    size > cap
  )
    throw Error("Invalid upload request");
  const key = "uploads:" + owner;
  if (!(await allow(key, 10, 3600))) throw Error("Upload rate limit exceeded");
  const id = crypto.randomUUID(),
    Key = "staging/" + id;
  await q(
    "insert into uploads(id,owner_id,storage_key) values($1,$2,$3)",
    id,
    owner,
    Key,
  );
  try {
    const url = await getSignedUrl(
      store(),
      new PutObjectCommand({
        Bucket: c.bucket,
        Key,
        ContentType: type,
        ContentLength: size,
      }),
      { expiresIn: 180 },
    );
    return { id, url };
  } catch (err) {
    await q("delete from uploads where id=$1 and owner_id=$2", id, owner).catch(
      () => {},
    );
    throw err;
  }
}
export async function prepare(owner: string, f: FormData) {
  const raw = f.getAll("upload");
  if (raw.length === 0) return async () => {};
  const c = config();
  if (!isEnabled()) throw Error("Uploads are disabled");
  if (raw.length > 4) throw Error("Too many uploads");
  const ids = raw.map((entry) => {
    if (typeof entry !== "string" || !isUuid(entry))
      throw Error("Invalid upload ID");
    return entry;
  });
  if (new Set(ids).size !== ids.length) throw Error("Duplicate upload ID");
  const files: {
    id: string;
    alt: string;
    info: { width: number; height: number; size: number };
    Key: string;
  }[] = [];
  for (const id of ids) {
    const rawAlt = f.get("alt-" + id);
    const alt = typeof rawAlt === "string" ? rawAlt.trim() : "";
    if (!alt || alt.length > 500) throw Error("Invalid alt text");
    const [row] = await q(
      "select * from uploads where id=$1 and owner_id=$2",
      id,
      owner,
    );
    if (!row) throw Error("Upload not found");
    const result = await store().send(
      new GetObjectCommand({ Bucket: c.bucket, Key: row.storage_key }),
    );
    if (!result.Body || !result.ContentLength || result.ContentLength > cap)
      throw Error("Invalid upload size");
    const bytes = await result.Body.transformToByteArray();
    if (bytes.byteLength < 1 || bytes.byteLength > cap)
      throw Error("Invalid upload size");
    const img = sharp(bytes, {
      limitInputPixels: 25000000,
    });
    const { format } = await img.metadata();
    if (!format || !allowedFormats.has(format))
      throw Error("Unsupported image format");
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
    if (data.length > cap) throw Error("Processed image too large");
    const Key = "posts/" + crypto.randomUUID() + ".webp";
    // Keep an orphan sweep queued until the database commit claims this object.
    await q(
      "insert into jobs(kind,payload,run_after) values('cleanup',$1,now()+interval '1 day')",
      JSON.stringify({ key: Key }),
    );
    await store().send(
      new PutObjectCommand({
        Bucket: c.bucket,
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
        throw Error("Upload already claimed or missing");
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
  if (!isEnabled()) return;
  const c = config();
  const claimed = await q(
    "update jobs set locked_at=now(),attempts=attempts+1 where id in (select id from jobs where kind='cleanup' and run_after<=now() and (locked_at is null or locked_at<now()-interval '15 minutes') limit 50 for update skip locked) returning *",
  );
  for (const job of claimed) {
    const key = job.payload?.key;
    if (
      typeof key !== "string" ||
      !/^(staging|posts)\/[a-zA-Z0-9-]+(?:\.webp)?$/.test(key)
    ) {
      await q(
        "update jobs set locked_at=null,run_after=now()+interval '1 hour' where id=$1",
        job.id,
      );
      continue;
    }
    try {
      await store().send(
        new DeleteObjectCommand({ Bucket: c.bucket, Key: key }),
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

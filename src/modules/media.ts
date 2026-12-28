import {
  attachImage,
  stagedKey,
  sweep,
  queueOrphan,
  validImage,
  maxBytes,
  type PreparedImage,
} from "./attachments";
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
  (env.R2_PUBLIC_URL || env.NODE_ENV === "development") &&
  env.R2_ACCOUNT_ID &&
  redis
);
const store = () =>
  new S3Client({
    region: "auto",
    requestChecksumCalculation: "WHEN_REQUIRED",
    endpoint: "https://" + env.R2_ACCOUNT_ID + ".r2.cloudflarestorage.com",
    credentials: {
      accessKeyId: env.R2_ACCESS_KEY_ID!,
      secretAccessKey: env.R2_SECRET_ACCESS_KEY!,
    },
  });

export async function previewImage(id: string) {
  if (
    env.NODE_ENV !== "development" ||
    !enabled ||
    env.R2_PUBLIC_URL ||
    !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)
  )
    return null;
  const [image] = await q(
    "select m.storage_key from post_media m join visible_posts p on p.id=m.post_id where m.id=$1 and not p.is_spoiler",
    id,
  );
  if (!image || !/^posts\/[a-f0-9-]{36}\.webp$/.test(image.storage_key))
    return null;
  const object = await store().send(
    new GetObjectCommand({ Bucket, Key: image.storage_key }),
  );
  if (
    !object.Body ||
    object.ContentType !== "image/webp" ||
    !validImage(object.ContentType, object.ContentLength ?? 0)
  )
    return null;
  return object.Body.transformToWebStream();
}
export async function signUpload(owner: string, type: string, size: number) {
  if (!enabled || !redis || !validImage(type, size)) throw Error();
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
      {
        expiresIn: 180,
        signableHeaders: new Set(["content-type", "content-length"]),
      },
    ),
  };
}
export async function prepare(owner: string, f: FormData) {
  const ids = f.getAll("upload").map(String);
  if (ids.length > 4 || new Set(ids).size !== ids.length) throw Error();
  if (ids.length && (!enabled || f.has("spoiler"))) throw Error();
  const files: PreparedImage[] = [];
  for (const id of ids) {
    const alt = String(f.get("alt-" + id) || "").trim();
    if (!alt || alt.length > 500) throw Error();
    const key = await stagedKey(q, owner, id);
    const result = await store().send(
      new GetObjectCommand({ Bucket, Key: key }),
    );
    if (
      !result.Body ||
      !validImage(result.ContentType || "", result.ContentLength || 0)
    )
      throw Error();
    const bytes = await result.Body.transformToByteArray();
    if (bytes.length !== result.ContentLength) throw Error();
    const img = sharp(bytes, { limitInputPixels: 25000000 });
    const meta = await img.metadata();
    if ("image/" + meta.format !== result.ContentType || (meta.pages ?? 1) > 1)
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
    if (data.length > maxBytes) throw Error();
    const Key = "posts/" + crypto.randomUUID() + ".webp";
    // Keep an orphan sweep queued until the database commit claims this object.
    await queueOrphan(q, Key);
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
    for (const file of files) await attachImage(run, owner, pid, file);
  };
}
export async function cleanup() {
  if (!enabled) return;
  await sweep(q, async (Key) => {
    await store().send(new DeleteObjectCommand({ Bucket, Key }));
  });
}

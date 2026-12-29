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
import { isUuid } from "./controls";
function config() {
  return {
    bucket: process.env.R2_BUCKET,
    accountId: process.env.R2_ACCOUNT_ID,
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
    publicUrl: process.env.R2_PUBLIC_URL,
  };
}
export function isEnabled() {
  const c = config();
  return !!(
    c.bucket &&
    c.accessKeyId &&
    c.secretAccessKey &&
    (c.publicUrl || process.env.NODE_ENV === "development") &&
    c.accountId &&
    redis
  );
}
const store = (c = config()) =>
  new S3Client({
    region: "auto",
    requestChecksumCalculation: "WHEN_REQUIRED",
    endpoint: "https://" + c.accountId + ".r2.cloudflarestorage.com",
    credentials: {
      accessKeyId: c.accessKeyId!,
      secretAccessKey: c.secretAccessKey!,
    },
  });

export async function previewImage(id: string) {
  const c = config();
  if (
    process.env.NODE_ENV !== "development" ||
    !isEnabled() ||
    c.publicUrl ||
    !isUuid(id)
  )
    return null;
  const [image] = await q(
    "select m.storage_key from post_media m join visible_posts p on p.id=m.post_id where m.id=$1 and not p.is_spoiler",
    id,
  );
  if (
    !image ||
    !/^posts\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.webp$/.test(
      image.storage_key,
    )
  )
    return null;
  const object = await store(c).send(
    new GetObjectCommand({ Bucket: c.bucket, Key: image.storage_key }),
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
  const c = config();
  if (!isEnabled() || !validImage(type, size))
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
      store(c),
      new PutObjectCommand({
        Bucket: c.bucket,
        Key,
        ContentType: type,
        ContentLength: size,
      }),
      {
        expiresIn: 180,
        signableHeaders: new Set(["content-type", "content-length"]),
      },
    );
    return { id, url };
  } catch (error) {
    await q("delete from uploads where id=$1 and owner_id=$2", id, owner).catch(
      () => {},
    );
    throw error;
  }
}
export async function prepare(owner: string, f: FormData) {
  const raw = f.getAll("upload");
  if (raw.length === 0) return async () => {};
  const c = config();
  if (!isEnabled()) throw Error("Uploads are disabled");
  if (f.has("spoiler")) throw Error("Spoiler posts cannot contain uploads");
  if (raw.length > 4) throw Error("Too many uploads");
  const ids = raw.map((entry) => {
    if (typeof entry !== "string" || !isUuid(entry))
      throw Error("Invalid upload ID");
    return entry;
  });
  if (new Set(ids).size !== ids.length) throw Error("Duplicate upload ID");
  const files: PreparedImage[] = [];
  for (const id of ids) {
    const rawAlt = f.get("alt-" + id);
    const alt = typeof rawAlt === "string" ? rawAlt.trim() : "";
    if (!alt || alt.length > 500) throw Error("Invalid alt text");
    const key = await stagedKey(q, owner, id);
    const result = await store(c).send(
      new GetObjectCommand({ Bucket: c.bucket, Key: key }),
    );
    if (
      !result.Body ||
      !result.ContentLength ||
      result.ContentLength > maxBytes
    )
      throw Error("Invalid upload size");
    if (!validImage(result.ContentType || "", result.ContentLength))
      throw Error("Unsupported image format");
    const bytes = await result.Body.transformToByteArray();
    if (bytes.byteLength !== result.ContentLength)
      throw Error("Invalid upload size");
    const img = sharp(bytes, { limitInputPixels: 25000000 });
    const meta = await img.metadata();
    if ("image/" + meta.format !== result.ContentType || (meta.pages ?? 1) > 1)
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
    if (data.length > maxBytes) throw Error("Processed image too large");
    const Key = "posts/" + crypto.randomUUID() + ".webp";
    // Keep an orphan sweep queued until the database commit claims this object.
    await queueOrphan(q, Key);
    await store(c).send(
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
    for (const file of files) await attachImage(run, owner, pid, file);
  };
}
export async function cleanup() {
  const c = config();
  if (!isEnabled()) return;
  await sweep(q, async (Key) => {
    await store(c).send(new DeleteObjectCommand({ Bucket: c.bucket, Key }));
  });
}

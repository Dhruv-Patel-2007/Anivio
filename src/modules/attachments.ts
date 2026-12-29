import type { Query } from "@/lib/db";

export const maxBytes = 5 * 1024 * 1024;
export function validImage(type: string, bytes: number) {
  return (
    ["image/jpeg", "image/png", "image/webp"].includes(type) &&
    Number.isInteger(bytes) &&
    bytes > 0 &&
    bytes <= maxBytes
  );
}

export async function stagedKey(run: Query, owner: string, id: string) {
  const [row] = await run(
    "select storage_key from uploads where id=$1 and owner_id=$2 and created_at>now()-interval '24 hours'",
    id,
    owner,
  );
  if (!row || row.storage_key !== "staging/" + id)
    throw Error("Upload unavailable");
  return row.storage_key as string;
}

export async function queueOrphan(run: Query, key: string) {
  await run(
    "insert into jobs(kind,payload,run_after) values('cleanup',jsonb_build_object('key',$1::text),now()+interval '1 day')",
    key,
  );
}

export type PreparedImage = {
  id: string;
  alt: string;
  info: { width: number; height: number; size: number };
  Key: string;
};
// Called inside the same transaction as the new post.
export async function attachImage(
  run: Query,
  owner: string,
  pid: string,
  { id, alt, info, Key }: PreparedImage,
) {
  const [claimed] = await run(
    `delete from uploads where id=$1 and owner_id=$2 and storage_key=$3
 and created_at>now()-interval '24 hours'
 and exists(select from posts where id=$4 and author_id=$2 and not is_spoiler and status='published')
 returning storage_key`,
    id,
    owner,
    "staging/" + id,
    pid,
  );
  if (!claimed) throw Error("Upload unavailable");
  const cancelled = await run(
    "delete from jobs where kind='cleanup' and payload->>'key'=$1 and locked_at is null returning id",
    Key,
  );
  if (!cancelled.length) throw Error("Image expired");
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
    "insert into jobs(kind,payload) values('cleanup',jsonb_build_object('key',$1::text))",
    claimed.storage_key,
  );
}

export async function expireUploads(run: Query) {
  await run(
    "with expired as (delete from uploads where created_at<=now()-interval '24 hours' returning storage_key) insert into jobs(kind,payload) select 'cleanup',jsonb_build_object('key',storage_key) from expired",
  );
}

export async function sweep(
  run: Query,
  remove: (key: string) => Promise<void>,
) {
  const jobs = await run(
    "update jobs set locked_at=now(),attempts=attempts+1 where id in (select id from jobs where kind='cleanup' and run_after<=now() and (locked_at is null or locked_at<now()-interval '15 minutes') order by run_after,id limit 50 for update skip locked) returning id,payload",
  );
  for (const job of jobs) {
    try {
      const payload =
        typeof job.payload === "string" ? JSON.parse(job.payload) : job.payload;
      const key = payload?.key;
      if (
        typeof key !== "string" ||
        !/^(?:staging\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}|posts\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.webp)$/.test(
          key,
        )
      )
        throw Error("Invalid cleanup key");
      // A legacy cleanup job may still reference an attached object.
      if (
        !key.startsWith("posts/") ||
        !(
          await run(
            "select 1 from post_media where storage_key=$1 limit 1",
            key,
          )
        ).length
      )
        await remove(key);
      await run("delete from jobs where id=$1", job.id);
    } catch {
      await run(
        "update jobs set locked_at=null,run_after=now()+interval '1 hour' where id=$1",
        job.id,
      );
    }
  }
}

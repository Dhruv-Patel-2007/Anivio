import assert from "node:assert/strict";
import type { Query } from "@/lib/db";
import {
  attachImage,
  stagedKey,
  queueOrphan,
  expireUploads,
  sweep,
} from "@/modules/attachments";

// Only use disposable tables. The deletion callback records keys in memory.
export async function attachmentCases(run: Query) {
  const [a, b] = await run(
    "insert into users(username) values('ImageOwner'),('ImageReader') returning id",
  );
  const [c] = await run(
    "insert into communities(slug,name,description,created_by) values('photo-club','Pictures','Test',$1) returning id",
    a.id,
  );
  const [post, hidden] = await run(
    "insert into posts(community_id,author_id,title,content,is_spoiler) values($1,$2,'Review','{}',false),($1,$2,'Secret','{}',true) returning id",
    c.id,
    a.id,
  );
  const id = crypto.randomUUID(),
    old = crypto.randomUUID(),
    Key = "posts/" + crypto.randomUUID() + ".webp";
  await run(
    "insert into uploads(id,owner_id,storage_key,created_at) values($1,$2,$3,now()),($4,$2,$5,now()-interval '25 hours')",
    id,
    a.id,
    "staging/" + id,
    old,
    "staging/" + old,
  );
  assert.equal(await stagedKey(run, a.id, id), "staging/" + id);
  await assert.rejects(stagedKey(run, b.id, id));
  await assert.rejects(stagedKey(run, a.id, old));
  const file = {
    id,
    Key,
    alt: "A sunny afternoon",
    info: { width: 100, height: 50, size: 321 },
  };
  await queueOrphan(run, Key);
  await assert.rejects(attachImage(run, b.id, post.id, file));
  await assert.rejects(attachImage(run, a.id, hidden.id, file));
  await attachImage(run, a.id, post.id, file);
  await assert.rejects(attachImage(run, a.id, post.id, file));
  assert.equal(
    (await run("select alt_text from post_media where post_id=$1", post.id))[0]
      .alt_text,
    file.alt,
  );
  assert.equal(
    (await run("select id from jobs where payload->>'key'=$1", Key)).length,
    0,
  );
  await expireUploads(run);
  assert.equal(
    (await run("select id from uploads where owner_id=$1", a.id)).length,
    0,
  );
  const orphan = "posts/" + crypto.randomUUID() + ".webp";
  await queueOrphan(run, orphan);
  await queueOrphan(run, Key);
  await run(
    "update jobs set run_after=now() where payload->>'key' in ($1,$2)",
    Key,
    orphan,
  );
  const removed = new Set<string>();
  await sweep(run, async (key) => {
    if (key === orphan) throw Error("Offline");
    removed.add(key);
  });
  assert.deepEqual(removed, new Set(["staging/" + id, "staging/" + old]));
  const [retry] = await run(
    "select attempts,locked_at,run_after>now() as delayed from jobs where payload->>'key'=$1",
    orphan,
  );
  assert.equal(retry.attempts, 1);
  assert.equal(retry.locked_at, null);
  assert.equal(retry.delayed, true);
  await run(
    "update jobs set run_after=now(),locked_at=now()-interval '16 minutes' where payload->>'key'=$1",
    orphan,
  );
  await sweep(run, async (key) => {
    removed.add(key);
  });
  assert.ok(removed.has(orphan) && !removed.has(Key));
}

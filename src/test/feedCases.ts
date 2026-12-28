import assert from "node:assert/strict";
import type { Query } from "@/lib/db";
import { feedPage, feedSort, sorts } from "@/modules/feed";

// Run only in disposable databases or a rollback-only temporary schema.
export async function feedCases(run: Query) {
  assert.equal(feedSort("invalid", "Best"), "Best");
  assert.equal(feedSort(undefined, "invalid"), "Hot");
  const [owner] = await run(
    "insert into users(username) values('FeedTester') returning id",
  );
  const [club, other] = await run(
    "insert into communities(slug,name,description,created_by) values('feed-one','First','Test',$1),('feed-two','Second','Test',$1) returning id",
    owner.id,
  );
  const scope = { kind: "community", id: club.id } as const;
  assert.equal((await feedPage(run, scope, "New")).rows.length, 0);
  await run(
    `insert into posts(community_id,author_id,title,content,content_text,is_spoiler,pinned,created_at,score,hot_rank,wilson_lower,status)
    select $1,$2,'Topic '||i,'{"text":"marker"}','marker',i=1,i=1,
    now()+case when i=2 then interval '1 minute' else interval '0' end,
    case when i=3 then 100 else 0 end,
    case when i=3 then hot_rank(100,now()) else 0 end,
    case when i=4 then wilson_lower(50,1) else 0 end,
    case when i=66 then 'filtered' when i=67 then 'removed' else 'published' end
    from generate_series(1,67) i`,
    club.id,
    owner.id,
  );
  const [pin] = await run(
    "select id from posts where community_id=$1 and pinned",
    club.id,
  );
  await run("insert into post_tags values($1,'anime',12345,'marker')", pin.id);
  await run(
    "insert into post_media(post_id,storage_key,width,height,mime_type,size_bytes,alt_text) values($1,'marker',1,1,'image/png',100,'marker')",
    pin.id,
  );
  const [foreign] = await run(
    "insert into posts(community_id,author_id,title,content) values($1,$2,'Other','{}') returning id",
    other.id,
    owner.id,
  );
  for (const sort of sorts) {
    const first = await feedPage(run, scope, sort);
    assert.equal(first.rows[0].id, pin.id);
    assert.equal(
      first.rows[1].title,
      { Hot: "Topic 3", New: "Topic 2", Best: "Topic 4" }[sort],
    );
    assert.ok(!JSON.stringify(first.rows[0]).includes("marker"));
    assert.equal(first.previous, undefined);
    const second = await feedPage(run, scope, sort, { after: first.next });
    const last = await feedPage(run, scope, sort, { after: second.next });
    assert.deepEqual(
      [first, second, last].map((p) => p.rows.length),
      [30, 30, 5],
    );
    assert.equal(last.next, undefined);
    const all = [...first.rows, ...second.rows, ...last.rows];
    assert.deepEqual(
      new Set(all.map((p) => p.title)),
      new Set(Array.from({ length: 65 }, (_, i) => "Topic " + (i + 1))),
    );
    const back = await feedPage(run, scope, sort, { before: last.previous });
    assert.deepEqual(
      back.rows.map((p) => p.id),
      second.rows.map((p) => p.id),
    );
    assert.equal(
      (await feedPage(run, scope, sort, { before: back.previous })).previous,
      undefined,
    );
    assert.ok(
      (await feedPage(run, scope, sort, { after: foreign.id })).restart,
    );
    assert.ok((await feedPage(run, scope, sort, { after: "bad" })).restart);
  }
  const detail = await feedPage(run, { kind: "post", id: pin.id }, "Hot");
  for (const field of ["content", "content_text", "media", "tags"])
    assert.equal(detail.rows[0][field], null);
  assert.equal(
    (await feedPage(run, { kind: "all" }, "New")).rows[0].id,
    pin.id,
  );
  await run("update posts set status='filtered' where id=$1", pin.id);
  assert.ok((await feedPage(run, scope, "Hot", { after: pin.id })).restart);
  await run("update users set is_shadowbanned=true where id=$1", owner.id);
  assert.equal((await feedPage(run, scope, "Hot")).rows.length, 0);
}

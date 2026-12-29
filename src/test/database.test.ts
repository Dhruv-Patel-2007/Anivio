import { test, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { ltree } from "@electric-sql/pglite/contrib/ltree";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { migrations, seed } from "../../scripts/seed.mjs";
import { insertCommunity } from "@/modules/community";
import { membershipCases } from "./membershipCases";
import { feedCases } from "./feedCases";
import { composerCases } from "./composerCases";
import { attachmentCases } from "./attachmentCases";
import { communityPage, directoryFilters, pageSize } from "@/modules/directory";
import { feedPage, feedPageSize } from "@/modules/feed";
test("seed, ranking, depth cap and duplicate vote constraint", async () => {
  const db = new PGlite({ extensions: { ltree, citext, pg_trgm } });
  try {
    for (const [, sql] of migrations()) await db.exec(sql);
    await db.exec(seed());
    await db.exec(seed());
    await db.transaction((tx) =>
      membershipCases(
        async (statement, ...args) =>
          (await tx.query<Record<string, unknown>>(statement, args)).rows,
      ),
    );
    const feedRollback = Symbol("feedRollback");
    await db
      .transaction(async (tx) => {
        const run = async (statement: string, ...args: unknown[]) =>
          (await tx.query<Record<string, unknown>>(statement, args)).rows;
        const [author] = (await run(
          "insert into users(username) values('FeedAuthor') returning id",
        )) as { id: string }[];
        const [shadow] = (await run(
          "insert into users(username,is_shadowbanned) values('FeedShadow',true) returning id",
        )) as { id: string }[];
        const [gone] = (await run(
          "insert into users(username,is_deleted) values(null,true) returning id",
        )) as { id: string }[];
        const [comm] = (await run(
          "insert into communities(slug,name,description,created_by) values('feed-test','Feed Test','Testing',$1) returning id",
          author.id,
        )) as { id: string }[];
        const [otherComm] = (await run(
          "insert into communities(slug,name,description,created_by) values('feed-other','Feed Other','Other',$1) returning id",
          author.id,
        )) as { id: string }[];
        const tiedTime = "2026-12-01T12:00:00.000Z";
        const [pinned] = (await run(
          "insert into posts(community_id,author_id,title,content,content_text,pinned,score,ups,downs,wilson_lower,hot_rank,created_at) values($1,$2,'Pinned older post','{}','pin body',true,-5,0,5,0,-10,'2025-01-01T00:00:00Z') returning id",
          comm.id,
          author.id,
        )) as { id: string }[];
        for (let i = 1; i <= 35; i++) {
          await run(
            "insert into posts(community_id,author_id,title,content,content_text,score,ups,downs,wilson_lower,hot_rank,created_at) values($1,$2,$3,'{}','body',5,5,0,wilson_lower(5,0),hot_rank(5,$4::timestamptz),$4::timestamptz)",
            comm.id,
            author.id,
            `Tied post ${i}`,
            tiedTime,
          );
        }
        const [bestWinner] = (await run(
          "insert into posts(community_id,author_id,title,content,content_text,score,ups,downs,wilson_lower,hot_rank,created_at) values($1,$2,'Best ratio post','{}','best body',80,85,5,wilson_lower(85,5),hot_rank(80,'2026-11-01T00:00:00Z'),'2026-11-01T00:00:00Z') returning id",
          comm.id,
          author.id,
        )) as { id: string }[];
        const [newest] = (await run(
          "insert into posts(community_id,author_id,title,content,content_text,score,ups,downs,wilson_lower,hot_rank,created_at) values($1,$2,'Newest post','{}','new body',0,0,0,0,hot_rank(0,now()+interval '1 hour'),now()+interval '1 hour') returning id",
          comm.id,
          author.id,
        )) as { id: string }[];
        const [filtered] = (await run(
          "insert into posts(community_id,author_id,title,content,content_text,status) values($1,$2,'Filtered post','{}','hidden','filtered') returning id",
          comm.id,
          author.id,
        )) as { id: string }[];
        const [removed] = (await run(
          "insert into posts(community_id,author_id,title,content,content_text,status) values($1,$2,'Removed post','{}','hidden','removed') returning id",
          comm.id,
          author.id,
        )) as { id: string }[];
        await run(
          "insert into posts(community_id,author_id,title,content,content_text) values($1,$2,'Shadow post','{}','hidden')",
          comm.id,
          shadow.id,
        );
        await run(
          "insert into posts(community_id,author_id,title,content,content_text) values($1,$2,'Deleted author post','{}','hidden')",
          comm.id,
          gone.id,
        );
        const [otherPost] = (await run(
          "insert into posts(community_id,author_id,title,content,content_text) values($1,$2,'Other community post','{}','other') returning id",
          otherComm.id,
          author.id,
        )) as { id: string }[];
        const [spoilerPost] = (await run(
          "insert into posts(community_id,author_id,title,content,content_text,is_spoiler) values($1,$2,'Spoiler post','{}','secret twist',true) returning id",
          comm.id,
          author.id,
        )) as { id: string }[];
        await run(
          "insert into post_media(post_id,storage_key,width,height,mime_type,size_bytes,alt_text) values($1,'posts/spoiler.webp',100,100,'image/webp',1000,'secret alt')",
          spoilerPost.id,
        );
        for (const sort of ["Hot", "New", "Best"] as const) {
          const scope = { kind: "community", id: comm.id } as const;
          const p1 = await feedPage(run, scope, sort);
          expect(p1.restart).toBe(false);
          expect(p1.rows).toHaveLength(feedPageSize);
          expect(p1.rows[0].id).toBe(pinned.id);
          expect(p1.next).toBeTruthy();
          if (sort === "New") expect(p1.rows[1].id).toBe(newest.id);
          if (sort === "Best") expect(p1.rows[1].id).toBe(bestWinner.id);
          const p2 = await feedPage(run, scope, sort, { after: p1.next });
          expect(p2.next).toBeFalsy();
          const combined = [...p1.rows, ...p2.rows];
          expect(combined).toHaveLength(39);
          expect(new Set(combined.map((r) => r.id)).size).toBe(39);
          const titles = combined.map((r) => r.title);
          for (const hidden of [
            "Filtered post",
            "Removed post",
            "Shadow post",
            "Deleted author post",
            "Other community post",
          ])
            expect(titles).not.toContain(hidden);
          const spoilerRow = combined.find((r) => r.id === spoilerPost.id);
          expect(spoilerRow?.media).toBeNull();
        }
        for (const badCursor of [filtered.id, removed.id, otherPost.id]) {
          const recovered = await feedPage(
            run,
            { kind: "community", id: comm.id },
            "Hot",
            { after: badCursor },
          );
          expect(recovered.restart).toBe(true);
          expect(recovered.rows[0].id).toBe(pinned.id);
        }
        throw feedRollback;
      })
      .catch((e) => {
        if (e !== feedRollback) throw e;
      });
    await db.transaction(async (tx) => {
      const [alice] = (
        await tx.query<{ id: string }>(
          "select id from users where username='GroupAlice'",
        )
      ).rows;
      const lookup = (
        params: Record<string, string>,
        viewer: string | null = alice.id,
      ) =>
        communityPage(
          async (statement, ...args) =>
            (await tx.query<Record<string, unknown>>(statement, args)).rows,
          viewer,
          directoryFilters(params),
        );
      expect(
        (await lookup({ scope: "joined" })).items.map((c) => c.slug),
      ).toEqual(["group-one"]);
      expect((await lookup({ scope: "joined" }, null)).items).toHaveLength(0);
      expect(
        (await lookup({ q: "/c/GROUP", scope: "discover" })).items.map(
          (c) => c.slug,
        ),
      ).toEqual(["group-two"]);
      await tx.query(
        "insert into communities(slug,name,description,created_by) select 'round-'||n,'Tie','Find 100%_here',$1 from generate_series(1,27) n",
        [alice.id],
      );
      const follow = (url: string) =>
        lookup(
          Object.fromEntries(new URL(url, "http://localhost").searchParams),
        );
      for (const sort of ["name", "popular", "new"]) {
        const first = await lookup({ sort, q: "100%_HERE" });
        expect(first.items).toHaveLength(pageSize);
        expect(first.prev).toBeNull();
        const second = await follow(first.next!);
        const last = await follow(second.next!);
        expect(last.next).toBeNull();
        expect(
          new Set(
            [...first.items, ...second.items, ...last.items].map((c) => c.id),
          ).size,
        ).toBe(27);
        expect((await follow(second.prev!)).items).toEqual(first.items);
        expect((await follow(last.prev!)).items).toEqual(second.items);
      }
    });
    const [creator] = (
      await db.query<{ id: string }>(
        "insert into users(username) values('Creator') returning id",
      )
    ).rows;
    const create = (slug: string) =>
      db.transaction((tx) =>
        insertCommunity(
          async (statement, ...args) =>
            (await tx.query<Record<string, unknown>>(statement, args)).rows,
          creator.id,
          { slug, title: "Club", body: "Testing" },
        ),
      );
    expect((await create("club-one"))?.message).toContain("72 hours");
    await db.exec(
      "update users set created_at=now()-interval '72 hours' where username='Creator'",
    );
    expect((await create("anime"))?.field).toBe("slug");
    expect(await create("club-one")).toBeUndefined();
    expect(await create("club-two")).toBeUndefined();
    expect((await create("club-three"))?.message).toContain("seven days");
    expect(
      (
        await db.query(
          "select count(*)::int n from communities c join community_members m on m.community_id=c.id and m.user_id=c.created_by where c.created_by=$1 and m.role='owner' and c.member_count=1",
          [creator.id],
        )
      ).rows,
    ).toEqual([{ n: 2 }]);
    await db.exec(
      "update communities set created_at=now()-interval '168 hours' where slug='club-one'",
    );
    expect(await create("club-three")).toBeUndefined();
    expect(
      (await db.query("select count(*)::int n from visible_posts")).rows,
    ).toEqual([{ n: 30 }]);
    expect(
      (await db.query("select wilson_lower(80,20)>wilson_lower(1,0) ok")).rows,
    ).toEqual([{ ok: true }]);
    const [{ id, author_id }] = (
      await db.query<{ id: string; author_id: string }>(
        "select * from posts limit 1",
      )
    ).rows;
    let parent: string | null = null;
    const insert = () =>
      db.query<{ id: string }>(
        "select add_comment($1,$2,$3,'reply',false) id",
        [id, author_id, parent],
      );
    for (let i = 0; i < 8; i++) parent = (await insert()).rows[0].id;
    await expect(insert()).rejects.toThrow(/depth/);
    const vote = () =>
      db.query(
        "insert into post_votes(user_id,post_id,value) values($1,$2,1)",
        [author_id, id],
      );
    await db.query(
      "insert into comments(post_id,author_id,path,depth,content) select $1,$2,nextval('comment_path_seq')::text::ltree,1,'test' from generate_series(1,992)",
      [id, author_id],
    );
    const all = await db.query(
      "select id,path from visible_comments where post_id=$1 order by path",
      [id],
    );
    expect(all.rows.length).toBe(1000);
    await db.query("insert into audit_log(actor_id,action) values($1,'test')", [
      author_id,
    ]);
    await expect(
      db.query("delete from audit_log where actor_id=$1", [author_id]),
    ).rejects.toThrow(/rewritten/);
    await vote();
    await expect(vote()).rejects.toThrow(/duplicate/);
    await db.transaction((tx) =>
      attachmentCases(
        async (statement, ...args) =>
          (await tx.query<Record<string, unknown>>(statement, args)).rows,
      ),
    );
    await db.transaction((tx) =>
      composerCases(
        async (statement, ...args) =>
          (await tx.query<Record<string, unknown>>(statement, args)).rows,
      ),
    );
    await db.transaction((tx) =>
      feedCases(
        async (statement, ...args) =>
          (await tx.query<Record<string, unknown>>(statement, args)).rows,
      ),
    );
  } finally {
    await db.close();
  }
}, 60000);

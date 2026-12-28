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

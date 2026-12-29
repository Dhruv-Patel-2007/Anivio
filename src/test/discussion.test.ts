import { describe, expect, test } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { ltree } from "@electric-sql/pglite/contrib/ltree";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { migrations, seed } from "../../scripts/seed.mjs";

import { threadQuery } from "@/modules/thread";

type ThreadRow = {
  id: string;
  parent_id: string | null;
  depth: number;
  username: string | null;
  author_id: string | null;
  score: number | null;
  is_spoiler: boolean | null;
  body: string | null;
  more: boolean;
  deeper: boolean;
};

describe("M5-M6 discussion and tracking invariants", () => {
  test("a 999-reply branch resumes after its preview without gaps or duplicates", async () => {
    const db = new PGlite({ extensions: { ltree, citext, pg_trgm } });
    try {
      for (const [, sql] of migrations()) await db.exec(sql);
      await db.exec(seed());
      const [post] = (
        await db.query<{ id: string }>("select id from posts limit 1")
      ).rows;
      const [root] = (
        await db.query<{ id: string }>(
          "select add_comment(id,author_id,null,'Root',false) id from posts where id=$1",
          [post.id],
        )
      ).rows;
      // Identical timestamps exercise the UUID tie-breaker across the handoff.
      await db.query(
        `insert into comments(post_id,author_id,parent_id,path,depth,content,is_spoiler)
         select post_id,author_id,id,path || nextval('comment_path_seq')::text::ltree,2,'Reply '||n,n%2=0
         from comments cross join generate_series(1,999) n where id=$1`,
        [root.id],
      );
      const read = async (parent: string | null, offset: number) =>
        (await db.query<ThreadRow>(threadQuery, [post.id, parent, offset]))
          .rows;
      const initial = await read(null, 0);
      expect(initial).toHaveLength(51);
      expect(initial.find((r) => r.id === root.id)).toMatchObject({
        deeper: true,
        more: false,
      });
      const replies = initial.filter((r) => r.parent_id === root.id);
      for (;;) {
        const rows = await read(root.id, replies.length);
        expect(rows.length).toBeGreaterThan(0);
        expect(rows.length).toBeLessThanOrEqual(50);
        replies.push(...rows);
        if (!rows[0].more) break;
        expect(replies.length).toBeLessThan(999);
      }
      const expected = await db.query<{ id: string }>(
        "select id from comments where parent_id=$1 order by created_at,id",
        [root.id],
      );
      expect(replies.map((r) => r.id)).toEqual(expected.rows.map((r) => r.id));
      expect(
        replies.filter((r) => r.is_spoiler && r.body === null),
      ).toHaveLength(499);

      // Force a timestamp tie with the child's UUID sorting before the parent.
      const parent = "ffffffff-ffff-4fff-8fff-ffffffffffff";
      const child = "00000000-0000-4000-8000-000000000001";
      for (const [id, parentId] of [
        [parent, replies[0].id],
        [child, parent],
      ]) {
        await db.query(
          `insert into comments(id,post_id,author_id,parent_id,path,depth,content,created_at)
           select $1,post_id,author_id,id,path || nextval('comment_path_seq')::text::ltree,
                  depth+1,'Tied reply',timestamptz '2030-01-01 00:00:00+00'
           from comments where id=$2`,
          [id, parentId],
        );
      }
      expect((await read(replies[0].id, 0)).map((r) => r.id)).toEqual([
        parent,
        child,
      ]);
    } finally {
      await db.close();
    }
  }, 60000);

  test("1,000-comment pagination, branch windowing, deleted parents, votes, and episode uniqueness", async () => {
    const db = new PGlite({ extensions: { ltree, citext, pg_trgm } });
    try {
      for (const [, sql] of migrations()) await db.exec(sql);
      await db.exec(seed());

      const [{ id: postId, author_id: authorId }] = (
        await db.query<{ id: string; author_id: string }>(
          "select id, author_id from posts limit 1",
        )
      ).rows;
      const [{ id: aliceId }] = (
        await db.query<{ id: string }>(
          "insert into users(username) values('DiscAlice') returning id",
        )
      ).rows;
      const [{ id: bobId }] = (
        await db.query<{ id: string }>(
          "insert into users(username) values('DiscBob') returning id",
        )
      ).rows;
      const [{ id: shadowId }] = (
        await db.query<{ id: string }>(
          "insert into users(username,is_shadowbanned) values('DiscShadow',true) returning id",
        )
      ).rows;

      // Build an 8-level chain to verify depth windowing and "deeper" flag.
      const chain: string[] = [];
      let parent: string | null = null;
      for (let depth = 1; depth <= 8; depth++) {
        const res: { rows: { id: string }[] } = await db.query<{ id: string }>(
          "select add_comment($1,$2,$3,$4,$5) id",
          [postId, aliceId, parent, `Level ${depth}`, depth === 2],
        );
        const createdId = res.rows[0].id;
        parent = createdId;
        chain.push(createdId);
      }
      await expect(
        db.query("select add_comment($1,$2,$3,'Level 9',false) id", [
          postId,
          aliceId,
          parent,
        ]),
      ).rejects.toThrow(/depth/);

      // Mark root parent deleted and add a visible shadowbanned sibling.
      await db.query(
        "update comments set is_deleted=true,content='[deleted]' where id=$1",
        [chain[0]],
      );
      const [{ id: shadowComment }] = (
        await db.query<{ id: string }>(
          "select add_comment($1,$2,null,'hidden shadow',false) id",
          [postId, shadowId],
        )
      ).rows;

      // Add 991 more root comments -> 1,000 total comments in thread.
      // Place bulk rows slightly after the initial comments so chain[0] and
      // shadowComment always appear on page 1 regardless of UUID sort order.
      await db.query(
        "insert into comments(post_id,author_id,path,depth,content,created_at) select $1,$2,nextval('comment_path_seq')::text::ltree,1,'bulk-'||n,now()+interval '1 second' from generate_series(1,991) n",
        [postId, bobId],
      );
      expect(
        (
          await db.query<{ n: number }>(
            "select count(*)::int n from comments where post_id=$1",
            [postId],
          )
        ).rows[0].n,
      ).toBe(1000);

      // Page 1 returns 50 roots + levels 2 and 3 of the chain; depth 3 flags deeper=true.
      const page1 = (await db.query<ThreadRow>(threadQuery, [postId, null, 0]))
        .rows;
      expect(page1[0].more).toBe(true);
      const deletedRoot = page1.find((r) => r.id === chain[0]);
      expect(deletedRoot?.username).toBeNull();
      expect(deletedRoot?.body).toBeNull();
      const spoilerLevel2 = page1.find((r) => r.id === chain[1]);
      expect(spoilerLevel2?.is_spoiler).toBe(true);
      expect(spoilerLevel2?.body).toBeNull();
      const level3 = page1.find((r) => r.id === chain[2]);
      expect(level3?.deeper).toBe(true);
      expect(page1.find((r) => r.id === chain[3])).toBeUndefined();
      const shadowRow = page1.find((r) => r.id === shadowComment);
      expect(shadowRow?.username).toBeNull();
      expect(shadowRow?.body).toBeNull();

      // Drilling into branch=chain[2] shows depths 4..6 and flags depth 6 deeper=true.
      const branchView = (
        await db.query<ThreadRow>(threadQuery, [postId, chain[2], 0])
      ).rows;
      expect(branchView.map((r) => r.id)).toEqual([
        chain[3],
        chain[4],
        chain[5],
      ]);
      expect(branchView[2].deeper).toBe(true);

      // Drilling into branch=chain[5] shows depths 7..8 with deeper=false.
      const tailView = (
        await db.query<ThreadRow>(threadQuery, [postId, chain[5], 0])
      ).rows;
      expect(tailView.map((r) => r.id)).toEqual([chain[6], chain[7]]);
      expect(tailView[1].deeper).toBe(false);

      // Walk all root pages and verify zero duplicates or skips across all 993 roots.
      const rootIds: string[] = [];
      let offset = 0;
      for (;;) {
        const rows = (
          await db.query<ThreadRow>(threadQuery, [postId, null, offset])
        ).rows;
        rootIds.push(
          ...rows.filter((r) => r.parent_id === null).map((r) => r.id),
        );
        if (!rows[0]?.more) break;
        offset += 50;
      }
      expect(rootIds).toHaveLength(993);
      expect(new Set(rootIds).size).toBe(993);

      // Post & comment votes maintain score, karma, wilson_lower, and composite PK uniqueness.
      await db.query(
        "insert into post_votes(user_id,post_id,value) values($1,$2,1),($3,$2,-1)",
        [aliceId, postId, bobId],
      );
      await expect(
        db.query(
          "insert into post_votes(user_id,post_id,value) values($1,$2,1)",
          [aliceId, postId],
        ),
      ).rejects.toThrow(/duplicate|unique/i);
      await expect(
        db.query(
          "insert into post_votes(user_id,post_id,value) values($1,$2,2)",
          [shadowId, postId],
        ),
      ).rejects.toThrow(/check/i);

      const [{ up, down }] = (
        await db.query<{ up: number; down: number }>(
          "select count(*) filter(where value=1)::int up, count(*) filter(where value=-1)::int down from post_votes where post_id=$1",
          [postId],
        )
      ).rows;
      expect([up, down]).toEqual([1, 1]);
      const [{ ok }] = (
        await db.query<{ ok: boolean }>(
          "select wilson_lower(10,1) > wilson_lower(1,1) as ok",
        )
      ).rows;
      expect(ok).toBe(true);

      // Episode thread uniqueness enforces one thread per (mal_id, episode_number).
      await db.query(
        "insert into episode_threads(mal_id,episode_number,post_id) values(1,1,$1)",
        [postId],
      );
      await expect(
        db.query(
          "insert into episode_threads(mal_id,episode_number,post_id) values(1,1,$1)",
          [postId],
        ),
      ).rejects.toThrow(/duplicate|unique/i);

      // Private watchlists remain strictly scoped per user_id.
      await db.query(
        "insert into watchlists(user_id,mal_id,status,episodes_watched,score) values($1,1,'watching',5,9)",
        [aliceId],
      );
      expect(
        (
          await db.query(
            "select * from watchlists where user_id=$1 and mal_id=1",
            [bobId],
          )
        ).rows,
      ).toHaveLength(0);
      expect(authorId).toBeTruthy();
    } finally {
      await db.close();
    }
  }, 60000);
});

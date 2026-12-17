import { test, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { ltree } from "@electric-sql/pglite/contrib/ltree";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { migrations, seed } from "../../scripts/seed.mjs";
test("seed, ranking, depth cap and duplicate vote constraint", async () => {
  const db = new PGlite({ extensions: { ltree, citext, pg_trgm } });
  try {
    for (const [, sql] of migrations()) await db.exec(sql);
    await db.exec(seed());
    await db.exec(seed());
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
  } finally {
    await db.close();
  }
}, 60000);

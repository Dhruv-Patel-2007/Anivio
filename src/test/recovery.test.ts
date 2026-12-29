import { PGlite } from "@electric-sql/pglite";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { ltree } from "@electric-sql/pglite/contrib/ltree";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { expect, test } from "vitest";
import { migrations, seed } from "../../scripts/seed.mjs";
import { threadQuery } from "@/modules/thread";

test("an isolated snapshot restores the thread, visibility and watchlist ownership", async () => {
  const extensions = { citext, ltree, pg_trgm };
  const source = new PGlite({ extensions });
  let snapshot: Blob;
  let postId: string;
  try {
    for (const [, sql] of migrations()) await source.exec(sql);
    await source.exec(seed());
    await source.exec(`
      insert into users(username) values ('TestReader'), ('TestWriter');
      insert into watchlists(user_id,mal_id,status,episodes_watched)
        select id,1,'watching',3 from users where username='TestReader';
    `);
    const [post] = (
      await source.query<{ id: string }>(
        "select id from visible_posts order by created_at,id limit 1",
      )
    ).rows;
    postId = post.id;
    await source.query(
      `select add_comment($1,id,add_comment($1,id,null,'Parent',false),'Hidden reply',true)
       from users where username='TestWriter'`,
      [postId],
    );
    snapshot = await source.dumpDataDir();
    await source.exec("delete from watchlists");
  } finally {
    await source.close();
  }
  const restored = new PGlite({ extensions, loadDataDir: snapshot });
  try {
    const rows = (
      await restored.query<{
        id: string;
        parent_id: string | null;
        body: string | null;
        is_spoiler: boolean;
      }>(threadQuery, [postId, null, 0])
    ).rows;
    expect(rows).toHaveLength(2);
    const parent = rows.find((row) => !row.parent_id);
    expect(parent?.body).toBe("Parent");
    expect(rows).toContainEqual(
      expect.objectContaining({
        parent_id: parent?.id,
        is_spoiler: true,
        body: null,
      }),
    );
    expect(
      (
        await restored.query(`
      select username,episodes_watched from users left join watchlists on user_id=users.id
      where username in ('TestReader','TestWriter') order by username
    `)
      ).rows,
    ).toEqual([
      { username: "TestReader", episodes_watched: 3 },
      { username: "TestWriter", episodes_watched: null },
    ]);
    await restored.exec(seed());
    expect(
      (await restored.query("select count(*)::int n from visible_posts")).rows,
    ).toEqual([{ n: 30 }]);
  } finally {
    await restored.close();
  }
}, 60000);

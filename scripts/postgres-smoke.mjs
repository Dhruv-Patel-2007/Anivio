import postgres from "postgres";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
if (!process.env.TEST_DATABASE_URL)
  throw Error("A disposable TEST_DATABASE_URL is required");
const db = postgres(process.env.TEST_DATABASE_URL);
const run = randomUUID();
try {
  const [{ id }] = await db`select id from posts limit 1`;
  assert(id);
  const [{ uid }] =
    await db`insert into users(username) values(${"test_" + run.slice(0, 12)}) returning id uid`;
  const results = await Promise.all(
    Array.from(
      { length: 32 },
      () => db`select add_comment(${id},${uid},null,'test',false) id`,
    ),
  );
  assert.equal(new Set(results.map((r) => r[0].id)).size, 32);
  assert.equal(
    (await db`select distinct path from comments where author_id=${uid}`)
      .length,
    32,
  );
  await Promise.all(
    Array.from(
      { length: 10 },
      () =>
        db`insert into post_votes(user_id,post_id,value) values(${uid},${id},1) on conflict do nothing`,
    ),
  );
  assert.equal(
    (await db`select * from post_votes where user_id=${uid}`).length,
    1,
  );
  console.log("PostgreSQL concurrency checks passed");
} finally {
  await db.end();
}

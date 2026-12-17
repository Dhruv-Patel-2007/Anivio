import fs from "node:fs";
import postgres from "postgres";
export const migrations = () =>
  fs
    .readdirSync("drizzle")
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => [
      f,
      fs.readFileSync("drizzle/" + f, "utf8").replace(/^\uFEFF/, ""),
    ]);
export function seed() {
  let anime = JSON.parse(
    fs.readFileSync("src/modules/metadata/sample.json", "utf8"),
  );
  let names = [
    "anime",
    "seasonal",
    "reviews",
    "animation",
    "recommendations",
    "soundtracks",
    "manga",
    "episodes",
  ];
  let prompts = [
    "Which scene best introduces the world of ",
    "What sets the pacing apart in ",
    "Who deserves a side story in ",
    "What would you recommend after ",
    "How does the opening set the tone for ",
  ];
  return (
    `insert into users(username) values('Anivio') on conflict do nothing;
insert into communities(slug,name,description,created_by) select slug,initcap(slug),'Share your thoughts on '||slug||'. Be kind and mark spoilers.',id from users cross join unnest(array[${names.map((n) => "'" + n + "'")}]) slug where username='Anivio' on conflict do nothing;
insert into community_members select id,created_by,'owner',now() from communities where created_by=(select id from users where username='Anivio') on conflict do nothing;` +
    Array.from({ length: 30 }, (_, i) => {
      let a = anime[i % anime.length],
        title = (
          prompts[(i + Math.floor(i / anime.length)) % 5] +
          a.title +
          "?"
        ).replaceAll("'", "''");
      return `with added as (insert into posts(community_id,author_id,title,content,content_text,linked_mal_id) select id,created_by,'${title}','{}','Share your take below. Please mark any spoilers.',${a.id} from communities where slug='${names[i % 7]}' and not exists(select from posts where title='${title}') returning id) insert into post_tags select id,'anime',${a.id},'${a.title.replaceAll("'", "''")}' from added;`;
    }).join("\n")
  );
}
if (process.argv[1]?.endsWith("seed.mjs")) {
  if (!process.env.DATABASE_URL) throw Error("Set DATABASE_URL");
  const sql = postgres(process.env.DATABASE_URL);
  await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(6214073)`;
    await tx`create table if not exists migrations(name text primary key)`;
    for (const [name, ddl] of migrations())
      if (!(await tx`select from migrations where name=${name}`).length) {
        await tx.unsafe(ddl);
        await tx`insert into migrations values(${name})`;
      }
    await tx.unsafe(seed());
  });
  await sql.end();
}

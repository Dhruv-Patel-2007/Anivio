import type { Query } from "@/lib/db";
import type { Block, parseDoc } from "./document";

export type Submission = ReturnType<typeof parseDoc> & {
  title: string;
  slug: string;
  edit: string;
  spoiler: boolean;
  expectedUser: string;
};

// Caller supplies the authenticated actor independently of the submitted form.
export async function storePost(
  run: Query,
  actor: string,
  input: Submission,
  catalogueTitle: (id: number) => string | undefined,
) {
  const { title, slug, edit, spoiler, doc, text, ids } = input;
  if (
    actor !== input.expectedUser ||
    title.trim().length < 3 ||
    title.length > 300 ||
    !text ||
    Buffer.byteLength(text) > 50000
  )
    throw Error("Invalid post");
  const [user] = await run(
    "select role from users where id=$1 and username is not null and not is_deleted for share",
    actor,
  );
  const [group] = await run("select id from communities where slug=$1", slug);
  if (!user || !group) throw Error("Unavailable");
  const [member] = await run(
    "select role from community_members where community_id=$1 and user_id=$2 for share",
    group.id,
    actor,
  );
  const admin = user.role === "admin";
  if (!member && !(edit && admin)) throw Error("Membership required");
  if (edit) {
    const [post] = await run(
      "select author_id,locked,status,created_at>=now()-interval '24 hours' as recent from posts where id=$1 and community_id=$2 for update",
      edit,
      group.id,
    );
    const mod = admin || ["owner", "moderator"].includes(member?.role);
    if (
      !post ||
      post.status !== "published" ||
      (!mod && (post.author_id !== actor || post.locked || !post.recent))
    )
      throw Error("Edit unavailable");
  }
  const labels = new Map<number, string>();
  if (ids.length) {
    const matches = await run(
      `select distinct on (obj->>'id') obj->>'id' id,obj->>'title' title
     from provider_snapshots,jsonb_array_elements(payload->'items') obj
     where obj->>'id' in (select jsonb_array_elements_text($1::text::jsonb)) order by obj->>'id',fetched_at desc`,
      JSON.stringify(ids),
    );
    for (const row of matches) labels.set(Number(row.id), row.title);
    for (const id of ids) {
      const label = labels.get(id) || catalogueTitle(id);
      if (!label) throw Error("Unknown anime");
      labels.set(id, label);
    }
    function canonicalize(block: Block) {
      if (block.type === "animeTag")
        block.attrs!.label = labels.get(block.attrs!.id!);
      block.content?.forEach(canonicalize);
    }
    canonicalize(doc);
  }
  const content = JSON.stringify(doc);
  if (Buffer.byteLength(content) > 51200) throw Error("Document too large");
  let pid = edit;
  if (edit) {
    await run(
      "update posts set title=$1,content=$2::text::jsonb,content_text=$3,is_spoiler=$4,edited_at=now() where id=$5",
      title,
      content,
      text,
      spoiler,
      edit,
    );
    await run(
      "delete from post_tags where post_id=$1 and entity_type='anime'",
      edit,
    );
  } else {
    const [row] = await run(
      "insert into posts(community_id,author_id,title,content,content_text,is_spoiler,hot_rank) values($1,$2,$3,$4::text::jsonb,$5,$6,hot_rank(0,now())) returning id",
      group.id,
      actor,
      title,
      content,
      text,
      spoiler,
    );
    pid = row.id;
  }
  if (ids.length)
    await run(
      "insert into post_tags(post_id,entity_type,entity_id,display_label) select $1,'anime',id,label from jsonb_to_recordset($2::text::jsonb) as tags(id integer,label text)",
      pid,
      JSON.stringify(ids.map((id) => ({ id, label: labels.get(id) }))),
    );
  return pid;
}

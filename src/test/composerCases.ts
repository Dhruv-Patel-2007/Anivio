import assert from "node:assert/strict";
import type { Query } from "@/lib/db";
import { storePost, type Submission } from "@/modules/composer";
import { parseDoc } from "@/modules/document";

// Only run against disposable PGlite or rollback-only temporary tables.
export async function composerCases(run: Query) {
  const [alice, bob] = await run(
    "insert into users(username) values('ComposeAlice'),('ComposeBob') returning id",
  );
  const [club] = await run(
    "insert into communities(slug,name,description,created_by) values('write-club','Writers','Test',$1) returning id",
    alice.id,
  );
  await run(
    "insert into community_members(community_id,user_id) values($1,$2)",
    club.id,
    alice.id,
  );
  await run(
    "insert into provider_snapshots(cache_key,provider,payload) values('composer-test','test',$1::text::jsonb)",
    JSON.stringify({ items: [{ id: 9211, title: "Catalogue title" }] }),
  );
  const tag = {
    type: "animeTag",
    attrs: { id: 9211, label: "Untrusted label" },
  };
  const input: Submission = {
    title: "My review",
    expectedUser: alice.id,
    slug: "write-club",
    edit: "",
    spoiler: true,
    ...parseDoc(
      JSON.stringify({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [tag, { type: "text", text: " vs " }, tag],
          },
        ],
      }),
    ),
  };
  const write = (actor: string, changes: Partial<Submission> = {}) =>
    storePost(run, actor, { ...input, ...changes }, () => undefined);
  await assert.rejects(write(bob.id, { expectedUser: bob.id }), /Membership/);
  await run(
    "insert into community_members(community_id,user_id) values($1,$2)",
    club.id,
    bob.id,
  );
  await assert.rejects(write(bob.id), /Invalid post/);
  await assert.rejects(write(alice.id, { ids: [999999] }), /Unknown anime/);
  const pid = await write(alice.id);
  const [saved] = await run("select * from posts where id=$1", pid);
  assert.equal(saved.content_text, "@[9211] vs @[9211]");
  assert.equal(
    saved.content.content[0].content[0].attrs.label,
    "Catalogue title",
  );
  assert.equal(saved.is_spoiler, true);
  const tags = await run(
    "select display_label from post_tags where post_id=$1",
    pid,
  );
  assert.equal(tags.length, 1);
  assert.equal(tags[0].display_label, "Catalogue title");
  await assert.rejects(
    write(bob.id, { expectedUser: bob.id, edit: pid, title: "Overwrite" }),
    /Edit unavailable/,
  );
  assert.equal(
    (await run("select title from posts where id=$1", pid))[0].title,
    input.title,
  );
  const replacement = parseDoc(
    JSON.stringify({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Revised" }] },
      ],
    }),
  );
  assert.equal(
    await write(alice.id, { ...replacement, edit: pid, spoiler: false }),
    pid,
  );
  assert.equal(
    (await run("select * from post_tags where post_id=$1", pid)).length,
    0,
  );
  const [updated] = await run(
    "select content_text,is_spoiler from posts where id=$1",
    pid,
  );
  assert.equal(updated.content_text, "Revised");
  assert.equal(updated.is_spoiler, false);
  await run("update posts set locked=true where id=$1", pid);
  await assert.rejects(write(alice.id, { edit: pid }), /Edit unavailable/);
  assert.equal(
    (await run("select id from posts where community_id=$1", club.id)).length,
    1,
  );
}

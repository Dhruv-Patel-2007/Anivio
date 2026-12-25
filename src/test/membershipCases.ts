import assert from "node:assert/strict";
import type { Query } from "@/lib/db";
import {
  canModerate,
  setCommunityRole,
  setMembership,
} from "@/modules/membership";

// Run only in a disposable database or connection-local temporary tables.
export async function membershipCases(run: Query) {
  const account = async (name: string) =>
    (await run("insert into users(username) values($1) returning id", name))[0]
      .id;
  const alice = await account("GroupAlice"),
    bob = await account("GroupBob"),
    cara = await account("GroupCara");
  const group = async (slug: string, creator: string) => {
    const [row] = await run(
      "insert into communities(slug,name,description,created_by) values($1,$2,'Test',$3) returning id",
      slug,
      slug,
      creator,
    );
    await run(
      "insert into community_members(community_id,user_id,role) values($1,$2,'owner')",
      row.id,
      creator,
    );
    return row.id;
  };
  const a = await group("group-one", alice),
    b = await group("group-two", cara);
  const check = async (id: string, n: number) => {
    const [row] = await run(
      "select member_count,(select count(*)::int from community_members where community_id=$1) as actual from communities where id=$1",
      id,
    );
    assert.equal(row.member_count, n);
    assert.equal(row.actual, n);
  };
  assert.equal(await setMembership(run, alice, a, false), false);
  assert.equal(await setMembership(run, bob, a, true), true);
  assert.equal(await setMembership(run, bob, a, true), true);
  await check(a, 2);
  assert.equal(await canModerate(run, bob, a), false);
  assert.equal(
    await setCommunityRole(run, bob, a, "GroupBob", "moderator"),
    false,
  );
  assert.equal(
    await setCommunityRole(run, alice, a, "GroupCara", "moderator"),
    false,
  );
  assert.equal(
    await setCommunityRole(run, alice, a, "GroupBob", "owner"),
    false,
  );
  assert.equal(
    await setCommunityRole(run, alice, a, "GroupAlice", "member"),
    false,
  );
  assert.equal(await setMembership(run, bob, b, true), true);
  assert.equal(
    await setCommunityRole(run, alice, b, "GroupBob", "moderator"),
    false,
  );
  assert.equal(
    await setCommunityRole(run, alice, a, "GroupBob", "moderator"),
    true,
  );
  assert.equal(await canModerate(run, bob, a), true);
  assert.equal(await canModerate(run, bob, b), false);
  assert.equal(await setMembership(run, bob, a, false), false);
  assert.equal(
    await setCommunityRole(run, bob, a, "GroupAlice", "member"),
    false,
  );
  assert.equal(
    await setCommunityRole(run, alice, a, "GroupBob", "member"),
    true,
  );
  assert.equal(await canModerate(run, bob, a), false);
  assert.equal(await setMembership(run, bob, a, false), true);
  assert.equal(await setMembership(run, bob, a, false), true);
  await check(a, 1);
  await check(b, 2);
  assert.equal(await canModerate(run, alice, a), true);
  assert.equal(await canModerate(run, cara, b), true);
  const [log] = await run(
    "select count(*)::int as n from audit_log where action='community_role' and actor_id=$1",
    alice,
  );
  assert.equal(log.n, 2);
}

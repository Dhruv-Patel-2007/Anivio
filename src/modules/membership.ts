import type { Query } from "@/lib/db";

export type MembershipRole = "member" | "moderator" | "owner";

// Each operation runs in a transaction. Lock the actor before the community,
// matching account deletion, then count only after the membership write.
async function lockCommunity(run: Query, actor: string, community: string) {
  const [viewer] = await run(
    "select id from users where id=$1 and not is_deleted and username is not null for share",
    actor,
  );
  if (!viewer) return false;
  const [group] = await run(
    "select id from communities where id=$1 for update",
    community,
  );
  return !!group;
}

export async function setMembership(
  run: Query,
  actor: string,
  community: string,
  join: boolean,
) {
  if (
    typeof join !== "boolean" ||
    !(await lockCommunity(run, actor, community))
  )
    return false;
  const [current] = await run(
    "select role from community_members where community_id=$1 and user_id=$2",
    community,
    actor,
  );
  if (current && current.role !== "member") return join;
  if (join) {
    await run(
      "insert into community_members(community_id,user_id) values($1,$2) on conflict do nothing",
      community,
      actor,
    );
  } else {
    await run(
      "delete from community_members where community_id=$1 and user_id=$2 and role='member'",
      community,
      actor,
    );
  }
  await run(
    "update communities set member_count=(select count(*) from community_members where community_id=$1) where id=$1",
    community,
  );
  return true;
}

export async function setCommunityRole(
  run: Query,
  actor: string,
  community: string,
  username: string,
  role: string,
) {
  if (
    (role !== "member" && role !== "moderator") ||
    !(await lockCommunity(run, actor, community))
  )
    return false;
  const [owner] = await run(
    "select 1 from community_members where community_id=$1 and user_id=$2 and role='owner' for share",
    community,
    actor,
  );
  if (!owner) return false;
  const [changed] = await run(
    `update community_members m set role=$3 from users u
     where m.community_id=$1 and m.user_id=u.id and u.username=$2 and not u.is_deleted
     and m.role=$4 and m.user_id<>$5 returning m.user_id`,
    community,
    username,
    role,
    role === "moderator" ? "member" : "moderator",
    actor,
  );
  if (!changed) return false;
  await run(
    "insert into audit_log(actor_id,action,metadata) values($1,'community_role',$2)",
    actor,
    JSON.stringify({ community, user: changed.user_id, role }),
  );
  return true;
}

export async function canModerate(
  run: Query,
  actor: string,
  community: string,
) {
  const [permission] = await run(
    "select 1 from community_members where community_id=$1 and user_id=$2 and role in ('owner','moderator') for share",
    community,
    actor,
  );
  return !!permission;
}

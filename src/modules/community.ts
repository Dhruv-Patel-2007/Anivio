import type { Query } from "@/lib/db";

export function canCreateCommunity(createdAt: Date | string, now = Date.now()) {
  return now - new Date(createdAt).getTime() >= 72 * 60 * 60 * 1000;
}

export type CommunityDraft = { slug: string; title: string; body: string };
export type CreationIssue = { field?: keyof CommunityDraft; message: string };

export function validateCommunity({
  slug,
  title,
  body,
}: CommunityDraft): CreationIssue | undefined {
  if (!/^[a-z0-9-]{3,24}$/.test(slug))
    return {
      field: "slug",
      message: "Use 3–24 lowercase letters, digits or hyphens for the slug.",
    };
  if (slug === "create")
    return {
      field: "slug",
      message: "This slug is reserved. Choose another slug.",
    };
  if (!title.trim() || Array.from(title).length > 50)
    return {
      field: "title",
      message: "Enter a community name of 1–50 characters.",
    };
  if (!body.trim()) return { field: "body", message: "Enter a description." };
}

// Run inside one transaction. Serialize the rolling quota check per creator.
export async function insertCommunity(
  run: Query,
  uid: string,
  draft: CommunityDraft,
): Promise<CreationIssue | undefined> {
  const issue = validateCommunity(draft);
  if (issue) return issue;
  const [owner] = await run(
    "select id from users where id=$1 and not is_deleted and username is not null and created_at<=now()-interval '72 hours' for update",
    uid,
  );
  if (!owner)
    return {
      message: "Sign in with an account that is at least 72 hours old.",
    };
  const [quota] = await run(
    "select count(*)>=2 as full from communities where created_by=$1 and created_at>now()-interval '168 hours'",
    uid,
  );
  if (quota.full)
    return {
      message:
        "You’ve created two communities in the last seven days. Try again once the older community is seven days old.",
    };
  const [community] = await run(
    "insert into communities(slug,name,description,created_by) values($1,$2,$3,$4) on conflict(slug) do nothing returning id",
    draft.slug,
    draft.title,
    draft.body,
    uid,
  );
  if (!community)
    return {
      field: "slug",
      message: "This slug is already taken. Choose another slug.",
    };
  await run(
    "insert into community_members(community_id,user_id,role) values($1,$2,'owner')",
    community.id,
    uid,
  );
}

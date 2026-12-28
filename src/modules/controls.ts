export const editWindowMs = 86400000;
const uuidPattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

export function isUuid(value?: string): boolean {
  return !!value && uuidPattern.test(value);
}

export function canEditPost(
  post: {
    author_id?: string | null;
    locked?: boolean | null;
    status?: string | null;
    created_at?: Date | string | null;
  },
  viewerId: string | null | undefined,
  isModerator: boolean,
  now = Date.now(),
): boolean {
  if (!viewerId) return false;
  if (isModerator) return true;
  if (
    post.author_id !== viewerId ||
    post.locked ||
    post.status !== "published" ||
    !post.created_at
  )
    return false;
  const createdAt = new Date(post.created_at).getTime();
  return Number.isFinite(createdAt) && now - createdAt <= editWindowMs;
}

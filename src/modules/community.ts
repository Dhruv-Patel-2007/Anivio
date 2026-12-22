export function canCreateCommunity(createdAt: Date | string, now = Date.now()) {
  return now - new Date(createdAt).getTime() >= 72 * 60 * 60 * 1000;
}

import { expect, test } from "vitest";
import { canEditPost, editWindowMs, isUuid } from "@/modules/controls";

test("isUuid validates canonical UUID format", () => {
  expect(isUuid("11111111-1111-1111-1111-111111111111")).toBe(true);
  expect(isUuid("not-a-uuid")).toBe(false);
  expect(isUuid("")).toBe(false);
  expect(isUuid(undefined)).toBe(false);
});

test("canEditPost enforces 24h author window, lock, status and moderator bypass", () => {
  const now = Date.parse("2026-12-28T12:00:00Z");
  const within = new Date(now - editWindowMs + 1000).toISOString();
  const expired = new Date(now - editWindowMs - 1000).toISOString();
  const base = {
    author_id: "author-1",
    locked: false,
    status: "published",
    created_at: within,
  };

  expect(canEditPost(base, null, false, now)).toBe(false);
  expect(canEditPost(base, "other", false, now)).toBe(false);
  expect(canEditPost(base, "author-1", false, now)).toBe(true);
  expect(
    canEditPost({ ...base, created_at: expired }, "author-1", false, now),
  ).toBe(false);
  expect(canEditPost({ ...base, locked: true }, "author-1", false, now)).toBe(
    false,
  );
  expect(
    canEditPost({ ...base, status: "filtered" }, "author-1", false, now),
  ).toBe(false);
  expect(
    canEditPost({ ...base, status: "removed" }, "author-1", false, now),
  ).toBe(false);
  expect(
    canEditPost(
      { ...base, created_at: new Date(now - 60000) },
      "author-1",
      false,
      now,
    ),
  ).toBe(true);
  expect(
    canEditPost(
      { ...base, created_at: "invalid-date" },
      "author-1",
      false,
      now,
    ),
  ).toBe(false);
  expect(
    canEditPost(
      { ...base, created_at: expired, locked: true },
      "mod-1",
      true,
      now,
    ),
  ).toBe(true);
});

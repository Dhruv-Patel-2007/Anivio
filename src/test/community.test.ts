import { expect, test } from "vitest";
import { canCreateCommunity, validateCommunity } from "@/modules/community";

test("community creation unlocks exactly 72 hours after signup", () => {
  const signup = new Date("2026-01-01T12:00:00Z");
  const unlock = Date.parse("2026-01-04T12:00:00Z");
  expect(canCreateCommunity(signup, unlock - 1)).toBe(false);
  expect(canCreateCommunity(signup.toISOString(), unlock)).toBe(true);
  expect(canCreateCommunity("invalid", unlock)).toBe(false);
});

test("community validation enforces the route and database constraints", () => {
  const valid = {
    slug: "one-piece",
    title: "One Piece",
    body: "Discuss the manga",
  };
  for (const slug of ["ab", "create", "One", "a/b", "a_b", "a".repeat(25)]) {
    expect(validateCommunity({ ...valid, slug })?.field).toBe("slug");
  }
  for (const title of [" ", "a".repeat(51)])
    expect(validateCommunity({ ...valid, title })?.field).toBe("title");
  expect(validateCommunity({ ...valid, body: "\n " })?.field).toBe("body");
  for (const slug of ["123", "a".repeat(24)])
    expect(
      validateCommunity({ ...valid, slug, title: "a".repeat(50) }),
    ).toBeUndefined();
});

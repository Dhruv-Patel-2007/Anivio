import { expect, test } from "vitest";
import { canCreateCommunity } from "@/modules/community";

test("community creation unlocks exactly 72 hours after signup", () => {
  const signup = new Date("2026-01-01T12:00:00Z");
  const unlock = Date.parse("2026-01-04T12:00:00Z");
  expect(canCreateCommunity(signup, unlock - 1)).toBe(false);
  expect(canCreateCommunity(signup.toISOString(), unlock)).toBe(true);
  expect(canCreateCommunity("invalid", unlock)).toBe(false);
});

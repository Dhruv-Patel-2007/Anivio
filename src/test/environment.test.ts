import { expect, test } from "vitest";
import { check } from "../../scripts/environment.mjs";
test("preflight lists keys without exposing secrets", () => {
  const run = () => check({ DATABASE_URL: "invalid-private-connection" });
  expect(run).toThrow(/DATABASE_URL/);
  expect(run).not.toThrow(/invalid-private-connection/);
});

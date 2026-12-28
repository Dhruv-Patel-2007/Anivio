import { expect, test } from "vitest";
import { excerpt, feedPage, normalizeFeedSort } from "@/modules/feed";

test("normalizeFeedSort accepts supported sorts and falls back safely", () => {
  expect(normalizeFeedSort("Hot")).toBe("Hot");
  expect(normalizeFeedSort("New")).toBe("New");
  expect(normalizeFeedSort("Best")).toBe("Best");
  expect(normalizeFeedSort("invalid", "New")).toBe("New");
  expect(normalizeFeedSort(undefined, "Best")).toBe("Best");
  expect(normalizeFeedSort("")).toBe("Hot");
});

test("excerpt truncates cleanly without splitting anime tag markers", () => {
  expect(excerpt("Short post")).toBe("Short post");
  const prefix = "a".repeat(297);
  const split = excerpt(prefix + "@[61469] trailing words", 300);
  expect(split).toBe(prefix + "…");
  expect(split).not.toContain("@[");

  const startTag = "@[61469] " + "b".repeat(320);
  expect(excerpt(startTag, 5)).toBe("@[61469]…");
});

test("feedPage ignores malformed cursors and parameterizes valid ones", async () => {
  const calls: { sql: string; args: unknown[] }[] = [];
  await feedPage(
    async (sql, ...args) => {
      calls.push({ sql, args });
      return [];
    },
    {
      where: "community_id=$1",
      args: ["comm-1"],
      sort: "Best",
      after: "not-a-uuid",
    },
  );
  expect(calls).toHaveLength(1);
  expect(calls[0].args).toEqual(["comm-1"]);
  expect(calls[0].sql).toContain("wilson_lower");
  expect(calls[0].sql).not.toContain("not-a-uuid");

  const valid = "11111111-1111-1111-1111-111111111111";
  const staleCalls: { sql: string; args: unknown[] }[] = [];
  const res = await feedPage(
    async (sql, ...args) => {
      staleCalls.push({ sql, args });
      return [];
    },
    {
      where: "community_id=$1",
      args: ["comm-1"],
      sort: "New",
      after: valid,
    },
  );
  expect(res.staleCursor).toBe(true);
  expect(res.nextCursor).toBeNull();
  expect(staleCalls).toHaveLength(2);
  expect(staleCalls[0].args).toEqual(["comm-1", valid]);
  expect(staleCalls[0].sql).not.toContain(valid);
});

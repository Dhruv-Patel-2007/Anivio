import { expect, test } from "vitest";
import { excerpt, feedPage, feedSort } from "@/modules/feed";

test("feedSort accepts supported sorts and falls back safely", () => {
  expect(feedSort("Hot")).toBe("Hot");
  expect(feedSort("New")).toBe("New");
  expect(feedSort("Best")).toBe("Best");
  expect(feedSort("invalid", "New")).toBe("New");
  expect(feedSort(undefined, "Best")).toBe("Best");
  expect(feedSort("")).toBe("Hot");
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

test("feedPage recovers from malformed cursors and parameterizes valid ones", async () => {
  const calls: { sql: string; args: unknown[] }[] = [];
  const scope = { kind: "community", id: "comm-1" } as const;
  const malformed = await feedPage(
    async (sql, ...args) => {
      calls.push({ sql, args });
      return [];
    },
    scope,
    "Best",
    { after: "not-a-uuid" },
  );
  expect(malformed.restart).toBe(true);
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
    scope,
    "New",
    { after: valid },
  );
  expect(res.restart).toBe(true);
  expect(res.next).toBeUndefined();
  expect(staleCalls).toHaveLength(2);
  expect(staleCalls[0].args).toEqual(["comm-1", valid]);
  expect(staleCalls[0].sql).not.toContain(valid);
  expect(staleCalls[1].args).toEqual(["comm-1"]);
});

test("feedPage projects a safe excerpt for list rows", async () => {
  const prefix = "a".repeat(297);
  const res = await feedPage(
    async () => [{ content_text: prefix + "@[61469] trailing words" }],
    { kind: "all" },
    "Hot",
  );
  expect(res.rows[0].content_text).toBe(prefix + "…");
});

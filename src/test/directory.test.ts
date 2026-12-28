import { expect, test } from "vitest";
import { communityPage, directoryFilters } from "@/modules/directory";

test("directory links preserve search and scope without leaking a stale cursor", () => {
  const f = directoryFilters(
    {
      q: "  a&b+%  ",
      scope: "joined",
      sort: "new",
      cursor: "old-page",
      direction: "previous",
    },
    true,
  );
  const url = new URL(
    f.href({ scope: "discover", cursor: "" }),
    "http://localhost",
  );
  expect(url.pathname).toBe("/search");
  expect(Object.fromEntries(url.searchParams)).toEqual({
    q: "a&b+%",
    scope: "discover",
    sort: "new",
    tab: "Communities",
  });
});

test("directory rejects unsupported filters and keeps SQL values parameterized", async () => {
  const f = directoryFilters({
    q: "  100%_\0  ",
    scope: "private",
    sort: "unknown",
    cursor: "not/an/id",
  });
  expect(f).toMatchObject({
    query: "100%_",
    scope: "all",
    sort: "popular",
    cursor: "",
  });
  expect(directoryFilters({ q: "a".repeat(100) }).query.length).toBe(80);
  const page = await communityPage(
    async (sql, ...args) => {
      expect(args).toEqual([null, "100%_"]);
      expect(sql).not.toContain("100%_");
      return [];
    },
    null,
    f,
  );
  expect(page).toEqual({ items: [], prev: null, next: null });
});

import { test, expect } from "vitest";
import { safeTitle, cachedResult } from "../modules/metadata/policy";
test("reject mismatches, unclassified and explicit titles", () => {
  const title = { mal_id: 1, title: "Example", rating: "PG-13 - Teens" };
  expect(safeTitle(title, 1)).toBeTruthy();
  expect(safeTitle(title, 2)).toBeFalsy();
  for (const rating of ["Rx - Hentai", "R+ - Mild Nudity", undefined])
    expect(safeTitle({ ...title, rating })).toBeFalsy();
});
test("snapshot preserves title and timestamp", () => {
  expect(cachedResult({ items: [1] }, "2026-11-01").notice).toContain(
    "2026-11-01",
  );
});

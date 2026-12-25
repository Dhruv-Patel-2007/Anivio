import { expect, test } from "vitest";
import {
  episodeRows,
  episodeWindow,
  pageOf,
  validProgress,
} from "../modules/metadata/episodes";

test("unknown totals never create phantom episodes or renumber sparse results", () => {
  expect(episodeWindow(null, 1, [])).toEqual([]);
  const rows = episodeRows(
    [
      { mal_id: 103, title: "Episode three" },
      { mal_id: 101 },
      { mal_id: 100 },
      { mal_id: -2 },
    ],
    2,
  );
  expect(episodeWindow(null, 2, rows).map((row) => row.episode_number)).toEqual(
    [101, 103],
  );
  const known = episodeWindow(103, 2, rows);
  expect(known[1]).toEqual({ episode_number: 102, title: null });
  expect(known[2].title).toBe("Episode three");
  expect(episodeWindow(103, 3, rows)).toEqual([]);
});

test("long series only materialize one page and reject unrelated rows", () => {
  expect(pageOf(100)).toBe(1);
  expect(pageOf(101)).toBe(2);
  expect(episodeWindow(5001, 50, [])).toHaveLength(100);
  expect(episodeWindow(5001, 51, [])).toEqual([
    { episode_number: 5001, title: null },
  ]);
  expect(() => episodeRows([{ mal_id: 1 }], 51)).toThrow();
});

test("watchlist progress accepts whole counts and respects known totals and SQL bounds", () => {
  expect(validProgress(0, null)).toBe(true);
  expect(validProgress(1180, null)).toBe(true);
  expect(validProgress(26, 26)).toBe(true);
  expect(validProgress(27, 26)).toBe(false);
  for (const value of [-1, 0.25, NaN, Infinity, 2147483648])
    expect(validProgress(value, null)).toBe(false);
});

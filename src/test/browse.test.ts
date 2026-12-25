import { expect, test } from "vitest";
import { browse, parseKey, filterSample } from "../modules/metadata/browse";

test("top ranks use the ranked catalogue, including pages beyond 1000", () => {
  const view = browse("top", {
    page: "1001",
    genre: "Action",
    status: "Currently Airing",
    sort: "Title",
  });
  const { path, params } = parseKey(view.key);
  expect(path.startsWith("anime?")).toBe(true);
  expect(Object.fromEntries(params)).toEqual({
    genres: "1",
    status: "airing",
    order_by: "rank",
    sort: "asc",
    page: "1001",
    sfw: "true",
  });
  expect(view.href(1)).toBe("/top?genre=Action&status=Currently+Airing");
});

test("archive and search controls round trip through pagination without query injection", () => {
  for (const section of ["season", "search", ""]) {
    const input = {
      q: "a/b?x&sfw=false",
      season: "2024-spring",
      genre: "Sci-Fi",
      status: "Finished Airing",
      sort: "Score",
      page: "2",
    };
    const view = browse(section, input);
    const url = new URL(view.href(3), "https://example.invalid");
    const next = browse(section, Object.fromEntries(url.searchParams));
    const { path, params } = parseKey(next.key);
    expect(params.get("sfw")).toBe("true");
    expect(params.get("genres")).toBe("24");
    expect(params.get("status")).toBe("complete");
    expect(params.get("order_by")).toBe("score");
    expect(params.get("page")).toBe("3");
    if (section === "search") expect(params.get("q")).toBe(input.q);
    else expect(path).toMatch(/^seasons\/2024\/spring\?/);
    expect(next.href(2)).toBe(view.href(2));
    expect(next.href(1, true)).not.toMatch(/genre|status|page|sort/);
  }
});

test("cache keys separate filter, ordering and page variants", () => {
  const variants: Record<string, string>[] = [
    {},
    { genre: "Action" },
    { status: "Not yet aired" },
    { sort: "Score" },
    { sort: "Title" },
    { page: "2" },
  ];
  const keys = variants.map((s) => browse("season", s).key);
  expect(new Set(keys).size).toBe(keys.length);
  expect(keys[0]).toBe("season/now");
  expect(browse("season", { page: "1", sort: "Popularity" }).key).toBe(keys[0]);
  for (const page of ["0", "-1", "1.2", "Infinity", "999999999"]) {
    expect(
      browse("season", { page, genre: "unknown", status: "unknown" }).key,
    ).toBe(keys[0]);
  }
});

test("offline catalogue filters and sorts the entire sample before slicing", () => {
  const rows = Array.from({ length: 30 }, (_, i) => ({
    genres: [i >= 25 ? "Action" : "Drama"],
    score: i,
    popularity: i,
    title: String(i),
    status: "Finished Airing",
  }));
  const view = browse("season", {
    genre: "Action",
    status: "Finished Airing",
    sort: "Score",
  });
  expect(
    filterSample(rows, parseKey(view.key).params).map((x) => x.score),
  ).toEqual([29, 28, 27, 26, 25]);
});

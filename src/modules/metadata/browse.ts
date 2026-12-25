// Tenrai genre IDs are stable across collections, including empty result pages.
const genres = new Map<string, number>([
  ["Action", 1],
  ["Adventure", 2],
  ["Avant Garde", 5],
  ["Award Winning", 46],
  ["Boys Love", 28],
  ["Comedy", 4],
  ["Drama", 8],
  ["Fantasy", 10],
  ["Girls Love", 26],
  ["Gourmet", 47],
  ["Horror", 14],
  ["Mystery", 7],
  ["Romance", 22],
  ["Sci-Fi", 24],
  ["Slice of Life", 36],
  ["Sports", 30],
  ["Supernatural", 37],
  ["Suspense", 41],
]);
const statuses = new Map([
  ["Currently Airing", "airing"],
  ["Finished Airing", "complete"],
  ["Not yet aired", "upcoming"],
]);
export const genreOptions = [...genres.keys()];
export const statusOptions = [...statuses.keys()];
export const PAGE_SIZE = 25;

export function browse(section: string, s: Record<string, string>) {
  const top = section === "top";
  const search = section === "search";
  const query = search ? (s.q || "").trim().slice(0, 80) : "";
  const season = /^\d{4}-(winter|spring|summer|fall)$/.test(s.season)
    ? s.season
    : "now";
  const page = /^[1-9]\d{0,4}$/.test(s.page) ? Number(s.page) : 1;
  const genre = genres.has(s.genre) ? s.genre : "";
  const status = statuses.has(s.status) ? s.status : "";
  const sort =
    !top && (s.sort === "Title" || s.sort === "Score") ? s.sort : "Popularity";
  const order = top
    ? "rank"
    : sort === "Title"
      ? "title"
      : sort === "Score"
        ? "score"
        : "members";
  const base = top
    ? "top/all"
    : search
      ? "search/" + encodeURIComponent(query.toLowerCase())
      : "season/" + season;
  const params = new URLSearchParams();
  if (genre) params.set("genres", String(genres.get(genre)));
  if (status) params.set("status", statuses.get(status)!);
  // Preserve the default seasonal snapshot keys used by the feed and daily job.
  if (top || search || order !== "members") {
    params.set("order_by", order);
    params.set("sort", order === "rank" || order === "title" ? "asc" : "desc");
  }
  const key =
    base + (page > 1 ? "/" + page : "") + (params.size ? "?" + params : "");
  function href(target: number, clear = false) {
    const url = new URLSearchParams();
    if (query) url.set("q", query);
    if (!top && !search && season !== "now") url.set("season", season);
    if (!clear && genre) url.set("genre", genre);
    if (!clear && status) url.set("status", status);
    if (!clear && sort !== "Popularity") url.set("sort", sort);
    if (target > 1) url.set("page", String(target));
    return "/" + section + (url.size ? "?" + url : "");
  }
  return { key, page, query, season, genre, status, sort, href };
}

export function parseKey(key: string) {
  const [path, filters] = key.split("?");
  const [kind, val, page = "1"] = path.split("/");
  const params = new URLSearchParams(filters);
  if (kind === "search" && val) params.set("q", decodeURIComponent(val));
  if (kind === "season" && !params.has("order_by")) {
    params.set("order_by", "members");
    params.set("sort", "desc");
  }
  if (kind !== "episodes") params.set("sfw", "true");
  params.set("page", page);
  const endpoint =
    kind === "season"
      ? "seasons/" + val.replace("-", "/")
      : kind === "episodes"
        ? "anime/" + val + "/episodes"
        : kind === "show"
          ? "anime/" + val
          : "anime";
  return {
    kind,
    val,
    page: Number(page),
    params,
    path: endpoint + "?" + params,
  };
}

export function filterSample<
  T extends {
    genres: string[];
    status: string;
    score: number | null;
    popularity: number;
    title: string;
  },
>(items: T[], params: URLSearchParams) {
  const order = params.get("order_by");
  return items
    .filter(
      (a) =>
        (!params.has("genres") ||
          a.genres.some(
            (g) => String(genres.get(g)) === params.get("genres"),
          )) &&
        (!params.has("status") ||
          statuses.get(a.status) === params.get("status")),
    )
    .sort((a, b) =>
      order === "title"
        ? a.title.localeCompare(b.title)
        : order === "members"
          ? b.popularity - a.popularity
          : (b.score ?? 0) - (a.score ?? 0),
    );
}

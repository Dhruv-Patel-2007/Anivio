// Tenrai's episode endpoint uses 100 numbered episodes per page.
export const EPISODES_PER_PAGE = 100;
export const MAX_INTEGER = 2147483647;
export type Episode = {
  episode_number: number;
  title: string | null;
  aired_at?: string | null;
};

export function positive(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value > 0 &&
    value <= MAX_INTEGER
  );
}

export function validProgress(value: number, total: number | null) {
  return (
    Number.isInteger(value) &&
    value >= 0 &&
    value <= (positive(total) ? total : MAX_INTEGER)
  );
}

export function pageOf(n: number) {
  return Math.ceil(n / EPISODES_PER_PAGE);
}

export function episodeRows(data: unknown, page: number): Episode[] {
  if (!Array.isArray(data)) throw Error("Invalid episode response");
  const rows = new Map<number, Episode>();
  for (const ep of data) {
    const n = ep?.mal_id;
    if (!positive(n) || pageOf(n) !== page || rows.has(n)) continue;
    rows.set(n, {
      episode_number: n,
      title: typeof ep.title === "string" ? ep.title.trim() || null : null,
      aired_at:
        typeof ep.aired === "string" && Number.isFinite(Date.parse(ep.aired))
          ? ep.aired
          : null,
    });
  }
  if (data.length && !rows.size) throw Error("Invalid episode numbers");
  return [...rows.values()].sort((a, b) => a.episode_number - b.episode_number);
}

// A known total can fill missing labels. An ongoing show needs actual records.
export function episodeWindow(
  total: number | null,
  page: number,
  rows: Episode[],
) {
  if (!positive(total)) return rows;
  const start = (page - 1) * EPISODES_PER_PAGE;
  const byNumber = new Map(rows.map((row) => [row.episode_number, row]));
  return Array.from(
    { length: Math.max(0, Math.min(EPISODES_PER_PAGE, total - start)) },
    (_, i) => {
      const episode_number = start + i + 1;
      return byNumber.get(episode_number) ?? { episode_number, title: null };
    },
  );
}

export function safeTitle(
  x: { mal_id?: number; rating?: string; title?: string },
  expected?: number,
) {
  return (
    Number.isSafeInteger(x?.mal_id) &&
    Number(x.mal_id) > 0 &&
    (!expected || expected === x.mal_id) &&
    !!x.title &&
    !!x.rating &&
    /^(G |PG |PG-13 |R -)/.test(x.rating)
  );
}
export function snapshotAge(date: Date | string) {
  return Date.now() - new Date(date).getTime();
}
export function cachedResult<T>(data: T, fetched: Date | string) {
  return {
    ...data,
    notice: "Cached anime data from " + new Date(fetched).toISOString(),
  };
}

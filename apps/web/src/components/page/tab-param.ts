/*
 * A detail page's tab in its URL (`?tab=sync`, spec "Detail page"): the
 * default tab has no parameter, so its URL stays the page's own, and a
 * value typed by hand that names no tab shows the default tab (Review
 * Focus 4). Pages pass `searchParams.tab` in and build each LinkTab's
 * href with tabHref.
 */

/** The tab `value` names, or `fallback` for a missing, repeated or unknown one. */
export function tabFromParam<T extends string>(
  value: string | string[] | undefined,
  tabs: readonly T[],
  fallback: T,
): T {
  if (typeof value !== "string") return fallback;
  return (tabs as readonly string[]).includes(value) ? (value as T) : fallback;
}

/**
 * The URL of `tab` on `basePath`: `?tab=` set, or left out for the
 * default tab; every parameter of `keep` but an old `tab` kept.
 */
export function tabHref(
  basePath: string,
  tab: string,
  fallback: string,
  keep?: URLSearchParams,
): string {
  const params = new URLSearchParams(keep);
  params.delete("tab");
  if (tab !== fallback) params.set("tab", tab);
  const query = params.toString();
  return query ? `${basePath}?${query}` : basePath;
}

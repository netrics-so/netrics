/*
 * The Sync tab's paged run history as URL state (plan Task 14): pure, so
 * the server tab and the client table share it.
 */

/** Runs per page, as on Sync health. */
export const RUNS_PAGE_SIZE = 25;

/** `?page=`: digits only, from 1; anything else is the first page. */
export function runsPageOf(
  query: Record<string, string | string[] | undefined>,
): number {
  const value = query.page;
  if (typeof value !== "string" || !/^\d+$/.test(value)) return 1;
  const page = Number(value);
  return Number.isSafeInteger(page) && page >= 1 ? page : 1;
}

/** The URL of a page of the Sync tab's runs (page 1 has no parameter). */
export function connectionRunsHref(basePath: string, page: number): string {
  return page > 1
    ? `${basePath}?tab=sync&page=${page}`
    : `${basePath}?tab=sync`;
}

/**
 * The page to show for `?page=`: the last one when it is past the end,
 * or null when the asked page can be shown as it is. A source without
 * runs has one (empty) page.
 */
export function clampedRunsPage(
  page: number,
  total: number,
  pageSize: number,
): number | null {
  const last = Math.max(1, Math.ceil(total / pageSize));
  return page > last ? last : null;
}

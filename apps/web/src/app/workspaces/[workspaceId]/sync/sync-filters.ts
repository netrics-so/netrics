import type { SyncRunRange } from "@netrics/contracts";

/*
 * The Sync health page's filters as URL state (`?range=7d&result=failed&source=<id>&page=2`,
 * spec "Sync health"): a view can be linked, reloaded and reached with
 * Back. Everything typed by hand that is not a known value falls back to
 * the default (Review Focus 2 and 4); the server page then clamps what
 * only the data can decide (a page past the end, a deleted source).
 */

export type SyncResultFilter = "all" | "succeeded" | "failed" | "running";

export type SyncFilters = {
  /** The time range of the tiles and the table alike. */
  range: SyncRunRange;
  result: SyncResultFilter;
  /** A connection's id, or null for every source. */
  source: string | null;
  /** From 1. */
  page: number;
};

export const DEFAULT_SYNC_FILTERS: SyncFilters = {
  range: "24h",
  result: "all",
  source: null,
  page: 1,
};

const RESULTS: readonly SyncResultFilter[] = [
  "all",
  "succeeded",
  "failed",
  "running",
];

export const SYNC_RANGES: readonly SyncRunRange[] = ["24h", "7d", "30d"];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Only a plain number of decimal digits, at most what is exact. */
function parsePage(value: string): number {
  if (!/^\d+$/.test(value)) return 1;
  const page = Number(value);
  return Number.isSafeInteger(page) && page >= 1 ? page : 1;
}

/** The filters of a page's search params; a repeated parameter counts as missing. */
export function parseSyncFilters(
  query: Record<string, string | string[] | undefined>,
): SyncFilters {
  const one = (name: string) => {
    const value = query[name];
    return typeof value === "string" ? value : null;
  };
  const range = one("range");
  const result = one("result");
  const source = one("source");
  const page = one("page");
  return {
    range:
      range !== null && (SYNC_RANGES as readonly string[]).includes(range)
        ? (range as SyncRunRange)
        : "24h",
    result:
      result !== null && (RESULTS as readonly string[]).includes(result)
        ? (result as SyncResultFilter)
        : "all",
    source: source !== null && UUID.test(source) ? source.toLowerCase() : null,
    page: page === null ? 1 : parsePage(page),
  };
}

/** The page's URL for `filters`; a default leaves its parameter out. */
export function syncHref(workspaceId: string, filters: SyncFilters): string {
  const params = new URLSearchParams();
  if (filters.range !== "24h") params.set("range", filters.range);
  if (filters.result !== "all") params.set("result", filters.result);
  if (filters.source !== null) params.set("source", filters.source);
  if (filters.page > 1) params.set("page", String(filters.page));
  const query = params.toString();
  const base = `/workspaces/${workspaceId}/sync`;
  return query ? `${base}?${query}` : base;
}

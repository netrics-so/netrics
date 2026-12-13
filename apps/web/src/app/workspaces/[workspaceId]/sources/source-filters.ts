import { needsAttention, type AttentionInput } from "@/lib/app-nav";
import { searchKey } from "@/components/data-area/search-key";

/*
 * The Connected list's filters (spec "List page", plan Task 12): one
 * filter tile at a time (All, Healthy, Needs attention, Setting up; there
 * is no pause, plan Finding 4) and a search over name and connector. An
 * unfinished setup is under both Needs attention and Setting up (#1191),
 * so the tiles after All may add up to more than All. The
 * list is whole on the client, so the tiles and the table are counted
 * from the same rows by these functions: a pressed tile's figure is the
 * table's total. Both live in the URL (`?filter=&q=`), with the page of a long list (`?page=`) and the sort (`?sort=`), defaults left out.
 */

export type SourceFilter = "all" | "healthy" | "attention" | "setup";

/** The tiles after All, in their order. */
export const SOURCE_FILTERS = ["healthy", "attention", "setup"] as const;

/** The longest search kept from the URL. */
const MAX_SEARCH = 200;

/** Never synced, or a setup never finished: on its way. */
const isSettingUp = (connection: AttentionInput) =>
  connection.setupPending === true || connection.state.health === "pending";

/**
 * Whether a source is under a tile. Needs attention is the rule of the
 * shell's badge and bell (needsAttention: failing credentials, a lapsed
 * grant, an outage, a setup never finished), so the tile counts what the
 * badge counts. Setting up holds what is on its way: a setup never
 * finished (also under Needs attention) or a source that has never
 * synced. Healthy is neither.
 */
export function matchesSourceFilter(
  connection: AttentionInput,
  filter: SourceFilter,
): boolean {
  switch (filter) {
    case "all":
      return true;
    case "attention":
      return needsAttention(connection);
    case "setup":
      return isSettingUp(connection);
    case "healthy":
      return !needsAttention(connection) && !isSettingUp(connection);
  }
}

/**
 * The one group a source sorts in by status: needing attention first,
 * then setting up, then healthy.
 */
export function sourceStatusOf(
  connection: AttentionInput,
): Exclude<SourceFilter, "all"> {
  if (needsAttention(connection)) return "attention";
  return isSettingUp(connection) ? "setup" : "healthy";
}

type Searchable = AttentionInput & { name: string; connectorName: string };

/** The rows under a tile whose name or connector holds the search (searchKey). */
export function filterSources<T extends Searchable>(
  rows: T[],
  filter: SourceFilter,
  search: string,
): T[] {
  const needle = searchKey(search);
  return rows.filter(
    (row) =>
      matchesSourceFilter(row, filter) &&
      (needle === "" ||
        searchKey(row.name).includes(needle) ||
        searchKey(row.connectorName).includes(needle)),
  );
}

/** Each tile's figure under the search: what the table shows with it pressed. */
export function sourceCounts(
  rows: Searchable[],
  search: string,
): Record<SourceFilter, number> {
  const found = filterSources(rows, "all", search);
  const counts: Record<SourceFilter, number> = {
    all: found.length,
    healthy: 0,
    attention: 0,
    setup: 0,
  };
  for (const row of found)
    for (const filter of SOURCE_FILTERS)
      if (matchesSourceFilter(row, filter)) counts[filter] += 1;
  return counts;
}

/** The columns the list sorts by. */
export const SORT_COLUMNS = ["name", "status", "lastSuccess"] as const;
export type SourceSort = {
  columnId: (typeof SORT_COLUMNS)[number];
  direction: "asc" | "desc";
};
/** Name, A–Z: left out of the URL. */
export const DEFAULT_SORT: SourceSort = { columnId: "name", direction: "asc" };

export type SourceQuery = {
  filter: SourceFilter;
  search: string;
  /** From 1; clamped to the last page by the list. */
  page: number;
  sort: SourceSort;
};

/** `?sort=status` (ascending) or `?sort=-status` (descending). */
function parseSort(value: string | undefined): SourceSort {
  const match = value === undefined ? null : /^(-?)(\w+)$/.exec(value);
  const column = match?.[2] as SourceSort["columnId"] | undefined;
  if (
    !match ||
    !column ||
    !(SORT_COLUMNS as readonly string[]).includes(column)
  )
    return DEFAULT_SORT;
  return { columnId: column, direction: match[1] === "-" ? "desc" : "asc" };
}

const single = (value: string | string[] | undefined) =>
  typeof value === "string" ? value : undefined;

/** The filter and search of the page's query; anything else is the default. */
export function parseSourceQuery(
  query: Record<string, string | string[] | undefined>,
): SourceQuery {
  const filter = single(query.filter);
  const page = single(query.page);
  const number = page !== undefined && /^\d+$/.test(page) ? Number(page) : 1;
  return {
    filter: (SOURCE_FILTERS as readonly string[]).includes(filter ?? "")
      ? (filter as SourceFilter)
      : "all",
    search: (single(query.q) ?? "").slice(0, MAX_SEARCH),
    page: Number.isSafeInteger(number) && number >= 1 ? number : 1,
    sort: parseSort(single(query.sort)),
  };
}

/** The query parameters of a filter, search, page and sort; defaults are left out (null). */
export function sourceQueryParams({
  filter,
  search,
  page,
  sort,
}: SourceQuery): {
  filter: string | null;
  q: string | null;
  page: string | null;
  sort: string | null;
} {
  return {
    filter: filter === "all" ? null : filter,
    q: search === "" ? null : search,
    page: page === 1 ? null : String(page),
    sort:
      sort.columnId === DEFAULT_SORT.columnId &&
      sort.direction === DEFAULT_SORT.direction
        ? null
        : `${sort.direction === "desc" ? "-" : ""}${sort.columnId}`,
  };
}

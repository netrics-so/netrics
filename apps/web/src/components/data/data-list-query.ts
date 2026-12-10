import type { SortState } from "@netrics/ui/components/data-table";

import { searchKey } from "@/app/workspaces/[workspaceId]/sources/source-filters";

import type { DataSection } from "./editor-param";

/*
 * A Data & measures list's own URL state (spec "List page"): the search
 * (`?q=`), the sort (`?sort=`, a column id, `-` before it for
 * descending; name A–Z is left out) and the page (`?page=`, from 1). The
 * lists are whole on the client, so these are written in place
 * (useUrlState().shallow) and a section's tab link leaves them behind.
 */

/** Rows per page: the lists are whole, a page keeps a long one quick. */
export const DATA_PAGE_SIZE = 50;

/** The longest search kept from a URL. */
const MAX_SEARCH = 200;

/** The columns each list sorts by. */
export const SORTABLE: Record<DataSection, readonly string[]> = {
  datasets: ["name", "rows"],
  preparations: ["name", "status", "updated"],
  models: ["name", "tables", "measures", "status", "updated"],
};

export type DataListQuery = { search: string; sort: SortState; page: number };

const BY_NAME: SortState = { columnId: "name", direction: "asc" };

/** A list's query from its URL values; anything unknown is the default. */
export function parseListQuery(
  section: DataSection,
  values: { q?: string | null; sort?: string | null; page?: string | null },
): DataListQuery {
  const search = (values.q ?? "").slice(0, MAX_SEARCH);
  const raw = values.sort ?? "";
  const descending = raw.startsWith("-");
  const columnId = descending ? raw.slice(1) : raw;
  const sort: SortState = SORTABLE[section].includes(columnId)
    ? { columnId, direction: descending ? "desc" : "asc" }
    : BY_NAME;
  const page =
    values.page && /^\d{1,6}$/.test(values.page) && Number(values.page) >= 1
      ? Number(values.page)
      : 1;
  return { search, sort, page };
}

/** The URL parameters of a query: null leaves the default out. */
export function listQueryParams(query: DataListQuery): {
  q: string | null;
  sort: string | null;
  page: string | null;
} {
  const byName =
    query.sort.columnId === BY_NAME.columnId &&
    query.sort.direction === BY_NAME.direction;
  return {
    q: query.search.trim() ? query.search : null,
    sort: byName
      ? null
      : `${query.sort.direction === "desc" ? "-" : ""}${query.sort.columnId}`,
    page: query.page > 1 ? String(query.page) : null,
  };
}

/** The rows whose name holds the search (searchKey: case, ß, NFKC). */
export function searchRows<T extends { name: string }>(
  rows: T[],
  search: string,
): T[] {
  const key = searchKey(search);
  if (!key) return rows;
  return rows.filter((row) => searchKey(row.name).includes(key));
}

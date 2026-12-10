import { sourcesNeedingAttention, type AttentionInput } from "@/lib/app-nav";

/*
 * The Connected list's filters (spec "List page", plan Task 12): one
 * filter tile at a time (All, Healthy, Needs attention, Setting up; there
 * is no pause, plan Finding 4) and a search over name and connector. The
 * list is whole on the client, so the tiles and the table are counted
 * from the same rows by these functions: a pressed tile's figure is the
 * table's total. Both live in the URL (`?filter=&q=`), with the page of a long list (`?page=`), defaults left out.
 */

export type SourceFilter = "all" | "healthy" | "attention" | "setup";

/** The tiles after All, in their order. */
export const SOURCE_FILTERS = ["healthy", "attention", "setup"] as const;

/** The longest search kept from the URL. */
const MAX_SEARCH = 200;

/**
 * The tile a source belongs to. A setup never finished, or a source that
 * has never synced, is Setting up; the rest need attention by the rule of
 * the shell's badge and bell (sourcesNeedingAttention: failing
 * credentials, a lapsed grant, an outage), or are healthy.
 */
export function sourceFilterOf(
  connection: AttentionInput,
): Exclude<SourceFilter, "all"> {
  if (connection.setupPending === true || connection.state.health === "pending")
    return "setup";
  return sourcesNeedingAttention([connection]) > 0 ? "attention" : "healthy";
}

type Searchable = AttentionInput & { name: string; connectorName: string };

/**
 * Text as the search compares it: compatibility-normalised (NFKC: a
 * decomposed "é" pasted from a file name, full-width letters) and case
 * folded, "ß" as "ss", so "STRASSE" finds "Straße".
 */
export function searchKey(text: string): string {
  return text
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/ß/g, "ss")
    .replace(/ς/g, "σ")
    .trim();
}

/** The rows under a tile whose name or connector holds the search (searchKey). */
export function filterSources<T extends Searchable>(
  rows: T[],
  filter: SourceFilter,
  search: string,
): T[] {
  const needle = searchKey(search);
  return rows.filter(
    (row) =>
      (filter === "all" || sourceFilterOf(row) === filter) &&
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
  for (const row of found) counts[sourceFilterOf(row)] += 1;
  return counts;
}

export type SourceQuery = {
  filter: SourceFilter;
  search: string;
  /** From 1; clamped to the last page by the list. */
  page: number;
};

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
  };
}

/** The query parameters of a filter, search and page; defaults are left out (null). */
export function sourceQueryParams({ filter, search, page }: SourceQuery): {
  filter: string | null;
  q: string | null;
  page: string | null;
} {
  return {
    filter: filter === "all" ? null : filter,
    q: search === "" ? null : search,
    page: page === 1 ? null : String(page),
  };
}

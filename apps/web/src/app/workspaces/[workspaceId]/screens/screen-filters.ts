import { searchKey } from "@/components/page/search-key";

import type { ScreenRow } from "./screen-rows";

/*
 * The Screens list's filters (spec "Screens"): one filter tile at a time
 * (`?show=`: All, Online, Offline, Revoked) and a search over the name
 * and the dashboard (`?q=`), with the sort (`?sort=`), defaults left out
 * of the URL. Revoked screens are history, not fleet: they show only
 * under their own tile. Offline holds what is not online: a TV or kiosk
 * not seen, and an iPad or iPhone that is not open now. Pure; the list
 * is whole on the client. The tiles count the whole list, whatever the
 * search (the Build area's rule, spec "Page patterns"): a pressed tile's
 * figure is the table's total only without a search; the toolbar's count
 * says what the search leaves.
 */

export type ScreenShow = "all" | "online" | "offline" | "revoked";

/** The tiles, in their order. */
export const SCREEN_SHOWS = ["all", "online", "offline", "revoked"] as const;

/** The longest search kept from the URL. */
const MAX_SEARCH = 200;

const single = (value: string | string[] | undefined) =>
  typeof value === "string" ? value : undefined;

/** The tile and the search of the page's query; anything else is All, no search. */
export function parseScreenQuery(
  query: Record<string, string | string[] | undefined>,
): { show: ScreenShow; q: string } {
  const show = single(query.show);
  return {
    show: (SCREEN_SHOWS as readonly string[]).includes(show ?? "")
      ? (show as ScreenShow)
      : "all",
    q: (single(query.q) ?? "").slice(0, MAX_SEARCH),
  };
}

/** The columns the list sorts by. */
export const SCREEN_SORT_COLUMNS = ["name", "status", "lastSeen"] as const;
export type ScreenSort = {
  columnId: (typeof SCREEN_SORT_COLUMNS)[number];
  direction: "asc" | "desc";
};
/** Name, A–Z: left out of the URL. */
export const DEFAULT_SCREEN_SORT: ScreenSort = {
  columnId: "name",
  direction: "asc",
};

/** `?sort=status` (ascending) or `?sort=-lastSeen` (descending); else name. */
export function parseScreenSort(value: string | undefined): ScreenSort {
  const match = value === undefined ? null : /^(-?)(\w+)$/.exec(value);
  const column = match?.[2];
  if (
    !match ||
    !column ||
    !(SCREEN_SORT_COLUMNS as readonly string[]).includes(column)
  )
    return DEFAULT_SCREEN_SORT;
  return {
    columnId: column as ScreenSort["columnId"],
    direction: match[1] === "-" ? "desc" : "asc",
  };
}

/** The query parameters of a tile, search and sort; defaults are null (left out). */
export function screenQueryParams({
  show,
  q,
  sort,
}: {
  show: ScreenShow;
  q: string;
  sort: ScreenSort;
}): { show: string | null; q: string | null; sort: string | null } {
  return {
    show: show === "all" ? null : show,
    q: q === "" ? null : q,
    sort:
      sort.columnId === DEFAULT_SCREEN_SORT.columnId &&
      sort.direction === DEFAULT_SCREEN_SORT.direction
        ? null
        : `${sort.direction === "desc" ? "-" : ""}${sort.columnId}`,
  };
}

/** Whether a screen is under a tile. */
function under(row: Pick<ScreenRow, "state">, show: ScreenShow): boolean {
  switch (show) {
    case "all":
      return row.state !== "revoked";
    case "online":
      return row.state === "online";
    case "offline":
      return row.state === "offline" || row.state === "away";
    case "revoked":
      return row.state === "revoked";
  }
}

/** As the search compares text: searchKey, and accents folded ("Café" is "cafe"). */
const folded = (text: string) =>
  searchKey(text).normalize("NFD").replace(/\p{M}/gu, "");

/** The rows under a tile whose name or dashboard holds the search. */
export function filterScreens(
  rows: ScreenRow[],
  show: ScreenShow,
  q: string,
): ScreenRow[] {
  const needle = folded(q);
  return rows.filter(
    (row) =>
      under(row, show) &&
      (needle === "" ||
        folded(row.name).includes(needle) ||
        (row.dashboard !== null &&
          folded(row.dashboard.name).includes(needle))),
  );
}

/**
 * Each tile's figure: All is Online and Offline together. The Overview
 * counts its screens with it too, so its figures are the tiles'.
 */
export function screenCounts(
  rows: readonly Pick<ScreenRow, "state">[],
): Record<ScreenShow, number> {
  const counts: Record<ScreenShow, number> = {
    all: 0,
    online: 0,
    offline: 0,
    revoked: 0,
  };
  for (const row of rows)
    for (const show of SCREEN_SHOWS) if (under(row, show)) counts[show] += 1;
  return counts;
}

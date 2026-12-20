import type { DashboardListResponse } from "@netrics/contracts";

import type { DashboardCardData } from "@/components/build/dashboard-card";
import { searchKey } from "@/components/page/search-key";
import {
  installUpdatePath,
  studioUpdateNote,
  updateAction,
  type StoreInstall,
  type UpdateAction,
} from "@/lib/store-updates";

/*
 * The Dashboards list's filters (spec "Dashboards"): one filter tile at a
 * time (`?show=`: All, On screens, Not shown, Update available, Archived),
 * a search by name (`?q=`) and the order (`?sort=`: Last changed, Name,
 * Screens), defaults left out of the URL. Archived originals (kept while
 * their template update's copy is on the screens) show only under their
 * own tile. Pure; the list is whole on the client. The tiles count the
 * whole list, whatever the search (the Build area's rule, spec "Page
 * patterns"); the toolbar's count says what the search leaves.
 */

export type DashboardShow =
  "all" | "onscreens" | "notshown" | "update" | "archived";
export type DashboardSort = "changed" | "name" | "screens";

/**
 * A dashboard as the list shows it: what the card draws, whether a
 * template update concerns it ("available": an update to review;
 * "progress": one under way; "copy": the update's copy, not on the
 * screens yet), where that update is
 * reviewed (also an archived dashboard's way back), and what an archived
 * dashboard is: an update's original kept while its copy is on the
 * screens, the copy archived by switching back, or one the installs no
 * longer name (an older update's, or any while they cannot be read).
 */
export type DashboardItem = DashboardCardData & {
  update: "available" | "progress" | "copy" | null;
  /**
   * What its update calls for (updateAction: the Templates index's rule);
   * null also for the copy of an update that is closed.
   */
  updateAction: UpdateAction | null;
  updateHref: string | null;
  archivedAs: "original" | "copy" | "other" | null;
};

/** The tiles, in their order. */
export const DASHBOARD_SHOWS = [
  "all",
  "onscreens",
  "notshown",
  "update",
  "archived",
] as const satisfies readonly DashboardShow[];

/** The orders of "Sort by", the default first. */
export const DASHBOARD_SORTS = [
  "changed",
  "name",
  "screens",
] as const satisfies readonly DashboardSort[];

/** The longest search kept from the URL. */
const MAX_SEARCH = 200;

const single = (value: string | string[] | undefined) =>
  typeof value === "string" ? value : undefined;

const oneOf = <T extends string>(
  values: readonly T[],
  value: string | undefined,
  fallback: T,
): T =>
  (values as readonly string[]).includes(value ?? "") ? (value as T) : fallback;

/** The tile, order and search of the page's query; anything else is the default. */
export function parseDashboardQuery(
  query: Record<string, string | string[] | undefined>,
): { show: DashboardShow; sort: DashboardSort; q: string } {
  return {
    show: oneOf(DASHBOARD_SHOWS, single(query.show), "all"),
    sort: oneOf(DASHBOARD_SORTS, single(query.sort), "changed"),
    q: (single(query.q) ?? "").slice(0, MAX_SEARCH),
  };
}

/** The query parameters of a tile, order and search; defaults are null (left out). */
export function dashboardQueryParams({
  show,
  sort,
  q,
}: {
  show: DashboardShow;
  sort: DashboardSort;
  q: string;
}): { show: string | null; sort: string | null; q: string | null } {
  return {
    show: show === "all" ? null : show,
    sort: sort === "changed" ? null : sort,
    q: q === "" ? null : q,
  };
}

/** Whether a dashboard is under a tile; archived ones only under Archived. */
function under(entry: DashboardItem, show: DashboardShow): boolean {
  if (entry.archivedAt !== null) return show === "archived";
  switch (show) {
    case "all":
      return true;
    case "onscreens":
      return entry.screenCount > 0;
    case "notshown":
      return entry.screenCount === 0;
    case "update":
      return entry.update === "available" || entry.update === "progress";
    case "archived":
      return false;
  }
}

/** As the search compares text: searchKey, and accents folded ("Café" is "cafe"). */
const folded = (text: string) =>
  searchKey(text).normalize("NFD").replace(/\p{M}/gu, "");

/**
 * The dashboards under a tile whose name holds the search, in the order
 * asked: one pass to filter, one sort of what is left (a new array).
 * Last changed is newest first, Screens most first; ties and Name go by
 * name in the reader's language, numbers in order ("Board 9" before
 * "Board 10").
 */
export function filterDashboards(
  items: DashboardItem[],
  show: DashboardShow,
  q: string,
  sort: DashboardSort,
  locale: string,
): DashboardItem[] {
  const needle = folded(q);
  const collator = new Intl.Collator(locale, {
    numeric: true,
    sensitivity: "base",
  });
  const byName = (a: DashboardItem, b: DashboardItem) =>
    collator.compare(a.name, b.name) || a.id.localeCompare(b.id);
  const shown = items.filter(
    (entry) =>
      under(entry, show) &&
      (needle === "" || folded(entry.name).includes(needle)),
  );
  switch (sort) {
    case "changed": {
      const changed = new Map(
        shown.map((entry) => [entry.id, Date.parse(entry.updatedAt)]),
      );
      return shown.sort(
        (a, b) => changed.get(b.id)! - changed.get(a.id)! || byName(a, b),
      );
    }
    case "name":
      return shown.sort(byName);
    case "screens":
      return shown.sort(
        (a, b) => b.screenCount - a.screenCount || byName(a, b),
      );
  }
}

/** Each tile's figure over the whole list; All leaves the archived out. */
export function dashboardCounts(
  items: DashboardItem[],
): Record<DashboardShow, number> {
  const counts: Record<DashboardShow, number> = {
    all: 0,
    onscreens: 0,
    notshown: 0,
    update: 0,
    archived: 0,
  };
  for (const entry of items)
    for (const show of DASHBOARD_SHOWS)
      if (under(entry, show)) counts[show] += 1;
  return counts;
}

/**
 * The list's dashboards with what template updates say about them
 * (11E): "Update available" with the review's URL, an update's copy, and
 * every archived dashboard with the way to its update when one names it
 * (the original kept while its copy is on the screens, the copy archived
 * by switching back). An archived dashboard no install names any more
 * (an older update's original, or every one while the installs cannot
 * be read) stays in the list too: nowhere else lists it.
 */
export function dashboardItems(
  dashboards: readonly DashboardListResponse["dashboards"][number][],
  installs: readonly StoreInstall[],
  workspaceId: string,
): DashboardItem[] {
  return dashboards.map((dashboard): DashboardItem => {
    const note = installs.length ? studioUpdateNote(installs, dashboard) : null;
    const install = note
      ? installs.find((entry) => entry.requestId === note.requestId)
      : undefined;
    const action =
      install && (note?.kind === "available" || note?.kind === "copy")
        ? updateAction(install)
        : null;
    return {
      ...dashboard,
      // One rule with the Templates index (updateAction): an update to
      // review until it is started, then one in progress.
      update:
        note?.kind === "available"
          ? action === "continue"
            ? "progress"
            : "available"
          : note?.kind === "copy"
            ? "copy"
            : null,
      updateAction: action,
      updateHref: install ? installUpdatePath(workspaceId, install) : null,
      archivedAs:
        dashboard.archivedAt === null
          ? null
          : note?.kind === "archived"
            ? "original"
            : note?.kind === "archivedCopy"
              ? "copy"
              : "other",
    };
  });
}

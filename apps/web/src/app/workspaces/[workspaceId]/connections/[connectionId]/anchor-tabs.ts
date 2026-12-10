import { tabHref } from "@/components/data-area/tab-param";

/*
 * The connection page's tabs (spec "Detail page", plan Task 13): each is
 * its own URL (`?tab=sync`), Overview the default without a parameter.
 * The page used to be one long page whose sections had ids, and old
 * links (bookmarks, other pages, notes) carry them as fragments
 * (`…#sync-interval`). A fragment never reaches the server, so the page
 * mounts a HashRedirect built from ANCHOR_TABS: it replaces such a URL
 * with the anchor's tab, the fragment kept, and the panels keep their
 * ids so the scroll still lands.
 */

export const CONNECTION_TABS = [
  "overview",
  "datasets",
  "sync",
  "settings",
] as const;
export type ConnectionTab = (typeof CONNECTION_TABS)[number];
export const DEFAULT_CONNECTION_TAB: ConnectionTab = "overview";

/** Every anchor of the old page and its panels, with its tab now. */
export const ANCHOR_TABS: Record<string, ConnectionTab> = {
  "#freshness": "overview",
  "#connector-access": "overview",

  "#datasets": "datasets",
  "#retention": "datasets",

  "#sync-interval": "sync",
  "#sync-interval-choice": "sync",
  "#history-reload": "sync",
  "#custom-api-requests": "sync",
  "#record-skips": "sync",
  "#item-images": "sync",

  "#finish-setup": "settings",
  "#edit-connection": "settings",
  "#connection-project": "settings",
  "#project-selection": "settings",
  "#store-connection-name": "settings",
  "#sc-name": "settings",
  "#sc-row-limit": "settings",
  "#replace-key": "settings",
  "#custom-api-login": "settings",
  "#add-ad-account": "settings",
  "#app-store-analytics": "settings",
  "#app-store-reviews": "settings",
  "#danger-zone": "settings",
  "#sign-in": "settings",
  "#provider-settings": "settings",
};

/**
 * The URL of `tab` of the connection at `basePath`, with `anchor` (an id,
 * without "#") to scroll to on arrival.
 */
export function connectionTabHref(
  basePath: string,
  tab: ConnectionTab,
  anchor?: string,
): string {
  const href = tabHref(basePath, tab, DEFAULT_CONNECTION_TAB);
  return anchor ? `${href}#${anchor}` : href;
}

/**
 * HashRedirect's map for the tab shown: each anchor of another tab to
 * that tab's URL with the anchor. The shown tab's own anchors are left
 * out: they already land, and a redirect to the same URL would repeat.
 * The page mounts it with `keepQuery`, so the URL's other parameters stay.
 */
export function anchorRedirects(
  basePath: string,
  current: ConnectionTab,
): Record<string, string> {
  const map: Record<string, string> = {};
  for (const [hash, tab] of Object.entries(ANCHOR_TABS))
    if (tab !== current)
      map[hash] = connectionTabHref(basePath, tab, hash.slice(1));
  return map;
}

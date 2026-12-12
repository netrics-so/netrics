import { tabHref } from "@/components/data-area/tab-param";

/*
 * A custom API's page (plan Task 20): three tabs that are URLs, the
 * builder (a viewer's read-only summary) by default without a parameter,
 * then `?tab=connections` and `?tab=history`. An unknown `?tab=` shows
 * the builder (tabFromParam). The page used to be one page whose version
 * history had the id `custom-api-history` (the header's "Restore a
 * version" linked to it); that fragment opens the History tab now
 * (HashRedirect).
 */

export const DEFINITION_TABS = ["builder", "connections", "history"] as const;
export type DefinitionTab = (typeof DEFINITION_TABS)[number];
export const DEFAULT_DEFINITION_TAB: DefinitionTab = "builder";

/** The URL of `tab` of the custom API at `basePath`. */
export function definitionTabHref(
  basePath: string,
  tab: DefinitionTab,
): string {
  return tabHref(basePath, tab, DEFAULT_DEFINITION_TAB);
}

/** Old fragments of the single page, to their tab's URL (HashRedirect). */
export function definitionAnchorRedirects(
  basePath: string,
  current: DefinitionTab,
): Record<string, string> {
  return current === "history"
    ? {}
    : { "#custom-api-history": definitionTabHref(basePath, "history") };
}

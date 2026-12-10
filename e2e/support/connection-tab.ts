import type { Page } from "@playwright/test";

import { sourcesDe } from "../../apps/web/src/messages/sources/de.ts";
import { sourcesEn } from "../../apps/web/src/messages/sources/en.ts";
import type { Locale } from "./labels.ts";

export type ConnectionTab = "overview" | "datasets" | "sync" | "settings";

/**
 * Opens a tab of a source's page (plan Task 13) the way a user does: its
 * link in the "Source sections" navigation. Resolves once the tab is the
 * current one.
 */
export async function openConnectionTab(
  page: Page,
  locale: Locale,
  tab: ConnectionTab,
): Promise<void> {
  const t = (locale === "de" ? sourcesDe : sourcesEn).sources
    .connectionPage as typeof sourcesEn.sources.connectionPage;
  const link = page
    .getByRole("navigation", { name: t.tabsLabel })
    .getByRole("link", { name: t.tabs[tab] });
  await link.click();
  await link.and(page.locator('[aria-current="page"]')).waitFor();
}

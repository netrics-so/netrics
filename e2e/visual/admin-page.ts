import { test, type BrowserContext, type Page } from "@playwright/test";

import { checkAreaPage, openAreaPage } from "./area-page.ts";
import {
  seedAdminWorkspace,
  type AdminSeedOptions,
  type AdminWorkspace,
} from "./admin-seed.ts";
import type { Locale, Variant } from "./variants.ts";

/**
 * How admin.visual.spec.ts opens a page of the Admin area, an entry page
 * or a page outside the shell on its seed (admin-seed.ts) and snaps it:
 * the general harness (area-page.ts) on the Admin seed.
 */

/** What an entry page's state checks (axe, 320 px): its one `main`. */
export const ENTRY_TARGET = "main";

const acceptLanguage = (locale: Locale) =>
  locale === "de" ? "de-DE,de;q=0.9" : "en-US,en;q=0.9";

/**
 * A seeded workspace (`seed`: what the state needs), opened at `path` in
 * the variant's size, theme and language, with the page's clock at the
 * seed's. The seed's addresses come from the running test (test.info()).
 * The browser asks for the variant's language, so a signed-out page
 * (`account: "none"`) is in it too.
 *
 * An entry page is snapped as the window shows it (its brand pane lies
 * outside `main`) and declared with entryVariants:
 * `checkAdminPage(page, name, v, { viewport: true, target: page.locator(ENTRY_TARGET) })`.
 * A page outside the shell keeps the default target.
 */
export async function openAdminPage(
  page: Page,
  context: BrowserContext,
  v: Variant,
  path: (seed: AdminWorkspace) => string,
  seed: Omit<AdminSeedOptions, "locale"> = {},
): Promise<AdminWorkspace> {
  const testInfo = test.info();
  await page.setExtraHTTPHeaders({
    "accept-language": acceptLanguage(v.locale),
  });
  return openAreaPage(
    page,
    context,
    v,
    (page, locale) => seedAdminWorkspace(page, testInfo, { ...seed, locale }),
    path,
  );
}

/** Snaps an Admin or entry state and checks it (checkAreaPage). */
export const checkAdminPage: typeof checkAreaPage = checkAreaPage;

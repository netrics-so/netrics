import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { THEME_COOKIE } from "../../apps/web/src/lib/preference-cookies.ts";
import { ORIGIN } from "../support/origin.ts";
import { seedDataWorkspace, type DataWorkspace } from "./data-seed.ts";
import {
  expectNoA11yViolations,
  expectNoHorizontalOverflow,
  forEachPageVariant,
  snap,
  useSize,
  type Variant,
} from "./variants.ts";

/**
 * The rebuilt Data pages (stage 2, plan Task 11 on), one state per test
 * in the reduced page matrix (forEachPageVariant: 10 baselines a state):
 * the seeded Data workspace (data-seed.ts) with the browser's clock
 * pinned to the seed's, so relative times and figures are the same in
 * every run. Each state snaps the content container (the shell has its
 * own checks, shell.visual.spec.ts), runs axe on it, and at 320 px wide
 * checks that nothing overflows sideways.
 *
 * A later page task adds its state here: a test in forEachPageVariant
 * that calls openDataPage with its path, waits for what makes the page
 * ready, then checkDataPage.
 *
 * Test ids and CSS locators only (the container's Firefox crashes on
 * role queries, gallery.visual.spec.ts).
 */
const CONTENT = '[data-testid="content"]';

/**
 * A seeded workspace, opened at `path` (below the workspace) in the
 * variant's size and theme, with the page's clock at the seed's.
 */
async function openDataPage(
  page: Page,
  context: BrowserContext,
  v: Variant,
  path: (seed: DataWorkspace) => string,
): Promise<DataWorkspace> {
  await useSize(page, v);
  const seed = await seedDataWorkspace(page, { locale: v.locale });
  await context.addCookies([
    { name: THEME_COOKIE, value: v.theme, url: ORIGIN },
  ]);
  // Timers keep running; only the time stands still.
  await page.clock.setFixedTime(seed.clock);
  await page.goto(`/workspaces/${seed.workspaceId}${path(seed)}`);
  await expect(page.locator("html")).toHaveAttribute("data-theme", v.theme);
  await expect(page.locator("html")).toHaveAttribute("lang", v.locale);
  return seed;
}

/**
 * Snaps the content container as `name`, runs axe on it, then checks
 * 320 px for sideways overflow. The pointer rests on the page's title,
 * where nothing reacts to it.
 */
async function checkDataPage(page: Page, name: string, v: Variant) {
  await page.locator(`${CONTENT} h1`).first().hover();
  await snap(page, name, v, page.getByTestId("content"));
  await expectNoA11yViolations(page, [], [CONTENT]);
  await page.setViewportSize({ width: 320, height: v.size.height });
  await expectNoHorizontalOverflow(page);
}

forEachPageVariant((v) => {
  test(`sync-health ${v.id}`, async ({ page, context }) => {
    await openDataPage(page, context, v, () => "/sync");
    const table = page.locator(`${CONTENT} table`);
    await expect(table.locator('[data-slot="data-table-row"]')).toHaveCount(25);
    // Hydrated: the relative times are written in the browser.
    await expect(table.locator("time").first()).toHaveText(/\S/);
    await checkDataPage(page, "sync-health", v);
  });
});

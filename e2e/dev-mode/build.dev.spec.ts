import { expect, test } from "@playwright/test";

import { hydrated } from "../support/hydrated.ts";
import { seedBuildWorkspace } from "../visual/build-seed.ts";
import { watchDevErrors } from "./dev-check.ts";

/*
 * The Build area in `next dev` (#1241): the Dashboards list, a dashboard's
 * page (its header with actions), a question from that header, and Back.
 *
 * LEGACY SELECTORS. Today's Build pages are the old ones: no PageHeader,
 * and no element built in a server component is handed to a client
 * component on this path yet, so this journey proves only that the
 * area's server components render in development and nothing logs an
 * error. It becomes the hand-over check once the pages are rebuilt on
 * @netrics/ui. Its selectors are the old pages' English control names
 * ("Delete" by `.first()`, the dashboard's link by its name): the
 * rebuild of the Build plan (docs/superpowers/plans/
 * 2026-12-13-web-ui-build-area.md) Task 13 (Dashboards list), Task 14
 * (Create dashboard flyout) and Task 16 (Dashboard page) is expected to
 * break them. A failure here right after one of those tasks is not a
 * regression: rewrite the steps with the new pages' roles and catalog
 * names (and keep one header action and one flyout).
 */
test("Build: Dashboards, New dashboard, a dashboard, its Delete question, Back", async ({
  page,
}) => {
  const check = watchDevErrors(page);
  const seed = await seedBuildWorkspace(page, { locale: "en" });
  const base = `/workspaces/${seed.workspaceId}`;
  const lobby = seed.names.lobby!;

  await page.goto(`${base}/dashboards`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await check.healthy("Dashboards");

  // The create flyout (plan Task 14), opened from the header and closed.
  await page
    .getByTestId("content")
    .getByRole("link", { name: "New dashboard" })
    .first()
    .click();
  const create = page.getByRole("dialog", { name: "New dashboard" });
  await expect(create).toBeVisible();
  await check.healthy("the New dashboard flyout");
  await page.keyboard.press("Escape");
  await expect(create).toHaveCount(0);
  await expect(page).toHaveURL(`${base}/dashboards`);

  await page.getByRole("link", { name: lobby, exact: true }).first().click();
  await expect(page).toHaveURL(`${base}/dashboards/${seed.dashboards.lobby}`);
  await expect(
    page.getByRole("heading", { level: 1, name: lobby }),
  ).toBeVisible();
  await check.healthy("a dashboard's page");

  // A question from the header's overflow menu, answered No (Task 16:
  // the page's Delete moved into "More actions").
  const more = page
    .getByTestId("content")
    .locator("header")
    .first()
    .getByRole("button", { name: "More actions" });
  await hydrated(more);
  await more.click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  const question = page.getByRole("alertdialog").or(page.getByRole("dialog"));
  await expect(question).toBeVisible();
  await check.healthy("the Delete question");
  await page.keyboard.press("Escape");
  await expect(question).toHaveCount(0);

  await page.goBack();
  await expect(page).toHaveURL(`${base}/dashboards`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await check.healthy("Back to Dashboards");
});

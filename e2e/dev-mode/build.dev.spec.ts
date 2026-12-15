import { expect, test } from "@playwright/test";

import { seedBuildWorkspace } from "../visual/build-seed.ts";
import { watchDevErrors } from "./dev-check.ts";

/*
 * The Build area in `next dev` (#1241): the Dashboards list, a dashboard's
 * page (its header with actions), a dialog from that header, and Back.
 * Enough to render the area's server components that hand elements to
 * client components, which `next dev` alone hands over lazily (#1227).
 */
test("Build: Dashboards, a dashboard, its Delete question, Back", async ({
  page,
}) => {
  const check = watchDevErrors(page);
  const seed = await seedBuildWorkspace(page, { locale: "en" });
  const base = `/workspaces/${seed.workspaceId}`;
  const lobby = seed.names.lobby!;

  await page.goto(`${base}/dashboards`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await check.healthy("Dashboards");

  await page.getByRole("link", { name: lobby, exact: true }).first().click();
  await expect(page).toHaveURL(`${base}/dashboards/${seed.dashboards.lobby}`);
  await expect(
    page.getByRole("heading", { level: 1, name: lobby }),
  ).toBeVisible();
  await check.healthy("a dashboard's page");

  // A question from the header's actions, answered No.
  await page.getByRole("button", { name: "Delete" }).first().click();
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

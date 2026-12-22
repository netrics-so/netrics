import { expect, test } from "@playwright/test";

import { hydrated } from "../support/hydrated.ts";
import { startWorkspace } from "../support/session.ts";
import { watchDevErrors } from "./dev-check.ts";

/*
 * The Admin area in `next dev` (#1241): Team, Projects (a table with a
 * flyout), a new project through it, the workspace's settings, and Back.
 * It proves that the area's server components render in development and
 * that nothing logs an error; the pages' own journeys prove the rest.
 */
test("Admin: Team, Projects, a new project, Settings, Back", async ({
  page,
}) => {
  const check = watchDevErrors(page);
  const { workspaceId } = await startWorkspace(page, "en");
  const base = `/workspaces/${workspaceId}`;

  await page.goto(`${base}/team`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await check.healthy("Team");

  await page.goto(`${base}/settings/projects`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await check.healthy("Projects");
  // The header's (the empty state offers it too).
  const create = page
    .getByRole("link", { name: "New project", exact: true })
    .first();
  await hydrated(create);
  await create.click();
  const flyout = page.getByTestId("project-flyout");
  await expect(flyout).toBeVisible();
  const name = flyout.getByLabel("Name", { exact: true });
  await hydrated(name);
  await name.fill("Dev mode");
  await flyout
    .getByRole("button", { name: "Create project", exact: true })
    .click();
  await expect(
    page
      .getByRole("table", { name: "Projects", exact: true })
      .getByRole("link", { name: /^Dev mode/ }),
  ).toBeVisible();
  await check.healthy("a new project");

  await page.goto(`${base}/settings`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await check.healthy("Settings");

  await page.goBack();
  await expect(page).toHaveURL(`${base}/settings/projects`);
  await check.healthy("Back to Projects");
});

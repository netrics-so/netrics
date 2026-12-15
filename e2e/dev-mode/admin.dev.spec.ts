import { expect, test } from "@playwright/test";

import { startWorkspace } from "../support/session.ts";
import { watchDevErrors } from "./dev-check.ts";

/*
 * The Admin area in `next dev` (#1241): Team, Projects (a list with a
 * form), a new project, the workspace's settings, and Back.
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
  await page.getByRole("textbox").first().fill("Dev mode");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(
    page.getByRole("button", { name: "Rename Dev mode" }),
  ).toBeVisible();
  await check.healthy("a new project");

  await page.goto(`${base}/settings`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await check.healthy("Settings");

  await page.goBack();
  await expect(page).toHaveURL(`${base}/settings/projects`);
  await check.healthy("Back to Projects");
});

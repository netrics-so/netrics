import { expect, test } from "@playwright/test";

import { startWorkspace } from "../support/session.ts";
import { watchDevErrors } from "./dev-check.ts";

/*
 * The Admin area in `next dev` (#1241): Team, Projects (a list with a
 * form), a new project, the workspace's settings, and Back.
 *
 * LEGACY SELECTORS. Today's Admin pages are the old ones (no PageHeader,
 * no element handed from a server to a client component on this path),
 * so this journey proves only that the area's server components render
 * in development and nothing logs an error. Its selectors are the old
 * pages' English names and positions (the first textbox, "Create
 * project", "Rename Dev mode"). Stage 4 of the redesign (Admin area,
 * docs/superpowers/specs/2026-12-06-web-ui-redesign-design.md,
 * "Stages"; no plan yet) rebuilds Team, Projects and Settings and is
 * expected to break them. A failure here right after that is not a
 * regression: rewrite the steps with the new pages' roles and catalog
 * names (and add one header action and one flyout).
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

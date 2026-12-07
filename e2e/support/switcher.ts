import { expect, type Page } from "@playwright/test";

/*
 * The workspace switcher at the bottom of the menu (Task 9): its trigger
 * names the workspace and, under it, the active project ("All projects",
 * or the workspace kind when there are no projects); its popover lists
 * the workspaces and projects.
 */

/** The switcher's trigger in the menu. */
export const workspaceSwitcher = (page: Page) =>
  page.getByTestId("workspace-switcher");

/** Opens the switcher's popover and answers it. */
export async function openWorkspaceSwitcher(page: Page) {
  await workspaceSwitcher(page).click();
  const popover = page.getByTestId("workspace-switcher-popover");
  await expect(popover).toBeVisible();
  return popover;
}

/** Makes `name` the active project ("All projects" by its label). */
export async function chooseProject(page: Page, name: string) {
  const popover = await openWorkspaceSwitcher(page);
  await popover.getByRole("button", { name, exact: true }).click();
  await expect(popover).toHaveCount(0);
  await expect(workspaceSwitcher(page)).toContainText(name);
}

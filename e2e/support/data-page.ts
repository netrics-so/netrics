import { expect, type Locator, type Page } from "@playwright/test";

import { hydrated } from "./hydrated.ts";
import { fill, type labels } from "./labels.ts";

/*
 * The Data & measures page (stage 2, Task 24) by role: its list tabs,
 * the tables of each list, the New menu and a row's menu. Editors open
 * on the same page (`?model=`, `?preparation=`, `?reference=`).
 */

type Labels = ReturnType<typeof labels>;
export type DataSection = "datasets" | "preparations" | "models";

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The navigation of the three lists. */
export const dataTabs = (page: Page, t: Labels) =>
  page.getByRole("navigation", { name: t.list.tabsLabel });

/** A list's tab link ("Models 2"). */
export const dataTab = (page: Page, t: Labels, section: DataSection) =>
  dataTabs(page, t).getByRole("link", {
    name: new RegExp("^" + escape(t.list.tabs[section])),
  });

/** Shows a list by its tab and waits for its table. */
export async function openList(page: Page, t: Labels, section: DataSection) {
  await dataTab(page, t, section).click();
  await expect(dataTab(page, t, section)).toHaveAttribute(
    "aria-current",
    "page",
  );
}

/** A list's table, named like its tab. */
export const dataTable = (page: Page, t: Labels, section: DataSection) =>
  page.getByRole("table", { name: t.list.tabs[section] });

/** The row link of `name` in a list (its name starts the link's). */
export const rowLink = (
  page: Page,
  t: Labels,
  section: DataSection,
  name: string,
): Locator =>
  dataTable(page, t, section).getByRole("link", {
    name: new RegExp("^" + escape(name)),
  });

/** Opens the read-only preview of the table `name` (its row link). */
export async function previewTable(page: Page, t: Labels, name: string) {
  await rowLink(page, t, "datasets", name).click();
  await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
}

/** Opens a new preparation of the table `name`: its preview, then Prepare. */
export async function prepareTable(page: Page, t: Labels, name: string) {
  await previewTable(page, t, name);
  await page.getByRole("link", { name: t.list.preview.prepare }).click();
  await expect(
    page.getByRole("textbox", { name: t.preparationName }),
  ).toBeVisible();
}

/**
 * The page's New button. PageHeader renders its primary action twice
 * (the header and the pinned bar, inert until pinned); the one that can
 * be reached is the one a user sees.
 */
export const newButton = (page: Page, t: Labels) =>
  page
    .getByRole("main")
    .getByRole("button", { name: t.list.new, exact: true })
    .filter({ visible: true });

/** Opens a new model, preparation or reference table from the New menu. */
export async function createNew(
  page: Page,
  t: Labels,
  kind: "model" | "preparation" | "reference",
) {
  await newButton(page, t).click();
  await page.getByRole("menuitem", { name: t.list.newItems[kind] }).click();
}

/** Opens the row menu of `name` and runs its item `action`. */
export async function rowAction(
  page: Page,
  t: Labels,
  section: DataSection,
  name: string,
  action: string,
) {
  const button = dataTable(page, t, section).getByRole("button", {
    name: fill(t.list.menuLabel, { name }),
  });
  // A click before React hydrated the row reaches no listener (the page
  // shows its server markup first).
  await hydrated(button);
  await button.click();
  await page.getByRole("menuitem", { name: action, exact: true }).click();
}

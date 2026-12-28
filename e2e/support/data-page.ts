import { expect, type Locator, type Page } from "@playwright/test";

import { hydrated } from "./hydrated.ts";
import { fill, type labels } from "./labels.ts";
import { still } from "./layers.ts";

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

/*
 * The preparation editor (stage 2, Task 27): its steps are a list named
 * "Applied steps", each a row with the step's button, its Edit button
 * while selected and a menu named "Actions for <step>"; "Add a step"
 * opens a menu of the kinds.
 */

/** The preparation's steps, one list item each. */
export const stepRows = (page: Page, t: Labels) =>
  page.getByRole("list", { name: t.steps }).getByRole("listitem");

/** Opens a new step of `kind` (its name, such as t.filter). */
export async function addStep(page: Page, t: Labels, kind: string) {
  await page.getByRole("button", { name: t.addStep }).click();
  const menu = page.getByRole("menu", { name: t.addStep });
  await still(menu);
  await menu.getByRole("menuitem", { name: kind, exact: true }).click();
}

/** Runs `item` (such as t.moveStepUp) from the menu of the step `name`. */
export async function stepAction(
  page: Page,
  t: Labels,
  name: string,
  item: string,
) {
  await page
    .getByRole("button", {
      name: fill(t.preparationEditor.stepActions, { name }),
    })
    .click();
  await page.getByRole("menuitem", { name: item, exact: true }).click();
}

/** The editor's way back to the list (a link). */
export const backToData = (page: Page, t: Labels) =>
  page.getByRole("link", { name: t.back, exact: true });

/*
 * The model editor (stage 2, Task 30): its parts are tabs in a list
 * named "Parts of the model", each with its count and, while it holds
 * something to fix, the words of its error mark.
 */

/** A tab of the model editor's parts ("Measures 2"), by its label. */
export const modelTab = (
  page: Page,
  t: Labels,
  part: "tables" | "relationships" | "measures" | "dimensions",
) =>
  page.getByRole("tablist", { name: t.modelEditor.parts }).getByRole("tab", {
    name: new RegExp("^" + escape(t.modelEditor.tabs[part])),
  });

/** Shows a part of the model editor (its tab). */
export async function openModelTab(
  page: Page,
  t: Labels,
  part: "tables" | "relationships" | "measures" | "dimensions",
) {
  const tab = modelTab(page, t, part);
  await hydrated(tab);
  await tab.click();
  await expect(tab).toHaveAttribute("aria-selected", "true");
}

/** The list of the model's measures or dimensions (their tab's table). */
export const modelItems = (
  page: Page,
  t: Labels,
  part: "measures" | "dimensions",
) =>
  page.getByRole("table", {
    name:
      part === "measures"
        ? t.modelEditor.measuresTable
        : t.modelEditor.dimensionsTable,
  });

/**
 * The open flyout of a measure or dimension: the dialog that holds its
 * form (a picker's popup closing meanwhile is a dialog too).
 */
export const itemFlyout = (page: Page) =>
  page.getByRole("dialog").filter({ has: page.locator("form") });

/**
 * Opens the flyout of a new measure or dimension: its tab, then New
 * measure / New dimension (above the list, or in its empty state).
 */
export async function newModelItem(
  page: Page,
  t: Labels,
  kind: "measure" | "dimension",
) {
  await openModelTab(page, t, kind === "measure" ? "measures" : "dimensions");
  await page
    .getByRole("button", {
      name:
        kind === "measure"
          ? t.modelEditor.newMeasure
          : t.modelEditor.newDimension,
      exact: true,
    })
    .first()
    .click();
  await expect(itemFlyout(page)).toBeVisible();
}

/** Opens the flyout of the measure or dimension `name` (its row). */
export async function editModelItem(
  page: Page,
  t: Labels,
  part: "measures" | "dimensions",
  name: string,
) {
  await openModelTab(page, t, part);
  await modelItems(page, t, part)
    .getByRole("button", { name: new RegExp("^" + escape(name)) })
    .first()
    .click();
  await expect(itemFlyout(page)).toBeVisible();
}

/** Applies the open flyout (Add measure, Apply changes, ...) and waits for it to close. */
export async function applyItem(page: Page, name: string) {
  await page.getByRole("button", { name, exact: true }).click();
  await expect(itemFlyout(page)).toHaveCount(0);
}

/** Adds the table `name` to the model (Tables tab, Add table). */
export async function addModelTable(page: Page, t: Labels, name: string) {
  await openModelTab(page, t, "tables");
  await page.getByRole("combobox", { name: t.modelEditor.addTable }).click();
  // An option's name is the table's and its source line's.
  await page
    .getByRole("option", { name: new RegExp("^" + escape(name)) })
    .click();
  await expect(
    page
      .getByRole("list", { name: t.modelEditor.tabs.tables })
      .getByRole("heading", { name, exact: true }),
  ).toBeVisible();
}

/*
 * The reference table editor (stage 2, Task 32): its fields in a table
 * (the type of each a Select named "Type of {field}"), its rows in an
 * editable grid.
 */

/** The table of the reference table's fields. */
export const referenceFields = (page: Page, t: Labels) =>
  page.getByRole("table", { name: t.referenceEditor.fieldsLabel });

/** The type Select of the field `name`. */
export const fieldType = (page: Page, t: Labels, name: string) =>
  page.getByRole("combobox", {
    name: fill(t.referenceEditor.typeOf, { name }),
    exact: true,
  });

/** The rows grid. */
export const referenceGrid = (page: Page, t: Labels) =>
  page.getByRole("grid", { name: t.referenceEditor.rowsLabel });

/** A value cell of the grid, both counted from 0 (the header row and the checkbox cells left out). */
export const gridCell = (page: Page, t: Labels, row: number, column: number) =>
  referenceGrid(page, t)
    .getByRole("row")
    .nth(row + 1)
    .getByRole("gridcell")
    .nth(column + 1);

/** Pastes a whole table (header line first) through "Paste a table". */
export async function pasteReferenceTable(page: Page, t: Labels, text: string) {
  const open = page.getByRole("button", {
    name: t.referenceEditor.pasteTitle,
    exact: true,
  });
  await hydrated(open);
  await open.click();
  await page.getByRole("textbox", { name: t.pasteTable }).fill(text);
  await applyItem(page, t.importTable);
}

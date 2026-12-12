import { expect, test } from "@playwright/test";
import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { salesEu, salesUs } from "./fixtures/journey.ts";
import { createModel, readModel } from "./support/api.ts";
import { hydrated } from "./support/hydrated.ts";
import {
  backToData,
  createNew,
  editModelItem,
  itemFlyout,
  modelItems,
  modelTab,
  openList,
  openModelTab,
} from "./support/data-page.ts";
import { fill, labels, type Locale } from "./support/labels.ts";
import { choose } from "./support/select.ts";
import { seedReferenceTable, startWorkspace } from "./support/session.ts";

/*
 * The model editor on the editor frame (stage 2, Task 30): its parts in
 * four tabs with counts and error marks, Back to data asking once, and
 * Save in the "…" menu on a phone.
 */

test("Back to data from a dirty model asks once; Stay keeps it guarded", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const common = (locale === "de" ? commonDe : commonEn).common;
  const { workspaceId } = await startWorkspace(page, locale);
  await seedReferenceTable(page, workspaceId, salesEu);
  await page.goto(`/workspaces/${workspaceId}/data`);
  await openList(page, t, "models");
  await createNew(page, t, "model");
  const name = page.getByRole("textbox", { name: t.modelName });
  await hydrated(name);
  await name.fill("Unsaved model");
  const questions = page.getByRole("alertdialog");

  await backToData(page, t).click();
  await expect(questions).toHaveCount(1);
  await questions.getByRole("button", { name: common.stay }).click();
  await expect(questions).toHaveCount(0);
  // No second question comes after the first is answered: the editor
  // takes typing again (a second question would hold the focus), and
  // still none shows.
  await name.fill("Unsaved model");
  await expect(name).toHaveValue("Unsaved model");
  await expect(name).toBeFocused();
  await expect(questions).toHaveCount(0);

  // Still guarded: browser Back asks.
  await page.goBack();
  await expect(questions).toHaveCount(1);
  await questions.getByRole("button", { name: common.stay }).click();
  await expect(name).toHaveValue("Unsaved model");
  // Leave leaves once, onto the Models list.
  await backToData(page, t).click();
  await expect(questions).toHaveCount(1);
  await questions.getByRole("button", { name: common.leave }).click();
  await expect(page).not.toHaveURL(/model=/);
  await expect(questions).toHaveCount(0);
  await expect(name).toHaveCount(0);

  // Again dirty, Stay at Back to data: a reload still asks (the browser's
  // own question, beforeunload).
  await createNew(page, t, "model");
  await hydrated(name);
  await name.fill("Unsaved again");
  await backToData(page, t).click();
  await questions.getByRole("button", { name: common.stay }).click();
  await expect(questions).toHaveCount(0);
  let unloadAsked = false;
  page.once("dialog", (dialog) => {
    unloadAsked = dialog.type() === "beforeunload";
    void dialog.dismiss();
  });
  await page.reload({ timeout: 3_000 }).catch(() => undefined);
  await expect.poll(() => unloadAsked).toBe(true);
  await expect(name).toHaveValue("Unsaved again");
});

test("two tables and a relationship: counts on the tabs, a mark on the one to fix", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const sales = await seedReferenceTable(page, workspaceId, salesEu);
  const other = await seedReferenceTable(page, workspaceId, salesUs);
  const modelId = await createModel(page, workspaceId, {
    name: "Two tables",
    definition: {
      version: 1,
      datasets: [sales, other],
      relationships: [],
      dimensions: [],
      measures: [
        {
          id: "orders",
          name: "Orders",
          kind: "aggregate",
          datasetId: sales,
          aggregate: { id: "orders", name: "Orders", op: "count" },
        },
      ],
    },
  });
  await page.goto(`/workspaces/${workspaceId}/data?model=${modelId}`);
  const tables = modelTab(page, t, "tables");
  await hydrated(tables);
  await expect(tables).toHaveAccessibleName(`${t.modelEditor.tabs.tables} 2`);
  // A model with measures opens at them, the part edited most.
  await expect(modelTab(page, t, "measures")).toHaveAttribute(
    "aria-selected",
    "true",
  );

  // A relationship without its keys marks its tab, and Publish says
  // where to look.
  await modelTab(page, t, "relationships").click();
  await page.getByRole("button", { name: t.addRelationship }).click();
  const relationships = modelTab(page, t, "relationships");
  await expect(relationships).toHaveAccessibleName(
    `${t.modelEditor.tabs.relationships} 1 ${t.modelEditor.problem}`,
  );
  const publish = page
    .locator('[data-slot="page-header"]')
    .getByRole("button", { name: t.publish, exact: true });
  await expect(publish).toHaveAccessibleDescription(
    fill(t.modelEditor.publishFixTab, {
      tab: t.modelEditor.tabs.relationships,
    }),
  );
  // Its form is open under its row: the keys make it complete.
  const form = page.getByRole("group", { name: /→/ });
  await choose(form.getByRole("combobox", { name: t.leftKey }), "App");
  await choose(form.getByRole("combobox", { name: t.rightKey }), "App");
  await expect(relationships).toHaveAccessibleName(
    `${t.modelEditor.tabs.relationships} 1`,
  );
  await expect(
    page.getByRole("heading", {
      name: `${salesEu.name}.App → ${salesUs.name}.App`,
    }),
  ).toBeVisible();

  await page
    .locator('[data-slot="page-header"]')
    .getByRole("button", { name: t.save, exact: true })
    .click();
  await expect
    .poll(
      async () =>
        (await readModel(page, workspaceId, "Two tables")).value.relationships
          .length,
    )
    .toBe(1);
});

test("on a phone, Save is the first item of the … menu", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  await page.setViewportSize({ width: 375, height: 800 });
  const { workspaceId } = await startWorkspace(page, locale);
  await seedReferenceTable(page, workspaceId, salesEu);
  await page.goto(`/workspaces/${workspaceId}/data?section=models&model=new`);
  const more = page.getByTestId("page-more");
  await hydrated(more);
  await more.click();
  const items = page.getByRole("menuitem");
  await expect(items.first()).toHaveText(t.save);
  // Nothing to save yet, and it says why.
  await expect(items.first()).toHaveAccessibleDescription(
    t.modelEditor.measureFirst,
  );
});

test("on a phone, Preview at a closed incomplete relationship shows it: the model's tab, the row, the key", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  await page.setViewportSize({ width: 375, height: 800 });
  const { workspaceId } = await startWorkspace(page, locale);
  const sales = await seedReferenceTable(page, workspaceId, salesEu);
  const other = await seedReferenceTable(page, workspaceId, salesUs);
  const modelId = await createModel(page, workspaceId, {
    name: "Phone model",
    definition: {
      version: 1,
      datasets: [sales, other],
      relationships: [],
      dimensions: [],
      measures: [
        {
          id: "orders",
          name: "Orders",
          kind: "aggregate",
          datasetId: sales,
          aggregate: { id: "orders", name: "Orders", op: "count" },
        },
      ],
    },
  });
  await page.goto(`/workspaces/${workspaceId}/data?model=${modelId}`);
  await openModelTab(page, t, "relationships");
  await page.getByRole("button", { name: t.addRelationship }).click();
  // Its form opens; Done closes it, incomplete.
  await page
    .getByRole("button", {
      name: new RegExp("^" + t.modelEditor.doneRelationship),
    })
    .click();
  const modelPane = page.getByRole("tab", {
    name: t.modelEditor.edit,
    exact: true,
  });
  await page
    .getByRole("tab", { name: t.modelEditor.preview, exact: true })
    .click();
  await expect(modelPane).toHaveAttribute("aria-selected", "false");
  await page
    .getByRole("region", { name: t.preview, exact: true })
    .getByRole("button", { name: t.preview, exact: true })
    .click();
  // The model's pane is in front, the row's form open, its key focused.
  await expect(modelPane).toHaveAttribute("aria-selected", "true");
  const key = page.getByRole("combobox", { name: t.leftKey, exact: true });
  await expect(key).toBeFocused();
  await expect(key).toHaveAccessibleDescription(t.modelEditor.keyRequired);
});

/*
 * Measures and dimensions (stage 2, Task 31): each edited in a flyout from
 * its list. On a phone the flyout is the bottom sheet; unsaved input asks
 * once before it closes; Preview at a measure that cannot be sent opens
 * it, the field marked and focused, the model's pane in front.
 */
test("on a phone, a measure's flyout asks before it drops typed input, and Preview opens a measure that cannot run", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  await page.setViewportSize({ width: 375, height: 800 });
  const { workspaceId } = await startWorkspace(page, locale);
  const sales = await seedReferenceTable(page, workspaceId, salesEu);
  const modelId = await createModel(page, workspaceId, {
    name: "Phone measures",
    definition: {
      version: 1,
      datasets: [sales],
      relationships: [],
      dimensions: [],
      measures: [
        {
          id: "orders",
          name: "Orders",
          kind: "aggregate",
          datasetId: sales,
          aggregate: { id: "orders", name: "Orders", op: "count" },
        },
        {
          id: "countries",
          name: "Countries",
          kind: "aggregate",
          datasetId: sales,
          aggregate: {
            id: "countries",
            name: "Countries",
            op: "sum",
            fieldId: "country",
          },
        },
      ],
    },
  });
  await page.goto(`/workspaces/${workspaceId}/data?model=${modelId}`);
  // The editor's own h1: its parts rendered in the browser.
  await expect(
    page.getByRole("heading", { level: 1, name: "Phone measures" }),
  ).toBeVisible();
  // It opens at Measures, marked: a column that does not fit.
  await expect(modelTab(page, t, "measures")).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await editModelItem(page, t, "measures", "Orders");
  const flyout = itemFlyout(page);
  const name = flyout.getByRole("textbox", {
    name: t.measureName,
    exact: true,
  });
  await name.fill("All orders");
  // Typed but not applied, the model itself clean: browser Back asks once
  // (the page's Stay / Leave), and Stay keeps the flyout and its input.
  const common = (locale === "de" ? commonDe : commonEn).common;
  await page.goBack();
  const questions = page.getByRole("alertdialog");
  await expect(questions).toHaveCount(1);
  await questions.getByRole("button", { name: common.stay }).click();
  await expect(questions).toHaveCount(0);
  await expect(name).toHaveValue("All orders");
  await expect(page).toHaveURL(new RegExp(`model=${modelId}`));
  await name.focus();
  await page.keyboard.press("Escape");
  const question = page.getByRole("alertdialog", {
    name: t.modelEditor.discardTitle,
  });
  await question
    .getByRole("button", { name: t.modelEditor.keepEditing })
    .click();
  await expect(name).toHaveValue("All orders");
  await expect(question).toHaveCount(0);
  // Discard: closed, the measure as it was, and no question for the page.
  await flyout.getByRole("button", { name: t.cancel, exact: true }).click();
  await question.getByRole("button", { name: t.modelEditor.discard }).click();
  await expect(flyout).toHaveCount(0);
  await expect(modelItems(page, t, "measures")).not.toContainText("All orders");
  const noSideways = await page.evaluate(
    () =>
      document.scrollingElement!.scrollWidth -
      document.scrollingElement!.clientWidth,
  );
  expect(noSideways).toBe(0);

  // Preview from the preview pane: the model's pane comes forward with
  // the measure's flyout, its column marked and focused.
  await page
    .getByRole("tab", { name: t.modelEditor.preview, exact: true })
    .click();
  await page
    .getByRole("region", { name: t.preview, exact: true })
    .getByRole("button", { name: t.preview, exact: true })
    .click();
  await expect(flyout).toHaveAccessibleName("Countries");
  const column = flyout.getByRole("combobox", { name: t.field, exact: true });
  await expect(column).toHaveAttribute("aria-invalid", "true");
  await expect(column).toBeFocused();
  // Behind the open flyout (hidden from assistive technology meanwhile).
  await expect(
    page.getByRole("tab", {
      name: t.modelEditor.edit,
      exact: true,
      includeHidden: true,
    }),
  ).toHaveAttribute("aria-selected", "true");
});

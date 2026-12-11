import { expect, test } from "@playwright/test";
import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { salesEu, salesUs } from "./fixtures/journey.ts";
import { createModel, readModel } from "./support/api.ts";
import { hydrated } from "./support/hydrated.ts";
import {
  backToData,
  createNew,
  modelTab,
  openList,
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
  // No second question comes after the first is answered.
  await page.waitForTimeout(300);
  await expect(questions).toHaveCount(0);
  await expect(name).toHaveValue("Unsaved model");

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

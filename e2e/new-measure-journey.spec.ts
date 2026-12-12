import { expect, test } from "@playwright/test";
import type { SemanticModelDefinition } from "@netrics/domain";
import { salesEu } from "./fixtures/journey.ts";
import { createModel, readModel } from "./support/api.ts";
import {
  applyItem,
  editModelItem,
  itemFlyout,
  modelItems,
  newModelItem,
} from "./support/data-page.ts";
import { choose, optionsOf } from "./support/select.ts";
import { fill, labels, type Locale } from "./support/labels.ts";
import { seedReferenceTable, startWorkspace } from "./support/session.ts";

/**
 * A new measure starts with an empty name that typing fills, and a sum
 * offers only number columns (#631).
 */
test("a new measure is named by typing and sums only numbers", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const exact = { exact: true } as const;

  const { workspaceId } = await startWorkspace(page, locale);
  const datasetId = await seedReferenceTable(page, workspaceId, salesEu);
  const definition: SemanticModelDefinition = {
    version: 1,
    datasets: [datasetId],
    relationships: [],
    dimensions: [],
    measures: [
      {
        id: "orders",
        name: "Orders",
        kind: "aggregate",
        datasetId,
        aggregate: { id: "orders", name: "Orders", op: "count" },
      },
    ],
  };
  const modelId = await createModel(page, workspaceId, {
    name: "Measures",
    definition,
  });
  await page.goto(`/workspaces/${workspaceId}/data?model=${modelId}`);
  // A model with measures opens at them.
  const rows = modelItems(page, t, "measures").getByRole("row");
  await expect(rows).toHaveCount(2);
  await newModelItem(page, t, "measure");
  const flyout = itemFlyout(page);
  await expect(flyout).toHaveAccessibleName(t.modelEditor.newMeasure);
  const added = flyout.getByRole("textbox", { name: t.measureName, ...exact });
  // Empty, explained by its placeholder, and ready for typing.
  await expect(added).toHaveValue("");
  await expect(added).toHaveAttribute("placeholder", t.measureNamePlaceholder);
  await expect(added).toBeFocused();
  await page.keyboard.type("Total revenue");
  await expect(added).toHaveValue("Total revenue");

  const column = flyout.getByRole("combobox", { name: t.field, ...exact });
  // Count reads any column.
  expect(await optionsOf(column)).toEqual(salesEu.fields.map((f) => f.name));
  await choose(column, "Country");
  // Sum offers numbers only, and drops the text column chosen for count.
  await choose(
    flyout.getByRole("combobox", { name: t.aggregate, ...exact }),
    t.sum,
  );
  expect(await optionsOf(column)).toEqual(["Revenue"]);
  await expect(column).toHaveText(t.choose);
  await choose(column, "Revenue");
  await applyItem(page, t.addMeasure);
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(2)).toContainText("Total revenue");

  await page.getByRole("button", { name: t.save, ...exact }).click();
  await expect(
    page.getByRole("status").filter({ hasText: t.saved }),
  ).toBeVisible();
  const model = await readModel(page, workspaceId, "Measures");
  expect(model.value.measures[1]).toMatchObject({
    name: "Total revenue",
    kind: "aggregate",
    aggregate: { name: "Total revenue", op: "sum", fieldId: "revenue" },
  });
});

/**
 * A sum of a text column, saved before the picker offered only numbers,
 * keeps its column, marked as not fitting and explained, and the rest of
 * the model can still be saved (#631).
 */
test("a stored column that no longer fits stays and the model saves", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const exact = { exact: true } as const;

  const { workspaceId } = await startWorkspace(page, locale);
  const datasetId = await seedReferenceTable(page, workspaceId, salesEu);
  const definition: SemanticModelDefinition = {
    version: 1,
    datasets: [datasetId],
    relationships: [],
    dimensions: [],
    measures: [
      {
        id: "orders",
        name: "Orders",
        kind: "aggregate",
        datasetId,
        aggregate: { id: "orders", name: "Orders", op: "count" },
      },
      {
        id: "countries",
        name: "Countries",
        kind: "aggregate",
        datasetId,
        aggregate: {
          id: "countries",
          name: "Countries",
          op: "sum",
          fieldId: "country",
        },
      },
    ],
  };
  const modelId = await createModel(page, workspaceId, {
    name: "Old sums",
    definition,
  });
  await page.goto(`/workspaces/${workspaceId}/data?model=${modelId}`);
  // The measure is marked in the list, with the reason under it.
  const hint = fill(t.modelEditor.problems.columnUnfit, {
    name: "Country",
    aggregate: t.sum,
  });
  const countries = modelItems(page, t, "measures")
    .getByRole("row")
    .filter({ hasText: "Countries" });
  await expect(countries).toContainText(t.modelEditor.error);
  await expect(countries).toContainText(hint);

  await editModelItem(page, t, "measures", "Countries");
  const flyout = itemFlyout(page);
  const column = flyout.getByRole("combobox", { name: t.field, ...exact });
  const unfit = fill(t.unfitColumn, { name: "Country" });
  expect(await optionsOf(column)).toEqual(["Revenue", unfit]);
  await expect(column).toHaveText(unfit);
  const description = fill(t.unfitColumnHint, {
    name: "Country",
    aggregate: t.sum,
  });
  await expect(flyout.getByText(description)).toBeVisible();
  await expect(column).toHaveAccessibleDescription(description);
  // Nothing changed: Cancel closes at once.
  await flyout.getByRole("button", { name: t.cancel, ...exact }).click();
  await expect(flyout).toHaveCount(0);

  // Another measure's rename saves.
  await editModelItem(page, t, "measures", "Orders");
  await itemFlyout(page)
    .getByRole("textbox", { name: t.measureName, ...exact })
    .fill("All orders");
  await applyItem(page, t.modelEditor.applyChanges);
  await page.getByRole("button", { name: t.save, ...exact }).click();
  await expect(
    page.getByRole("status").filter({ hasText: t.saved }),
  ).toBeVisible();
  const model = await readModel(page, workspaceId, "Old sums");
  expect(model.value.measures.map((m) => m.name)).toEqual([
    "All orders",
    "Countries",
  ]);

  // Choosing a number column clears the hint and the mark.
  await editModelItem(page, t, "measures", "Countries");
  await choose(column, "Revenue");
  await expect(itemFlyout(page).getByText(description)).toHaveCount(0);
  expect(await optionsOf(column)).toEqual(["Revenue"]);
  await applyItem(page, t.modelEditor.applyChanges);
  await expect(countries).not.toContainText(hint);
});

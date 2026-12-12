import { expect, test } from "@playwright/test";
import type { SemanticModelDefinition } from "@netrics/domain";
import { salesEu } from "./fixtures/journey.ts";
import { createModel, readModel } from "./support/api.ts";
import {
  applyItem,
  itemFlyout,
  modelItems,
  newModelItem,
  openModelTab,
} from "./support/data-page.ts";
import { choose } from "./support/select.ts";
import { fill, labels, type Locale } from "./support/labels.ts";
import { seedReferenceTable, startWorkspace } from "./support/session.ts";

/**
 * A new dimension starts with an empty name that typing fills, as a new
 * measure does (#698); a date column reads as the provider's reporting
 * date, and the preview can group by the dimension once it is added.
 */
test("a new dimension is named by typing", async ({ page }, testInfo) => {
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
    name: "Dimensions",
    definition,
  });
  await page.goto(`/workspaces/${workspaceId}/data?model=${modelId}`);
  // The model opens at its measures; dimensions are their own tab.
  await openModelTab(page, t, "dimensions");
  await expect(
    page.getByText(t.modelEditor.noDimensionsTitle, exact),
  ).toBeVisible();
  await newModelItem(page, t, "dimension");
  const flyout = itemFlyout(page);
  const added = flyout.getByRole("textbox", {
    name: t.dimensionName,
    ...exact,
  });
  // Empty, explained by its placeholder, and ready for typing.
  await expect(added).toHaveValue("");
  await expect(added).toHaveAttribute(
    "placeholder",
    t.dimensionNamePlaceholder,
  );
  await expect(added).toBeFocused();
  await page.keyboard.type("Country");
  await expect(added).toHaveValue("Country");
  // Without its column it is not added: said at the column, focused.
  await flyout.getByRole("button", { name: t.addDimension, ...exact }).click();
  const column = flyout.getByRole("combobox", { name: t.field, ...exact });
  await expect(column).toHaveAttribute("aria-invalid", "true");
  await expect(column).toBeFocused();
  await choose(column, "Day");
  await expect(column).toHaveAccessibleDescription(
    fill(t.modelEditor.timeGrain, { grain: t.reportingDate }),
  );
  await choose(column, "Country");
  await applyItem(page, t.addDimension);
  await expect(modelItems(page, t, "dimensions")).toContainText("Country");
  // The preview can group by it.
  const groupBy = page.getByRole("group", { name: t.groupBy, ...exact });
  await expect(
    groupBy.getByRole("checkbox", { name: "Country", ...exact }),
  ).toBeVisible();

  await page.getByRole("button", { name: t.save, ...exact }).click();
  await expect(
    page.getByRole("status").filter({ hasText: t.saved }),
  ).toBeVisible();
  const model = await readModel(page, workspaceId, "Dimensions");
  expect(model.value.dimensions).toMatchObject([
    { name: "Country", datasetId, fieldId: "country" },
  ]);
});

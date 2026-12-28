import { expect, test, type Locator, type Page } from "@playwright/test";
import type { PreparationNode } from "@netrics/domain";
import { apps, expected, salesEu, salesUs } from "./fixtures/journey.ts";
import { formatMessage } from "../packages/domain/src/i18n/message-format.ts";
import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import {
  createMeasureDashboard,
  createModel,
  readDashboardValue,
  readModel,
  readPreparation,
} from "./support/api.ts";
import { choose, pick } from "./support/select.ts";
import { fill, labels, projectLabels, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { becomeViewer } from "./support/viewer.ts";
import {
  addStep as addStepOf,
  backToData,
  createNew,
  newButton,
  stepRows,
  dataTab,
  dataTable,
  openList,
  prepareTable,
  rowLink,
  addModelTable,
  applyItem,
  editModelItem,
  itemFlyout,
  newModelItem,
  openModelTab,
  pasteReferenceTable,
} from "./support/data-page.ts";
import { seedReferenceTable, startWorkspace } from "./support/session.ts";

/**
 * The 11C gate (#442) in the browser: derive a boolean field, filter
 * records, append sources, confirm an entity mapping and publish a named
 * calculation without writing code, in English and in German. The formula
 * text areas are never typed into: the visual builders do all the work.
 * Visual and formula views store the same definition, and a saved draft
 * never changes what a published dashboard shows.
 */
test("a customer builds and publishes without code", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const b = t.builder;
  const exact = { exact: true } as const;
  const preparationName = "Sales journey";

  const { workspaceId } = await startWorkspace(page, locale);
  await seedReferenceTable(page, workspaceId, salesEu);
  await seedReferenceTable(page, workspaceId, salesUs);
  await page.goto(`/workspaces/${workspaceId}/data`);
  await expect(
    page.getByRole("heading", { level: 1, name: t.title }),
  ).toBeVisible();

  // The mapping table is pasted into the reference editor.
  await createNew(page, t, "reference");
  await page.getByRole("textbox", { name: t.referenceName }).fill(apps.name);
  await pasteReferenceTable(page, t, apps.tsv);
  await page.getByRole("button", { name: t.saveReference }).click();
  await expect(rowLink(page, t, "datasets", apps.name)).toBeVisible();

  // 1. A preparation from Sales EU, with Sales US appended.
  await prepareTable(page, t, salesEu.name);
  await page
    .getByRole("textbox", { name: t.preparationName })
    .fill(preparationName);
  const preview = page.getByRole("table");
  await expect(preview.getByRole("row")).toHaveCount(salesEu.rows.length + 1);

  const operation = page.getByRole("combobox", { name: t.operation });
  const applyStep = page.getByRole("button", { name: t.applyStep });
  const addStep = async (kind: string) => {
    // The kind is chosen from the menu; the form opens on it.
    await addStepOf(page, t, kind);
    await expect(operation).toHaveText(kind);
  };

  await addStep(t.append);
  await pick(
    page.getByRole("combobox", { name: fill(t.appendInput, { number: 2 }) }),
    salesUs.name,
    // The option's second line: a reference table, from no connection.
    fill(t.stepForm.datasetFrom, { source: t.manual }),
  );
  await page.getByRole("checkbox", { name: t.matchAppendColumns }).check();
  // The suggested matches by name are accepted as they are.
  const secondInput = page.getByRole("group", {
    name: fill(t.stepForm.columnMapping, { number: 2 }),
  });
  await expect(
    secondInput.getByRole("combobox", { name: "Revenue" }),
  ).toHaveText("Revenue");
  await applyStep.click();
  await expect(preview.getByRole("row")).toHaveCount(expected.appendedRows + 1);

  // 2. Derive a boolean column: Germany is true when Country is DE.
  await addStep(t.calculate);
  await page.getByRole("textbox", { name: t.newName }).fill("Germany");
  await expect(
    page.getByRole("combobox", { name: b.newValue }),
  ).not.toBeVisible();
  await pick(page.getByRole("combobox", { name: b.kind }), b.kinds.boolean);
  await pick(
    page.getByRole("combobox", { name: b.column, ...exact }),
    "Country",
  );
  await pick(page.getByRole("combobox", { name: b.operator }), b.operators.eq);
  await page.getByRole("textbox", { name: b.literal }).fill("DE");
  await applyStep.click();
  await expect(
    page.getByRole("columnheader", { name: /^Germany/ }),
  ).toBeVisible();
  const rowsWith = (text: string) =>
    preview
      .getByRole("row")
      .filter({ has: page.getByRole("cell", { name: text, ...exact }) });
  await expect(rowsWith("DE")).toHaveCount(expected.germanRows);
  for (const row of await rowsWith("DE").all())
    await expect(row.getByRole("cell", { name: t.true, ...exact })).toHaveCount(
      1,
    );
  for (const country of ["AT", "US"])
    for (const row of await rowsWith(country).all())
      await expect(
        row.getByRole("cell", { name: t.false, ...exact }),
      ).toHaveCount(1);

  // 3. Filter rows: revenue above zero, from 2026 on.
  await addStep(t.filter);
  await expect(
    page.getByRole("combobox", { name: b.keepWhen }),
  ).not.toBeVisible();
  const condition = (number: number) =>
    page.getByRole("group", { name: fill(b.condition, { number }) });
  await pick(
    condition(1).getByRole("combobox", { name: b.column, ...exact }),
    "Revenue",
  );
  await pick(
    condition(1).getByRole("combobox", { name: b.operator }),
    b.operators.gt,
  );
  await condition(1).getByRole("textbox", { name: b.literal }).fill("0");
  await page.getByRole("button", { name: b.addCondition }).click();
  await pick(
    condition(2).getByRole("combobox", { name: b.column, ...exact }),
    "Day",
  );
  await pick(
    condition(2).getByRole("combobox", { name: b.operator }),
    b.operators.gte,
  );
  await condition(2).getByLabel(b.literal).fill("2026-01-01");
  await applyStep.click();
  await expect(preview.getByRole("row")).toHaveCount(expected.filteredRows + 1);

  // 4. Confirm the entity mapping: merge Apps, one match per source row.
  await addStep(t.join);
  await pick(
    page.getByRole("combobox", { name: t.otherDataset }),
    apps.name,
    fill(t.stepForm.datasetFrom, { source: t.manual }),
  );
  await choose(page.getByRole("combobox", { name: t.leftKey }), "App");
  await choose(page.getByRole("combobox", { name: t.rightKey }), "id");
  await pick(page.getByRole("combobox", { name: t.cardinality }), t.manyToOne);
  await applyStep.click();
  await expect(
    page.getByRole("columnheader", { name: /^Product/ }),
  ).toBeVisible();
  await expect(preview.getByRole("row")).toHaveCount(expected.filteredRows + 1);
  await expect(
    preview.getByRole("cell", { name: t.nullValue, ...exact }),
  ).toHaveCount(0);
  await expect(
    preview.getByRole("cell", { name: apps.products[0], ...exact }),
  ).toHaveCount(2);
  await expect(
    preview.getByRole("cell", { name: apps.products[1], ...exact }),
  ).toHaveCount(4);

  // 5. Reopen the derived column and apply it unchanged, once directly and
  // once after switching to the formula view and back: the definition and
  // the undo history stay as they are.
  const germanyStep = page.getByRole("button", {
    name: `${t.calculate} Germany`,
  });
  const applyChanges = page.getByRole("button", { name: t.applyStepChanges });
  // While the applied step previews, its button reads "Preparing preview…"
  // and the form is still open (unsaved, so leaving asks to confirm). The
  // step is applied once the form, here its literal field, is gone (#598).
  const applied = async () => {
    await expect(applyChanges).not.toBeVisible();
    await expect(page.getByRole("textbox", { name: b.literal })).toHaveCount(0);
  };
  for (const switchViews of [false, true]) {
    await germanyStep.click();
    await expect(germanyStep).toHaveAttribute("aria-current", "step");
    await page.getByRole("button", { name: t.editStep }).click();
    await expect(page.getByRole("textbox", { name: b.literal })).toHaveValue(
      "DE",
    );
    if (switchViews) {
      await page.getByRole("radio", { name: t.formula }).check();
      await expect(
        page.getByRole("combobox", { name: b.newValue }),
      ).toHaveValue(expected.germanyFormula);
      await page.getByRole("radio", { name: b.visual }).check();
      await expect(
        page.getByRole("combobox", { name: b.newValue }),
      ).not.toBeVisible();
      await expect(page.getByRole("textbox", { name: b.literal })).toHaveValue(
        "DE",
      );
    }
    await applyChanges.click();
    await applied();
    await expect(preview.getByRole("row")).toHaveCount(
      expected.appendedRows + 1,
    );
    await expect(rowsWith("DE")).toHaveCount(expected.germanRows);
  }
  // One undo takes back the merge, the last real change.
  const mergeStep = page.getByRole("button", { name: t.join, ...exact });
  await page.getByRole("button", { name: t.undo, ...exact }).click();
  await expect(mergeStep).toHaveCount(0);
  await expect(germanyStep).toBeVisible();
  await page.getByRole("button", { name: t.redo, ...exact }).click();
  await expect(mergeStep).toBeVisible();
  await mergeStep.click();
  await expect(
    page.getByRole("columnheader", { name: /^Product/ }),
  ).toBeVisible();

  // 6. Save, then publish through the impact confirmation. The draft is
  // saved first, so the preparation exists and the dialog must open.
  const saveDraft = page.getByRole("button", { name: t.save, ...exact });
  await saveDraft.click();
  await expect(
    page.getByRole("status").filter({ hasText: t.saved }),
  ).toBeVisible();
  // Opened by keyboard, Cancel publishes nothing and gives the focus back
  // to Publish (packages/ui README, "Focus return").
  const publishAction = page.getByRole("button", { name: t.publish, ...exact });
  await publishAction.focus();
  await page.keyboard.press("Enter");
  const asked = page.getByRole("dialog", {
    name: fill(t.impact.title, { name: preparationName }),
  });
  await expect(asked).toBeVisible();
  await asked.getByRole("button", { name: t.impact.cancel, ...exact }).click();
  await expect(asked).not.toBeVisible();
  await expect(publishAction).toBeFocused();
  await publish(page, t, fill(t.impact.title, { name: preparationName }));
  await expect(
    page.getByRole("status").filter({ hasText: t.publishedNotice }),
  ).toBeVisible();

  // The stored step is the condition the rows described.
  const published = await readPreparation(page, workspaceId, preparationName);
  const germanyNode = published.value.nodes.find(
    (node): node is Extract<PreparationNode, { type: "calculate" }> =>
      node.type === "calculate" && node.name === "Germany",
  );
  expect(germanyNode?.expression).toEqual(expected.germanyExpression);
  // Reapplied after a formula round trip, the step leaves the stored
  // preparation byte for byte as it was, at the same version.
  await germanyStep.click();
  await page.getByRole("button", { name: t.editStep }).click();
  await page.getByRole("radio", { name: t.formula }).check();
  await expect(page.getByRole("combobox", { name: b.newValue })).toHaveValue(
    expected.germanyFormula,
  );
  await page.getByRole("radio", { name: b.visual }).check();
  await applyChanges.click();
  await applied();
  await expect(page.getByText(t.changed)).toHaveCount(0);
  await expect(saveDraft).toBeDisabled();
  const reapplied = await readPreparation(page, workspaceId, preparationName);
  expect(reapplied.version).toBe(published.version);
  expect(reapplied.json).toBe(published.json);

  // 7. A model on the published output with three named measures.
  await backToData(page, t).click();
  await openList(page, t, "models");
  await createNew(page, t, "model");
  await page.getByRole("textbox", { name: t.modelName }).fill("Sales");
  await addModelTable(page, t, preparationName);
  await openModelTab(page, t, "measures");

  // Each measure in its flyout: New measure, its fields, Add measure.
  const flyout = itemFlyout(page);
  const addMeasure = async (name: string) => {
    await newModelItem(page, t, "measure");
    await flyout.getByRole("textbox", { name: t.measureName }).fill(name);
  };
  const sumOfRevenue = async () => {
    await choose(
      flyout.getByRole("combobox", { name: t.aggregate, ...exact }),
      t.sum,
    );
    await choose(
      flyout.getByRole("combobox", { name: t.field, ...exact }),
      "Revenue",
    );
  };
  await addMeasure("Revenue");
  await sumOfRevenue();
  await applyItem(page, t.addMeasure);

  await addMeasure("German revenue");
  await sumOfRevenue();
  await flyout.getByRole("button", { name: t.addMeasureFilter }).click();
  await expect(
    flyout.getByRole("combobox", { name: t.measureFilter }),
  ).not.toBeVisible();
  await pick(
    flyout.getByRole("combobox", { name: b.column, ...exact }).last(),
    "Germany",
  );
  await pick(
    flyout.getByRole("combobox", { name: b.operator }).last(),
    b.operators.eq,
  );
  const germany = flyout.getByRole("switch", { name: b.literal }).last();
  await germany.click();
  await expect(germany).toHaveAttribute("aria-checked", "true");
  await applyItem(page, t.addMeasure);

  await addMeasure("German share");
  await pick(
    flyout.getByRole("combobox", { name: t.measureKind, ...exact }),
    t.formulaMeasure,
  );
  await expect(flyout.getByRole("combobox", { name: t.formula })).toHaveCount(
    0,
  );
  await operand(flyout.getByRole("group", { name: b.value, ...exact }), b, {
    measure: "German revenue",
    noun: b.measure,
  });
  await pick(
    flyout.getByRole("combobox", { name: b.operation }),
    b.arithmetic.divide,
  );
  await operand(flyout.getByRole("group", { name: b.secondValue }), b, {
    measure: "Revenue",
    noun: b.measure,
  });
  await pick(flyout.getByRole("combobox", { name: b.result }), b.wrap.round);
  await flyout.getByRole("spinbutton", { name: b.digits, ...exact }).fill("2");
  await applyItem(page, t.addMeasure);

  await page.getByRole("button", { name: t.preview, ...exact }).click();
  const shareColumn = page.getByRole("columnheader", {
    name: /^German share/,
  });
  await expect(shareColumn).toBeVisible();
  await expect(
    page.getByRole("table").getByRole("cell", {
      name: expected.germanShare,
      ...exact,
    }),
  ).toBeVisible();

  // The model's results are read from the stored model: the
  // preparation's notices (toasts, a few seconds) may still be up, so a
  // "Draft saved" or "Published" on the page would prove nothing here.
  const storedModel = async () => {
    try {
      return await readModel(page, workspaceId, "Sales");
    } catch {
      return null;
    }
  };
  const modelTitle = fill(t.impact.title, { name: "Sales" });
  await saveDraft.click();
  await expect.poll(async () => (await storedModel())?.version).toBe(1);
  // Saved first, so the dialog opens; nothing uses the model yet.
  await publish(page, t, modelTitle, (dialog) =>
    expect(dialog.getByText(t.impact.none)).toBeVisible(),
  );
  await expect
    .poll(
      async () =>
        (await readModel(page, workspaceId, "Sales")).publishedVersion,
    )
    .toBe(1);

  // 8. A dashboard shows the published German share.
  const firstModel = await readModel(page, workspaceId, "Sales");
  const measureId = (name: string) =>
    firstModel.value.measures.find((measure) => measure.name === name)!.id;
  const dashboardName = "Sales overview";
  const dashboardId = await createMeasureDashboard(page, workspaceId, {
    name: dashboardName,
    modelId: firstModel.id,
    measureId: measureId("German share"),
  });
  expect(await readDashboardValue(page, workspaceId, dashboardId)).toBe(
    expected.germanShare,
  );

  // 9. A saved draft does not change the dashboard: German revenue becomes
  // the largest German sale instead of their sum.
  await editModelItem(page, t, "measures", "German revenue");
  await choose(
    itemFlyout(page).getByRole("combobox", { name: t.aggregate, ...exact }),
    t.max,
  );
  await applyItem(page, t.modelEditor.applyChanges);
  await saveDraft.click();
  await expect
    .poll(async () => (await readModel(page, workspaceId, "Sales")).version)
    .toBeGreaterThan(firstModel.version);
  expect(await readDashboardValue(page, workspaceId, dashboardId)).toBe(
    expected.germanShare,
  );
  await page.getByRole("button", { name: t.preview, ...exact }).click();
  await expect(
    page.getByRole("table").getByRole("cell", {
      name: expected.changedGermanShare,
      ...exact,
    }),
  ).toBeVisible();
  // Publishing lists the dashboard that will change, then changes it.
  await publish(page, t, modelTitle, (dialog) =>
    expect(
      dialog.getByRole("listitem").filter({ hasText: dashboardName }),
    ).toBeVisible(),
  );
  await expect
    .poll(
      async () =>
        (await readModel(page, workspaceId, "Sales")).publishedVersion,
    )
    .toBe(2);
  expect(await readDashboardValue(page, workspaceId, dashboardId)).toBe(
    expected.changedGermanShare,
  );

  // 10. Stored as built: the measure filter and the calculation are the
  // expected expressions.
  const model = await readModel(page, workspaceId, "Sales");
  const germanRevenue = model.value.measures.find(
    (measure) => measure.name === "German revenue",
  );
  const germanyFieldId = germanyNode!.fieldId;
  expect(
    germanRevenue?.kind === "aggregate" ? germanRevenue.aggregate.filter : null,
  ).toEqual(expected.germanRevenueFilter(germanyFieldId));
  const share = model.value.measures.find(
    (measure) => measure.name === "German share",
  );
  expect(share?.kind === "formula" ? share.expression : null).toEqual(
    expected.germanShareExpression(
      measureId("German revenue"),
      measureId("Revenue"),
    ),
  );

  // 11. The same calculation read as a formula, and back: nothing to
  // apply (Cancel asks nothing), nothing to save, and the stored model
  // stays byte for byte as published.
  await editModelItem(page, t, "measures", "German share");
  const shareViews = itemFlyout(page).getByRole("radiogroup", {
    name: b.view,
  });
  await shareViews.getByRole("radio", { name: t.formula }).check();
  await expect(
    itemFlyout(page).getByRole("combobox", { name: t.formula }),
  ).toHaveValue(expected.germanShareFormula);
  await shareViews.getByRole("radio", { name: b.visual }).check();
  await expect(
    itemFlyout(page).getByRole("combobox", { name: t.formula }),
  ).toHaveCount(0);
  await itemFlyout(page)
    .getByRole("button", { name: t.cancel, ...exact })
    .click();
  await expect(itemFlyout(page)).toHaveCount(0);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(saveDraft).toBeDisabled();
  const reread = await readModel(page, workspaceId, "Sales");
  expect(reread.version).toBe(model.version);
  expect(reread.json).toBe(model.json);
});

/**
 * The step form opens where it was asked for (#628): with a sample wider
 * than the screen and a hundred rows, "Add a step" opens the form in the
 * steps' pane, in view and focused, and nothing scrolls sideways with the
 * wide table. On a desktop screen and on a phone, in English and in German.
 */
test("the step form opens in the steps' pane, not below a wide sample", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const exact = { exact: true } as const;
  const columns = Array.from({ length: 14 }, (_, index) => index + 1);
  const wide = {
    name: "Wide sample",
    key: "wide_sample",
    fields: [
      { id: "id", name: "Id", type: "string" as const, nullable: false },
      ...columns.map((column) => ({
        id: `c${column}`,
        name: `Column ${column}`,
        type: "string" as const,
        nullable: false,
      })),
    ],
    rows: Array.from({ length: 120 }, (_, row) => ({
      id: `row-${String(row).padStart(3, "0")}`,
      ...Object.fromEntries(
        columns.map((column) => [
          `c${column}`,
          `a fairly long value ${row}-${column}`,
        ]),
      ),
    })),
  };

  const { workspaceId } = await startWorkspace(page, locale);
  await seedReferenceTable(page, workspaceId, wide);

  await page.goto(`/workspaces/${workspaceId}/data`);
  await prepareTable(page, t, wide.name);
  const preview = page.getByRole("table");
  await expect(preview.getByRole("row")).toHaveCount(101);

  for (const viewport of [
    { width: 1280, height: 720 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await addStepOf(page, t, t.calculate);
    // In view without scrolling, in the steps' pane (side by side with the
    // sample on a desktop, its tab on a phone), never below the sample.
    const operation = page.getByRole("combobox", { name: t.operation });
    await expect(operation).toBeInViewport();
    const stepsPane = page.getByRole(
      viewport.width < 1020 ? "tabpanel" : "group",
      { name: t.preparationEditor.edit, exact: true },
    );
    await expect(
      stepsPane.getByRole("region", { name: t.addStep, ...exact }),
    ).toBeVisible();
    const form = (await stepsPane.boundingBox())!;
    // Within the screen's width: the wide table scrolls on its own.
    expect(form.x).toBeGreaterThanOrEqual(0);
    expect(form.x + form.width).toBeLessThanOrEqual(viewport.width);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
    ).toBe(true);
    // A named panel that takes focus, so keyboard users land in the form.
    const panel = page.getByRole("region", { name: t.addStep, ...exact });
    await expect(panel).toBeFocused();
    await expect(panel).toBeInViewport();
    await expect(
      panel.getByRole("combobox", { name: t.operation }),
    ).toBeVisible();

    await panel.getByRole("button", { name: t.cancel, ...exact }).click();
    await expect(panel).toHaveCount(0);
    // Focus goes back to the button that opened the form.
    await expect(page.getByRole("button", { name: t.addStep })).toBeFocused();
  }

  // A step whose check fails (#643): the form stays open, in view and with
  // focus in it, and the step is marked failed. On a desktop screen.
  await page.setViewportSize({ width: 1280, height: 720 });
  const steps = stepRows(page, t);
  const failed = steps.filter({
    has: page.getByText(t.stepStatus.failed, { exact: true }),
  });
  const onError = page.getByRole("combobox", { name: t.onError });
  const focusIn = (region: Locator) =>
    expect
      .poll(() => region.evaluate((el) => el.contains(document.activeElement)))
      .toBe(true);
  const stepsPane = page.getByRole("group", {
    name: t.preparationEditor.edit,
    exact: true,
  });
  // In view, with the focus in it, in the steps' pane.
  const staysInView = async (region: Locator, name: string) => {
    await expect(region).toBeInViewport();
    await focusIn(region);
    await expect(
      stepsPane.getByRole("region", { name, exact: true }),
    ).toBeVisible();
  };
  const adding = page.getByRole("region", { name: t.addStep, ...exact });
  await addStepOf(page, t, t.cast);
  await choose(
    adding.getByRole("combobox", { name: t.field, ...exact }),
    "Column 1",
  );
  await pick(
    adding.getByRole("combobox", { name: t.type, ...exact }),
    t.types.decimal,
  );
  await pick(onError, t.reject);
  await adding.getByRole("button", { name: t.applyStep }).click();
  await expect(failed).toHaveCount(1);
  await staysInView(adding, t.addStep);

  // Empty values for what does not convert: it applies, the form closes and
  // focus is back on "Add a step".
  await pick(onError, t.useNull);
  await adding.getByRole("button", { name: t.applyStep }).click();
  await expect(adding).toHaveCount(0);
  await expect(failed).toHaveCount(0);
  await expect(page.getByRole("button", { name: t.addStep })).toBeFocused();

  // The cast step says how many rows it could not read (#1182): no value of
  // Column 1 is a number, so all 120; up to 5 of the texts behind it.
  const rejected = formatMessage(locale, t.rejectedRows, { count: 120 });
  // In the preview pane: a disclosure whose summary is the line itself.
  const previewPane = page.getByRole("group", {
    name: t.preparationEditor.preview,
    exact: true,
  });
  const examples = previewPane.getByRole("list", { name: t.rejectedExamples });
  await expect(examples).toBeHidden();
  await previewPane.getByText(rejected, { exact: true }).click();
  await expect(examples.getByRole("listitem")).toHaveCount(5);
  await expect(examples.getByRole("listitem").first()).toHaveText(
    /^a fairly long value \d+-1$/,
  );
  await previewPane.getByText(rejected, { exact: true }).click();
  await expect(examples).toBeHidden();

  // The edit form opens in the same place; a failing change keeps it open.
  await steps.nth(1).getByRole("button").first().click();
  await page.getByRole("button", { name: t.editStep }).click();
  const editing = page.getByRole("region", { name: t.editStep, ...exact });
  await expect(editing).toBeFocused();
  await staysInView(editing, t.editStep);
  await pick(onError, t.reject);
  await editing.getByRole("button", { name: t.applyStepChanges }).click();
  await expect(failed).toHaveCount(1);
  await staysInView(editing, t.editStep);
  await editing.getByRole("button", { name: t.cancel, ...exact }).click();
  await expect(editing).toHaveCount(0);
  await expect(failed).toHaveCount(0);
  await expect(page.getByRole("button", { name: t.editStep })).toBeFocused();
});

/**
 * Publishes a saved draft. The impact confirmation must open (a saved draft
 * always has a record to check); `check` inspects it, then it is accepted.
 */
async function publish(
  page: Page,
  t: ReturnType<typeof labels>,
  title: string,
  check?: (dialog: Locator) => Promise<void>,
) {
  const confirm = t.impact.confirm;
  await page.getByRole("button", { name: t.publish, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: title });
  await expect(dialog).toBeVisible();
  await check?.(dialog);
  await dialog.getByRole("button", { name: confirm, exact: true }).click();
  await expect(dialog).not.toBeVisible();
}

/** Points one operand of a calculated measure at a measure. */
async function operand(
  group: Locator,
  b: ReturnType<typeof labels>["builder"],
  { measure, noun }: { measure: string; noun: string },
) {
  await pick(group.getByRole("combobox", { name: b.source }), noun);
  await pick(group.getByRole("combobox", { name: noun, exact: true }), measure);
}

/** A model counting a table's rows (its own copy of Sales EU), as a draft. */
async function seedModel(
  page: Page,
  workspaceId: string,
  name: string,
  table?: string,
) {
  const datasetId =
    table ??
    (await seedReferenceTable(page, workspaceId, {
      ...salesEu,
      key: `${salesEu.key}_${name.toLowerCase().replace(/\W+/g, "_")}`,
      name: `${salesEu.name} ${name}`,
    }));
  return createModel(page, workspaceId, {
    name,
    definition: {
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
    },
  });
}

/** The shell's scroll container (the page's <main>). */
const content = (page: Page) => page.getByTestId("content");

/**
 * The editors are URL state on this page (stage 2, Task 24): opening one
 * pushes its URL, Back returns to the list as it was, and a dirty editor
 * asks before an in-app link leaves it.
 */
test("opening a model changes the URL; Back returns to the Models list; a dirty editor asks first", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const common = (locale === "de" ? commonDe : commonEn).common;
  const { workspaceId } = await startWorkspace(page, locale);
  const modelId = await seedModel(page, workspaceId, "Revenue");
  await seedModel(page, workspaceId, "Retention");
  const base = `/workspaces/${workspaceId}/data`;

  await page.goto(`${base}?section=models`);
  const search = page.getByRole("searchbox", {
    name: t.list.toolbarLabels.models,
  });
  await search.fill("Reve");
  await expect(dataTable(page, t, "models").getByRole("row")).toHaveCount(2);
  await rowLink(page, t, "models", "Revenue").click();
  await expect(page).toHaveURL(`${base}?model=${modelId}`);
  const name = page.getByRole("textbox", { name: t.modelName, exact: true });
  await expect(name).toHaveValue("Revenue");

  // Back: the Models list with its search, one row.
  await page.goBack();
  await expect(page).toHaveURL(`${base}?section=models&q=Reve`);
  await expect(search).toHaveValue("Reve");
  await expect(dataTab(page, t, "models")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(dataTable(page, t, "models").getByRole("row")).toHaveCount(2);

  // Forward opens it again; once changed, browser Back asks first.
  await page.goForward();
  await expect(name).toHaveValue("Revenue");
  await name.fill("Revenue changed");
  await page.goBack();
  const leave = page.getByRole("alertdialog", { name: t.unsaved });
  await expect(leave).toBeVisible();
  await leave.getByRole("button", { name: common.stay }).click();
  await expect(leave).toHaveCount(0);
  await expect(name).toHaveValue("Revenue changed");
  await expect(page).toHaveURL(`${base}?model=${modelId}`);
  // A sidebar link asks too, once; Stay keeps the draft where it is.
  await page.getByTestId("nav-syncHealth").click();
  await expect(leave).toHaveCount(1);
  await leave.getByRole("button", { name: common.stay }).click();
  await expect(leave).toHaveCount(0);
  await expect(name).toHaveValue("Revenue changed");
  await expect(page).toHaveURL(`${base}?model=${modelId}`);
  // The editor's own Back asks too (the same question).
  await backToData(page, t).click();
  await expect(leave).toBeVisible();
  await leave.getByRole("button", { name: common.stay }).click();
  await expect(leave).toHaveCount(0);
  await expect(name).toHaveValue("Revenue changed");
  // Leave closes onto the list it came from, with its search.
  await backToData(page, t).click();
  await leave.getByRole("button", { name: common.leave }).click();
  await expect(page).toHaveURL(`${base}?section=models&q=Reve`);
  await expect(dataTable(page, t, "models")).toBeVisible();
});

test("?section=models survives reload", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await seedModel(page, workspaceId, "Revenue");
  await page.goto(`/workspaces/${workspaceId}/data`);
  await openList(page, t, "models");
  await expect(page).toHaveURL(/\?section=models$/);
  await page.reload();
  await expect(dataTab(page, t, "models")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(rowLink(page, t, "models", "Revenue")).toBeVisible();
  // An unknown list shows the tables.
  await page.goto(`/workspaces/${workspaceId}/data?section=nope`);
  await expect(dataTab(page, t, "datasets")).toHaveAttribute(
    "aria-current",
    "page",
  );
});

test("a list of no preparations shows the empty state with its action", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await page.goto(`/workspaces/${workspaceId}/data?section=preparations`);
  await expect(page.getByText(t.emptyPreparations)).toBeVisible();
  await page
    .getByRole("link", { name: t.list.empty.preparationsAction })
    .click();
  await expect(page).toHaveURL(/\?preparation=new$/);
  await expect(
    page.getByRole("textbox", { name: t.preparationName }),
  ).toBeVisible();
});

test("?model= of a deleted model says it is not there, with the way back", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const states = projectLabels(locale).workspace.routeStates;
  const { workspaceId } = await startWorkspace(page, locale);
  const modelId = await seedModel(page, workspaceId, "Gone");
  const removed = await page.request.delete(
    `/v1/workspaces/${workspaceId}/data/models/${modelId}`,
    { headers: { origin: ORIGIN } },
  );
  expect(removed.status(), await removed.text()).toBe(204);
  await page.goto(`/workspaces/${workspaceId}/data?model=${modelId}`);
  await expect(
    page.getByRole("heading", { level: 2, name: states.notFoundTitle }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(t.title);
  await openList(page, t, "models");
  await expect(page.getByText(t.emptyModels)).toBeVisible();
});

test("a member without data:edit gets the no-access state", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const states = projectLabels(locale).workspace.routeStates;
  const { workspaceId } = await startWorkspace(page, locale);
  const modelId = await seedModel(page, workspaceId, "Revenue");
  await becomeViewer(workspaceId);
  for (const path of ["", `?model=${modelId}`, "?reference=new"]) {
    await page.goto(`/workspaces/${workspaceId}/data${path}`);
    await expect(
      page.getByRole("heading", { level: 1, name: states.noAccessTitle }),
    ).toBeVisible();
    // Nothing of the lists or the editor reaches the page.
    await expect(page.getByRole("table")).toHaveCount(0);
    await expect(page.getByText("Revenue")).toHaveCount(0);
  }
});

test("by the keyboard alone: header, tabs, toolbar, rows and a row's menu; Back keeps tab, search and scroll", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const sales = await seedReferenceTable(page, workspaceId, salesEu);
  for (let i = 1; i <= 30; i++)
    await seedModel(
      page,
      workspaceId,
      `Model ${String(i).padStart(2, "0")}`,
      sales,
    );
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(`/workspaces/${workspaceId}/data?section=models`);
  const table = dataTable(page, t, "models");
  await expect(table.getByRole("row")).toHaveCount(31);

  // Header: New, then the three tabs, then the search.
  const newAction = newButton(page, t);
  await newAction.focus();
  await expect(newAction).toBeFocused();
  for (const section of ["datasets", "preparations", "models"] as const) {
    await page.keyboard.press("Tab");
    await expect(dataTab(page, t, section)).toBeFocused();
  }
  await page.keyboard.press("Tab");
  const search = page.getByRole("searchbox", {
    name: t.list.toolbarLabels.models,
  });
  await expect(search).toBeFocused();
  await page.keyboard.type("Model");
  // The sort buttons of the header, then the first row's link and menu.
  for (let stop = 0; stop < 8; stop++) {
    await page.keyboard.press("Tab");
    if (
      await rowLink(page, t, "models", "Model 01").evaluate(
        (link) => link === document.activeElement,
      )
    )
      break;
  }
  await expect(rowLink(page, t, "models", "Model 01")).toBeFocused();
  await page.keyboard.press("Tab");
  const menu = table.getByRole("button", {
    name: fill(t.list.menuLabel, { name: "Model 01" }),
  });
  await expect(menu).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("menuitem", { name: t.list.menu.open }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();

  // Down the list to row 24 (each row: its link, then its menu), which
  // scrolls the page.
  const row24 = rowLink(page, t, "models", "Model 24");
  const stops: string[] = [];
  for (let stop = 0; stop < 60; stop++) {
    await page.keyboard.press("Tab");
    const focused = await page.evaluate(
      () =>
        document.activeElement?.getAttribute("aria-label") ??
        document.activeElement?.textContent ??
        "",
    );
    stops.push(focused);
    if (await row24.evaluate((link) => link === document.activeElement)) break;
  }
  await expect(row24, stops.join(" | ")).toBeFocused();
  // Link and menu of each row in between, nothing else.
  expect(stops).toHaveLength(2 * 23 - 1);
  const scrolled = await content(page).evaluate((main) => main.scrollTop);
  expect(scrolled).toBeGreaterThan(200);
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("textbox", { name: t.modelName, exact: true }),
  ).toHaveValue("Model 24");

  await page.goBack();
  await expect(search).toHaveValue("Model");
  await expect(dataTab(page, t, "models")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(row24).toBeVisible();
  // The focus is back on the row it opened, not on the document.
  await expect(row24).toBeFocused();
  await expect
    .poll(() => content(page).evaluate((main) => main.scrollTop))
    .toBeGreaterThan(scrolled - 40);
  expect(await content(page).evaluate((main) => main.scrollTop)).toBeLessThan(
    scrolled + 40,
  );

  // The editor's own Back returns there too.
  await page.keyboard.press("Enter");
  await backToData(page, t).click();
  await expect(row24).toBeFocused();
  await expect(page).toHaveURL(/\?section=models&q=Model$/);
});

/**
 * The preparation editor's divider (Task 27): it moves by keyboard alone,
 * and its place is the browser's (the split cookie), read again by the
 * server, so a reload paints it where it was left.
 */
test("the divider moves by keyboard and its place survives reload", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await seedReferenceTable(page, workspaceId, salesEu);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`/workspaces/${workspaceId}/data`);
  await prepareTable(page, t, salesEu.name);
  const divider = page.getByRole("separator", {
    name: t.preparationEditor.divider,
  });
  const before = Number(await divider.getAttribute("aria-valuenow"));
  await divider.focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowLeft");
  await expect(divider).toHaveAttribute("aria-valuenow", String(before - 8));
  await page.reload();
  await expect(divider).toHaveAttribute("aria-valuenow", String(before - 8));
});

/**
 * Below 1020 px the editor's panes are tabs (Task 27): at 900 px the steps
 * and the preview take turns, and the preview shows what the last edit
 * did once its tab is chosen.
 */
test("at 900 px Edit and Preview are tabs and the preview follows an edit", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const b = t.builder;
  const exact = { exact: true } as const;
  const { workspaceId } = await startWorkspace(page, locale);
  await seedReferenceTable(page, workspaceId, salesEu);
  await page.setViewportSize({ width: 900, height: 800 });
  await page.goto(`/workspaces/${workspaceId}/data`);
  await prepareTable(page, t, salesEu.name);

  const stepsTab = page.getByRole("tab", {
    name: t.preparationEditor.edit,
    ...exact,
  });
  const previewTab = page.getByRole("tab", {
    name: t.preparationEditor.preview,
    ...exact,
  });
  await expect(stepsTab).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("separator")).toHaveCount(0);
  const preview = page.getByRole("table", { name: t.sample });
  await previewTab.click();
  await expect(preview.getByRole("row")).toHaveCount(salesEu.rows.length + 1);
  await stepsTab.click();
  await expect(preview).toBeHidden();

  // Keep rows with revenue above zero: one of four goes.
  await addStepOf(page, t, t.filter);
  const condition = page.getByRole("group", {
    name: fill(b.condition, { number: 1 }),
  });
  await pick(
    condition.getByRole("combobox", { name: b.column, ...exact }),
    "Revenue",
  );
  await pick(
    condition.getByRole("combobox", { name: b.operator }),
    b.operators.gt,
  );
  await condition.getByRole("textbox", { name: b.literal }).fill("0");
  await page.getByRole("button", { name: t.applyStep }).click();
  await expect(stepRows(page, t)).toHaveCount(2);
  await previewTab.click();
  await expect(preview.getByRole("row")).toHaveCount(salesEu.rows.length);
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth,
    ),
  ).toBe(true);
});

/**
 * Unsaved work survives a failed save (Review Focus 5): the steps and the
 * name stay, the error shows in the editor's banner, and Save, clicked
 * twice in a row, sends one request. The next save goes through.
 */
test("a failed save keeps the steps and shows the error; a double click on Save sends one request", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const exact = { exact: true } as const;
  const { workspaceId } = await startWorkspace(page, locale);
  await seedReferenceTable(page, workspaceId, salesEu);
  await page.goto(`/workspaces/${workspaceId}/data`);
  await prepareTable(page, t, salesEu.name);
  const name = page.getByRole("textbox", { name: t.preparationName });
  await name.fill("Kept after a failure");
  await expect(page.getByRole("table").getByRole("row")).toHaveCount(
    salesEu.rows.length + 1,
  );

  // The first save fails, slowly enough for a second click to land.
  let saves = 0;
  const saveUrl = new RegExp(
    `/v1/workspaces/${workspaceId}/data/preparations(/[^/]+)?$`,
  );
  await page.route(saveUrl, async (route) => {
    if (route.request().method() === "GET") return route.continue();
    saves++;
    await new Promise((resolve) => setTimeout(resolve, 400));
    await route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({ error: "internal" }),
    });
  });
  const save = page.getByRole("button", { name: t.save, ...exact });
  await save.dblclick();
  // The editor's banner (a @netrics/ui part), saying what failed.
  const banner = page.locator('[data-slot="banner"][role="alert"]');
  await expect(banner).toBeVisible();
  expect(saves).toBe(1);
  await expect(name).toHaveValue("Kept after a failure");
  await expect(stepRows(page, t)).toHaveCount(1);
  await expect(page.getByRole("table").getByRole("row")).toHaveCount(
    salesEu.rows.length + 1,
  );

  // Once the server answers again, the same draft saves.
  await page.unroute(saveUrl);
  await save.click();
  await expect(
    page.getByRole("status").filter({ hasText: t.saved }),
  ).toBeVisible();
  const saved = await readPreparation(
    page,
    workspaceId,
    "Kept after a failure",
  );
  expect(saved.value.nodes).toHaveLength(1);
});

/**
 * "Back to data" from a dirty preparation asks once (Review Focus 5): the
 * editor's own question, not the leave guard's as well. Stay keeps the
 * edits, and the guard still covers browser Back and a reload; Leave
 * leaves once, onto the list.
 */
test("Back to data from a dirty preparation asks once; Stay keeps it guarded", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const common = (locale === "de" ? commonDe : commonEn).common;
  const { workspaceId } = await startWorkspace(page, locale);
  await seedReferenceTable(page, workspaceId, salesEu);
  await page.goto(`/workspaces/${workspaceId}/data`);
  await prepareTable(page, t, salesEu.name);
  const name = page.getByRole("textbox", { name: t.preparationName });
  await name.fill("Unsaved work");
  const questions = page.getByRole("alertdialog");

  await backToData(page, t).click();
  await expect(questions).toHaveCount(1);
  await questions.getByRole("button", { name: common.stay }).click();
  await expect(questions).toHaveCount(0);
  // No second question comes after the first is answered.
  await page.waitForTimeout(300);
  await expect(questions).toHaveCount(0);
  await expect(name).toHaveValue("Unsaved work");

  // Still guarded: browser Back asks, and so does a reload.
  await page.goBack();
  await expect(questions).toHaveCount(1);
  await questions.getByRole("button", { name: common.stay }).click();
  await expect(name).toHaveValue("Unsaved work");
  // Leave leaves once, back where it was opened (the table's preview).
  await backToData(page, t).click();
  await expect(questions).toHaveCount(1);
  await questions.getByRole("button", { name: common.leave }).click();
  await expect(page).not.toHaveURL(/preparation=/);
  await expect(questions).toHaveCount(0);
  await expect(name).toHaveCount(0);

  // Again dirty, Stay at Back to data: a reload still asks (the browser's
  // own question, beforeunload).
  await page.getByRole("link", { name: t.list.preview.prepare }).click();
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
});

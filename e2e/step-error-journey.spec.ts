import { expect, test } from "@playwright/test";
import { salesEu } from "./fixtures/journey.ts";
import { choose, pick } from "./support/select.ts";
import { fill, labels, type Locale } from "./support/labels.ts";
import { seedReferenceTable, startWorkspace } from "./support/session.ts";
import { prepareTable, stepRows } from "./support/data-page.ts";

/**
 * A step that fails when the preview runs (#643, #629), in English and in
 * German: the failure is shown once, on the step that caused it and with
 * its column, in words for that failure; later steps are marked affected;
 * the sample keeps the last valid rows; and the step form stays open, so
 * the setting can be fixed or the change cancelled. The editor never ends
 * with every control disabled.
 */
test("a failing step is named, marked and fixable", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const exact = { exact: true } as const;

  const { workspaceId } = await startWorkspace(page, locale);
  await seedReferenceTable(page, workspaceId, salesEu);
  await page.goto(`/workspaces/${workspaceId}/data`);
  await prepareTable(page, t, salesEu.name);
  const preview = page.getByRole("table");
  const rows = salesEu.rows.length + 1;
  await expect(preview.getByRole("row")).toHaveCount(rows);

  const steps = stepRows(page, t);
  // A row's own button (the step), and its menu (the last button).
  const step = (index: number) => steps.nth(index).getByRole("button").first();
  const moveUp = async (index: number) => {
    await steps.nth(index).getByRole("button").last().click();
    await page.getByRole("menuitem", { name: t.moveStepUp }).click();
  };
  const applyStep = page.getByRole("button", { name: t.applyStep });
  const applyChanges = page.getByRole("button", { name: t.applyStepChanges });
  const cancel = page.getByRole("button", { name: t.cancel, ...exact });
  const addStep = page.getByRole("button", { name: t.addStep });
  const addStepOf = async (kind: string) => {
    await addStep.click();
    await page.getByRole("menuitem", { name: kind, ...exact }).click();
  };
  const onError = page.getByRole("combobox", { name: t.onError });
  const castFailure =
    fill(t.stepFailed, { message: t.errors.conversion }) +
    " " +
    fill(t.stepFailedColumn, { column: "Country" });

  // 1. Country to an exact decimal, stopping on a failure: "DE" fails.
  await addStepOf(t.cast);
  await choose(
    page.getByRole("combobox", { name: t.field, ...exact }),
    "Country",
  );
  await pick(
    page.getByRole("combobox", { name: t.type, ...exact }),
    t.types.decimal,
  );
  await pick(onError, t.reject);
  await applyStep.click();

  // The new step is listed as failed, with its message and column, once.
  const failed = steps.filter({
    has: page.getByText(t.stepStatus.failed, { exact: true }),
  });
  await expect(failed).toHaveCount(1);
  await expect(failed).toContainText(t.cast);
  // At the step, and in the editor's one banner.
  await expect(failed.getByText(castFailure)).toBeVisible();
  await expect(
    page.getByRole("alert").filter({ hasText: t.errors.conversion }),
  ).toHaveCount(1);
  await expect(page.getByText(t.errors.invalid)).toHaveCount(0);
  // The last valid sample stays, marked out of date; the form stays open.
  await expect(preview.getByRole("row")).toHaveCount(rows);
  await expect(page.getByText(t.sampleOutdated)).toBeVisible();
  await expect(applyStep).toBeEnabled();
  await expect(cancel).toBeEnabled();
  await expect(onError).toHaveText(t.reject);

  // 2. Empty values for what does not convert: the step applies.
  await pick(onError, t.useNull);
  await applyStep.click();
  await expect(applyStep).toBeHidden();
  await expect(steps).toHaveCount(2);
  await expect(
    steps.filter({
      has: page.getByText(t.stepStatus.failed, { exact: true }),
    }),
  ).toHaveCount(0);
  await expect(page.getByText(t.sampleOutdated)).toBeHidden();
  await expect(preview.getByRole("row")).toHaveCount(rows);
  await expect(addStep).toBeEnabled();

  // 3. A later step, then the type change edited back to stopping: the
  // type change fails and the later step is affected.
  await addStepOf(t.deduplicate);
  await applyStep.click();
  await expect(applyStep).toBeHidden();
  await expect(steps).toHaveCount(3);
  await step(1).click();
  await page.getByRole("button", { name: t.editStep }).click();
  await pick(onError, t.reject);
  await applyChanges.click();
  await expect(
    steps.nth(1).getByText(t.stepStatus.failed, { exact: true }),
  ).toBeVisible();
  await expect(steps.nth(1).getByText(castFailure)).toBeVisible();
  await expect(steps.nth(2)).toContainText(t.stepStatus.affected);
  await expect(steps.nth(2)).toContainText(t.stepAffected);
  await expect(applyChanges).toBeEnabled();

  // 4. Cancel: nothing is marked, and the earlier steps still preview.
  await cancel.click();
  await expect(applyChanges).toBeHidden();
  await expect(
    steps.filter({
      has: page.getByText(t.stepStatus.failed, { exact: true }),
    }),
  ).toHaveCount(0);
  await step(0).click();
  await expect(preview.getByRole("row")).toHaveCount(rows);
  await expect(page.getByRole("button", { name: t.save })).toBeEnabled();

  // 5. A filter comparing a text column with a number (#629). Country is a
  // decimal by now, App is still text.
  const addFilter = async (formula: string) => {
    await addStepOf(t.filter);
    // A complete condition switches to the formula, which is then rewritten.
    const condition = page.getByRole("group", {
      name: fill(t.builder.condition, { number: 1 }),
    });
    await pick(
      condition.getByRole("combobox", { name: t.builder.column, ...exact }),
      "Revenue",
    );
    await pick(
      condition.getByRole("combobox", { name: t.builder.operator }),
      t.builder.operators.gt,
    );
    await condition.getByRole("textbox", { name: t.builder.literal }).fill("0");
    await page.getByRole("radio", { name: t.formula }).check();
    const keepWhen = page.getByRole("combobox", { name: t.builder.keepWhen });
    // A typed 0 reads as 0, not DECIMAL("0") (#630).
    await expect(keepWhen).toHaveValue("GT([Revenue], 0)");
    // The complete condition previews by itself (the preview follows a
    // step as it is edited): the sample drops the row with no revenue.
    // Rewritten before that answer, the formula's failure kept the
    // earlier sample; after it, this one: either could happen (#1497).
    // Waited for, the last sample that worked is always this one.
    await expect(preview.getByRole("row")).toHaveCount(rows - 1);
    await keepWhen.fill(formula);
    await applyStep.click();
  };
  await step(2).click();
  await addFilter("[App] > 0");
  const filterFailure =
    fill(t.stepFailed, { message: t.errors.numeric }) +
    " " +
    fill(t.stepFailedColumn, { column: "App" });
  const failedFilter = steps.filter({
    has: page.getByText(t.stepStatus.failed, { exact: true }),
  });
  await expect(failedFilter.getByText(filterFailure)).toBeVisible();
  await expect(
    page.getByRole("alert").filter({ hasText: t.errors.numeric }),
  ).toHaveCount(1);
  // The last sample that worked: the complete condition's.
  await expect(preview.getByRole("row")).toHaveCount(rows - 1);
  await cancel.click();
  await expect(steps).toHaveCount(3);
  await expect(addStep).toBeEnabled();
  await expect(page.getByText(t.sampleOutdated)).toBeHidden();

  // 6. A reorder that would make a step fail is refused: the message shows
  // in the banner, nothing is marked, and the unchanged sample is current.
  // The filter needs Country as a decimal, so it cannot move before the cast.
  await addFilter("[Country] > 0");
  await expect(applyStep).toBeHidden();
  await addStepOf(t.deduplicate);
  await applyStep.click();
  await expect(applyStep).toBeHidden();
  await expect(steps).toHaveCount(5);
  await step(3).click();
  await expect(step(3)).toHaveAttribute("aria-current", "step");
  await moveUp(3);
  // Now right after the type change; one more step up is refused.
  await expect(steps.nth(2)).toContainText(t.filter);
  await expect(step(2)).toHaveAttribute("aria-current", "step");
  await moveUp(2);
  await expect(
    page.getByRole("alert").filter({ hasText: t.errors.numeric }),
  ).toBeVisible();
  await expect(steps.nth(2)).toContainText(t.filter);
  await expect(
    steps.filter({
      has: page.getByText(t.stepStatus.failed, { exact: true }),
    }),
  ).toHaveCount(0);
  await expect(page.getByText(t.sampleOutdated)).toBeHidden();
  await expect(steps.nth(2).getByRole("button").last()).toBeEnabled();
  await expect(page.getByRole("button", { name: t.undo })).toBeEnabled();
});

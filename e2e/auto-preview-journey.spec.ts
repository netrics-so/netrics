import { expect, test, type Request } from "@playwright/test";
import { salesFields, salesKeyFields } from "./fixtures/journey.ts";
import { choose } from "./support/select.ts";
import { fill, labels, type Locale } from "./support/labels.ts";
import { seedReferenceTable, startWorkspace } from "./support/session.ts";

/** 150 sales rows with revenue 0 to 149, one a day. */
const manySales = {
  name: "Sales 150",
  key: "sales_150",
  fields: salesFields,
  keyFields: salesKeyFields,
  rows: Array.from({ length: 150 }, (_, index) => ({
    day: new Date(Date.UTC(2026, 0, 1 + index)).toISOString().slice(0, 10),
    app: "app-1",
    country: index % 2 ? "AT" : "DE",
    revenue: `${index}.00`,
  })),
};

/**
 * The preparation editor previews a step while its form is edited (#950),
 * in English and in German: the sample follows each change to a filter
 * without pressing a button, shows the full result's row count and pages
 * through it, and the automatic preview can be switched off, which this
 * browser remembers.
 */
test("the preview follows a step as it is edited, with row count and paging", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const exact = { exact: true } as const;
  const number = (value: number) =>
    new Intl.NumberFormat(locale === "de" ? "de-DE" : "en-US").format(value);
  const range = (from: number, to: number, count: number) =>
    fill(t.rowRange, {
      from: number(from),
      to: number(to),
      count: number(count),
    });
  const rowsText = (count: number) =>
    locale === "de" ? `${count} Zeilen` : `${count} rows`;

  const { workspaceId } = await startWorkspace(page, locale);
  await seedReferenceTable(page, workspaceId, manySales);
  await page.goto(`/workspaces/${workspaceId}/data`);
  await page
    .getByRole("complementary")
    .getByRole("button", { name: manySales.name })
    .click();
  await page.getByRole("button", { name: t.prepare }).click();
  const preview = page.getByRole("table");
  const pager = page.getByRole("group", { name: t.samplePages });

  // 1. The full result's row count, and paging through it.
  await expect(preview.getByRole("row")).toHaveCount(101);
  await expect(pager.getByRole("status")).toHaveText(range(1, 100, 150));
  const previous = pager.getByRole("button", { name: t.previous });
  const next = pager.getByRole("button", { name: t.next });
  await expect(previous).toBeDisabled();
  await next.click();
  await expect(pager.getByRole("status")).toHaveText(range(101, 150, 150));
  await expect(preview.getByRole("row")).toHaveCount(51);
  await expect(next).toBeDisabled();
  await previous.click();
  await expect(pager.getByRole("status")).toHaveText(range(1, 100, 150));

  // 2. A filter previews as it is edited, without pressing a button.
  const previews: Request[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/data/preparations/preview"))
      previews.push(request);
  });
  await page.getByRole("button", { name: t.addStep }).click();
  await page
    .getByRole("combobox", { name: t.operation })
    .selectOption({ label: t.filter });
  // Incomplete: nothing is asked of the server, and the sample stays;
  // Preview has no step to show either.
  const previewButton = page.getByRole("button", { name: t.preview, ...exact });
  await expect(page.getByText(t.stepIncomplete)).toBeVisible();
  await expect(previewButton).toBeDisabled();
  const condition = page.getByRole("group", {
    name: fill(t.builder.condition, { number: 1 }),
  });
  await condition
    .getByRole("combobox", { name: t.builder.column, ...exact })
    .selectOption({ label: "Revenue" });
  await condition
    .getByRole("combobox", { name: t.builder.operator })
    .selectOption({ label: t.builder.operators.gt });
  const literal = condition.getByRole("textbox", { name: t.builder.literal });
  await literal.fill("119");
  await expect(pager.getByRole("status")).toHaveText(rowsText(30));
  await expect(preview.getByRole("row")).toHaveCount(31);
  await expect(page.getByText(t.stepIncomplete)).toBeHidden();
  await expect(previewButton).toBeEnabled();
  // Paging follows the rows shown: with the literal cleared (nothing newer
  // to preview), Next pages the filtered rows on screen.
  await literal.fill("9");
  await expect(pager.getByRole("status")).toHaveText(range(1, 100, 140));
  await literal.fill("");
  await expect(page.getByText(t.stepIncomplete)).toBeVisible();
  await next.click();
  await expect(pager.getByRole("status")).toHaveText(range(101, 140, 140));
  await expect(preview.getByRole("row")).toHaveCount(41);
  await previous.click();
  await expect(pager.getByRole("status")).toHaveText(range(1, 100, 140));
  // Typed key by key, a new value previews once, after the pause.
  const before = previews.length;
  await literal.fill("");
  await literal.pressSequentially("139", { delay: 50 });
  await expect(pager.getByRole("status")).toHaveText(rowsText(10));
  await expect(preview.getByRole("row")).toHaveCount(11);
  expect(previews.length - before).toBe(1);

  // 3. Switched off, edits wait for the Preview button; the choice stays.
  // Switched off within the pause after an edit, that edit is not sent.
  const auto = page.getByRole("checkbox", { name: t.autoPreview });
  await expect(auto).toBeChecked();
  const beforeOff = previews.length;
  await literal.fill("99");
  await auto.uncheck();
  await page.waitForTimeout(1_000);
  expect(previews.length).toBe(beforeOff);
  await expect(pager.getByRole("status")).toHaveText(rowsText(10));
  await previewButton.click();
  await expect(pager.getByRole("status")).toHaveText(rowsText(50));
  await expect(preview.getByRole("row")).toHaveCount(51);

  // 4. Applied, the step keeps the sample it previewed.
  await page.getByRole("button", { name: t.applyStep }).click();
  await expect(page.getByRole("button", { name: t.applyStep })).toBeHidden();
  await expect(page.locator(".data-step-list > li")).toHaveCount(2);
  await expect(pager.getByRole("status")).toHaveText(rowsText(50));

  // 5. With the switch on again, a failing draft is named on its step and
  // column before it is applied, and the last sample that worked stays.
  await auto.check();
  await page.getByRole("button", { name: t.addStep }).click();
  await page
    .getByRole("combobox", { name: t.operation })
    .selectOption({ label: t.filter });
  // A complete condition switches to the formula, which is then rewritten.
  await condition
    .getByRole("combobox", { name: t.builder.column, ...exact })
    .selectOption({ label: "Revenue" });
  await condition
    .getByRole("combobox", { name: t.builder.operator })
    .selectOption({ label: t.builder.operators.gt });
  await literal.fill("0");
  await page.getByRole("radio", { name: t.formula }).check();
  await page
    .getByRole("combobox", { name: t.builder.keepWhen })
    .fill("[App] > 0");
  const failed = page
    .locator(".data-step-list > li")
    .filter({ hasText: t.stepStatus.failed });
  await expect(failed.getByRole("alert")).toHaveText(
    fill(t.stepFailed, { message: t.errors.numeric }) +
      " " +
      fill(t.stepFailedColumn, { column: "App" }),
  );
  await expect(page.getByText(t.sampleOutdated)).toBeVisible();
  await expect(pager.getByRole("status")).toHaveText(rowsText(50));
  // Fixed, the marker goes and the sample follows.
  await page
    .getByRole("combobox", { name: t.builder.keepWhen })
    .fill("[Revenue] > 139");
  await expect(failed).toHaveCount(0);
  await expect(page.getByText(t.sampleOutdated)).toBeHidden();
  await expect(pager.getByRole("status")).toHaveText(rowsText(10));
  await page.getByRole("button", { name: t.cancel, ...exact }).click();
  await expect(pager.getByRole("status")).toHaveText(rowsText(50));

  // 6. A sample that previews again is current: the note that the last
  // check failed goes with the failed sample. Country to a number, stopping
  // on what does not convert, is refused; empty values instead preview.
  const addStep = page.getByRole("button", { name: t.addStep });
  const operation = page.getByRole("combobox", { name: t.operation });
  const onError = page.getByRole("combobox", { name: t.onError });
  await addStep.click();
  await operation.selectOption({ label: t.cast });
  await choose(
    page.getByRole("combobox", { name: t.field, ...exact }),
    "Country",
  );
  await page
    .getByRole("combobox", { name: t.type, ...exact })
    .selectOption({ label: t.types.decimal });
  await onError.selectOption({ label: t.reject });
  await page.getByRole("button", { name: t.applyStep }).click();
  await expect(failed).toHaveCount(1);
  await expect(page.getByText(t.sampleOutdated)).toBeVisible();
  await onError.selectOption({ label: t.useNull });
  await expect(failed).toHaveCount(0);
  await expect(page.getByText(t.sampleOutdated)).toBeHidden();
  await expect(pager.getByRole("status")).toHaveText(rowsText(50));
  await page.getByRole("button", { name: t.cancel, ...exact }).click();

  // 7. A calculated column, edited as a formula: the summary under the
  // sample describes the rows shown, and the refreshed rows leave the view
  // on the formula being typed.
  const b = t.builder;
  await addStep.click();
  await operation.selectOption({ label: t.calculate });
  await page.getByRole("textbox", { name: t.newName }).fill("Germany");
  await page
    .getByRole("combobox", { name: b.kind })
    .selectOption({ label: b.kinds.boolean });
  await page
    .getByRole("combobox", { name: b.column, ...exact })
    .selectOption({ label: "Country" });
  await page
    .getByRole("combobox", { name: b.operator })
    .selectOption({ label: b.operators.eq });
  await page.getByRole("textbox", { name: b.literal }).fill("DE");
  await page.getByRole("button", { name: t.applyStep }).click();
  await expect(page.getByRole("button", { name: t.applyStep })).toBeHidden();
  const summary = page.locator(".data-formula-summary");
  await expect(summary).toHaveText('EQ([Country], "DE")');
  await page.getByRole("button", { name: t.editStep }).click();
  await page.getByRole("radio", { name: t.formula }).check();
  const formula = page.getByRole("combobox", { name: b.newValue });
  await expect(formula).toHaveValue('EQ([Country], "DE")');
  // A short window: the formula is in view, the sample's columns are not.
  await page.setViewportSize({ width: 1280, height: 420 });
  await formula.scrollIntoViewIfNeeded();
  const column = preview.getByRole("columnheader", { name: /^Germany/ });
  await expect(column).not.toBeInViewport();
  await formula.fill('EQ([Country], "AT")');
  await expect(summary).toHaveText('EQ([Country], "AT")');
  await expect(formula).toBeInViewport();
  await expect(column).not.toBeInViewport();
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByRole("button", { name: t.cancel, ...exact }).click();
  await expect(summary).toHaveText('EQ([Country], "DE")');
  await auto.uncheck();

  // Another page of this browser starts with the switch off.
  const again = await page.context().newPage();
  await again.goto(`/workspaces/${workspaceId}/data`);
  await again
    .getByRole("complementary")
    .getByRole("button", { name: manySales.name })
    .click();
  await again.getByRole("button", { name: t.prepare }).click();
  await expect(
    again.getByRole("checkbox", { name: t.autoPreview }),
  ).not.toBeChecked();
  await again.close();
});

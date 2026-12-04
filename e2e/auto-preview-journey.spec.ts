import { expect, test, type Request } from "@playwright/test";
import { salesFields, salesKeyFields } from "./fixtures/journey.ts";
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
  const pager = page.locator(".data-sample-pager");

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
  // Incomplete: nothing is asked of the server, and the sample stays.
  await expect(page.getByText(t.stepIncomplete)).toBeVisible();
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
  // Typed key by key, a new value previews once, after the pause.
  const before = previews.length;
  await literal.fill("");
  await literal.pressSequentially("139", { delay: 50 });
  await expect(pager.getByRole("status")).toHaveText(rowsText(10));
  await expect(preview.getByRole("row")).toHaveCount(11);
  expect(previews.length - before).toBe(1);

  // 3. Switched off, edits wait for the Preview button; the choice stays.
  const auto = page.getByRole("checkbox", { name: t.autoPreview });
  await expect(auto).toBeChecked();
  await auto.uncheck();
  await literal.fill("99");
  await page.waitForTimeout(1_000);
  await expect(pager.getByRole("status")).toHaveText(rowsText(10));
  await page.getByRole("button", { name: t.preview, ...exact }).click();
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

import { expect, test, type Request } from "@playwright/test";
import { salesFields, salesKeyFields } from "./fixtures/journey.ts";
import { choose, pick } from "./support/select.ts";
import { fill, labels, type Locale } from "./support/labels.ts";
import { seedReferenceTable, startWorkspace } from "./support/session.ts";
import { addStep, prepareTable, stepRows } from "./support/data-page.ts";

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
  await prepareTable(page, t, manySales.name);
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
  await addStep(page, t, t.filter);
  // Incomplete: nothing is asked of the server, and the sample stays;
  // Preview has no step to show either.
  const previewButton = page.getByRole("button", { name: t.preview, ...exact });
  await expect(page.getByText(t.stepIncomplete)).toBeVisible();
  await expect(previewButton).toBeDisabled();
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
  const auto = page.getByRole("switch", { name: t.autoPreview });
  await expect(auto).toHaveAttribute("aria-checked", "true");
  const beforeOff = previews.length;
  await literal.fill("99");
  await auto.click();
  await page.waitForTimeout(1_000);
  expect(previews.length).toBe(beforeOff);
  await expect(pager.getByRole("status")).toHaveText(rowsText(10));
  await previewButton.click();
  await expect(pager.getByRole("status")).toHaveText(rowsText(50));
  await expect(preview.getByRole("row")).toHaveCount(51);

  // 4. Applied, the step keeps the sample it previewed.
  await page.getByRole("button", { name: t.applyStep }).click();
  await expect(page.getByRole("button", { name: t.applyStep })).toBeHidden();
  await expect(stepRows(page, t)).toHaveCount(2);
  await expect(pager.getByRole("status")).toHaveText(rowsText(50));

  // 5. With the switch on again, a failing draft is named on its step and
  // column before it is applied, and the last sample that worked stays.
  await auto.check();
  await addStep(page, t, t.filter);
  // A complete condition switches to the formula, which is then rewritten.
  await pick(
    condition.getByRole("combobox", { name: t.builder.column, ...exact }),
    "Revenue",
  );
  await pick(
    condition.getByRole("combobox", { name: t.builder.operator }),
    t.builder.operators.gt,
  );
  await literal.fill("0");
  await page.getByRole("radio", { name: t.formula }).check();
  await page
    .getByRole("combobox", { name: t.builder.keepWhen })
    .fill("[App] > 0");
  const failed = stepRows(page, t).filter({
    has: page.getByText(t.stepStatus.failed, { exact: true }),
  });
  await expect(failed).toContainText(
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
  const onError = page.getByRole("combobox", { name: t.onError });
  await addStep(page, t, t.cast);
  await choose(
    page.getByRole("combobox", { name: t.field, ...exact }),
    "Country",
  );
  await pick(
    page.getByRole("combobox", { name: t.type, ...exact }),
    t.types.decimal,
  );
  await pick(onError, t.reject);
  await page.getByRole("button", { name: t.applyStep }).click();
  await expect(failed).toHaveCount(1);
  await expect(page.getByText(t.sampleOutdated)).toBeVisible();
  await pick(onError, t.useNull);
  await expect(failed).toHaveCount(0);
  await expect(page.getByText(t.sampleOutdated)).toBeHidden();
  await expect(pager.getByRole("status")).toHaveText(rowsText(50));
  await page.getByRole("button", { name: t.cancel, ...exact }).click();

  // 7. A calculated column, edited as a formula: the summary under the
  // sample describes the rows shown, and the refreshed rows leave the view
  // on the formula being typed.
  const b = t.builder;
  await addStep(page, t, t.calculate);
  await page.getByRole("textbox", { name: t.newName }).fill("Germany");
  await pick(page.getByRole("combobox", { name: b.kind }), b.kinds.boolean);
  await pick(
    page.getByRole("combobox", { name: b.column, ...exact }),
    "Country",
  );
  await pick(page.getByRole("combobox", { name: b.operator }), b.operators.eq);
  await page.getByRole("textbox", { name: b.literal }).fill("DE");
  await page.getByRole("button", { name: t.applyStep }).click();
  await expect(page.getByRole("button", { name: t.applyStep })).toBeHidden();
  const summary = page.getByRole("note", { name: t.formula });
  await expect(summary).toHaveText('EQ([Country], "DE")');
  await page.getByRole("button", { name: t.editStep }).click();
  await page.getByRole("radio", { name: t.formula }).check();
  const formula = page.getByRole("combobox", { name: b.newValue });
  await expect(formula).toHaveValue('EQ([Country], "DE")');
  // A short window: the refreshed rows leave the formula in view (the
  // steps' pane does not scroll to the sample's column).
  await page.setViewportSize({ width: 1280, height: 420 });
  await formula.scrollIntoViewIfNeeded();
  await expect(formula).toBeInViewport();
  await formula.fill('EQ([Country], "AT")');
  await expect(summary).toHaveText('EQ([Country], "AT")');
  await expect(formula).toBeInViewport();
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByRole("button", { name: t.cancel, ...exact }).click();
  await expect(summary).toHaveText('EQ([Country], "DE")');
  await auto.click();
  await expect(auto).toHaveAttribute("aria-checked", "false");

  // Another page of this browser starts with the switch off.
  const again = await page.context().newPage();
  await again.goto(`/workspaces/${workspaceId}/data`);
  await prepareTable(again, t, manySales.name);
  await expect(
    again.getByRole("switch", { name: t.autoPreview }),
  ).toHaveAttribute("aria-checked", "false");
  await again.close();
});

// The step form sometimes never opened in CI (#1324, and
// step-error-journey's first step on #1497): the Add a step menu was
// left open, "Change column type" highlighted. The menu grows and moves
// as it opens, its upper items by more than half their height; the
// item was clicked before that motion and the motion ran between the
// press and the release, so the click reached no item. Forced here: the
// motion waits a second, then jumps to its end at the press.
test("a step chosen from Add a step opens its form when the menu moves between the press and the release", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await seedReferenceTable(page, workspaceId, manySales);
  await page.goto(`/workspaces/${workspaceId}/data`);
  await prepareTable(page, t, manySales.name);
  await expect(page.getByRole("table").getByRole("row")).toHaveCount(101);
  await page.addStyleTag({
    content:
      '[data-slot="dropdown-menu-content"] { transition-delay: 1s !important; }',
  });
  await page.evaluate(() =>
    document.addEventListener(
      "pointerdown",
      (event) => {
        const menu =
          event.target instanceof Element
            ? event.target.closest('[data-slot="dropdown-menu-content"]')
            : null;
        if (menu instanceof HTMLElement) menu.style.transition = "none";
      },
      true,
    ),
  );
  await addStep(page, t, t.cast);
  await expect(
    page.getByRole("combobox", { name: t.field, exact: true }),
  ).toBeVisible();
});

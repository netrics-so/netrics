import { expect, test, type Page } from "@playwright/test";
import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { salesEu } from "./fixtures/journey.ts";
import { hydrated } from "./support/hydrated.ts";
import {
  backToData,
  gridCell,
  pasteReferenceTable,
  referenceGrid,
} from "./support/data-page.ts";
import { fill, labels, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { seedReferenceTable, startWorkspace } from "./support/session.ts";

/*
 * The reference table editor on the editor frame (stage 2, Task 32): its
 * fields at the left, its rows in an editable grid at the right. Back to
 * data asks once; the grid works by the keyboard, takes a block pasted
 * from a spreadsheet and keeps its pane's width for a long value; a
 * duplicate key stops Save at its cell; on a phone, Save stays in the
 * header and the rows tab comes forward at a problem. A pasted table's
 * values that read in two ways (1.234) are marked, block Save, and are
 * read once the column's question is answered.
 */

/** A paste on the focused element, as a spreadsheet puts it there. */
async function pasteText(page: Page, text: string) {
  await page.evaluate((value) => {
    const data = new DataTransfer();
    data.setData("text/plain", value);
    document.activeElement?.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData: data,
        bubbles: true,
        cancelable: true,
      }),
    );
  }, text);
}

async function openSales(page: Page, locale: Locale) {
  const { workspaceId } = await startWorkspace(page, locale);
  const id = await seedReferenceTable(page, workspaceId, salesEu);
  await page.goto(
    `/workspaces/${workspaceId}/data?reference=${encodeURIComponent(id)}`,
  );
  const t = labels(locale);
  // The editor's own h1 (the table is loaded on the client), hydrated.
  await expect(
    page.getByRole("heading", { level: 1, name: salesEu.name }),
  ).toBeVisible();
  await hydrated(page.getByRole("textbox", { name: t.referenceName }));
  return { workspaceId, id };
}

test("Back to data from a dirty reference table asks once; Stay keeps it guarded", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const common = (locale === "de" ? commonDe : commonEn).common;
  await openSales(page, locale);
  const name = page.getByRole("textbox", { name: t.referenceName });
  await name.fill("Sales EU changed");
  const questions = page.getByRole("alertdialog");

  await backToData(page, t).click();
  await expect(questions).toHaveCount(1);
  await questions.getByRole("button", { name: common.stay }).click();
  await expect(questions).toHaveCount(0);
  // No second question: the editor takes typing again, and none shows.
  await name.fill("Sales EU changed again");
  await expect(name).toBeFocused();
  await expect(questions).toHaveCount(0);

  // Still guarded: browser Back asks, and so does a reload.
  await page.goBack();
  await expect(questions).toHaveCount(1);
  await questions.getByRole("button", { name: common.stay }).click();
  await expect(name).toHaveValue("Sales EU changed again");
  let unloadAsked = false;
  page.once("dialog", (dialog) => {
    unloadAsked = dialog.type() === "beforeunload";
    void dialog.dismiss();
  });
  await page.reload({ timeout: 3_000 }).catch(() => undefined);
  await expect.poll(() => unloadAsked).toBe(true);
  await expect(name).toHaveValue("Sales EU changed again");
});

test("a cell being edited counts as unsaved: browser Back asks", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const common = (locale === "de" ? commonDe : commonEn).common;
  await openSales(page, locale);
  await gridCell(page, t, 0, 2).click();
  await page.keyboard.press("Enter");
  const editor = referenceGrid(page, t).getByRole("textbox");
  await editor.fill("FR");
  await page.goBack();
  const questions = page.getByRole("alertdialog");
  await expect(questions).toHaveCount(1);
  await questions.getByRole("button", { name: common.stay }).click();
  await expect(page).toHaveURL(/reference=/);
});

test("the grid by the keyboard: edit, Tab, a pasted block, a long value; a duplicate key stops Save at its cell", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  await page.setViewportSize({ width: 1280, height: 800 });
  await openSales(page, locale);
  const grid = referenceGrid(page, t);
  // Sales EU: day, app, country, revenue; the key is day and app.
  await gridCell(page, t, 0, 2).click();
  await expect(gridCell(page, t, 0, 2)).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(gridCell(page, t, 1, 2)).toBeFocused();
  await page.keyboard.type("CH");
  await page.keyboard.press("Tab");
  await expect(gridCell(page, t, 1, 2)).toHaveText("CH");
  await expect(gridCell(page, t, 1, 3)).toBeFocused();
  await page.keyboard.press("Escape");

  // A block from a spreadsheet, from the focused cell on: rows are added.
  // The rows pane (a group named by its tab, side by side).
  const pane = page.getByRole("group", { name: t.referenceEditor.preview });
  const before = await page.evaluate(() => document.body.scrollWidth);
  const paneWidth = await pane.evaluate((element) => element.clientWidth);
  await gridCell(page, t, 3, 2).click();
  await pasteText(page, `FR\t10\nIT\t${"x".repeat(200)}\n`);
  await expect(grid.getByRole("row")).toHaveCount(salesEu.rows.length + 2);
  await expect(gridCell(page, t, 3, 2)).toHaveText("FR");
  await expect(gridCell(page, t, 4, 2)).toHaveText("IT");
  // 200 characters without a space: cut, readable as the title, and the
  // pane and the page keep their width.
  await expect(gridCell(page, t, 4, 3)).toHaveAttribute(
    "title",
    new RegExp("^x{200}"),
  );
  expect(await pane.evaluate((element) => element.clientWidth)).toBe(paneWidth);
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(before);
  // The new rows have no key yet; the long value is no amount: both
  // marked, and Save stops at the first, in row order.
  await expect(gridCell(page, t, 4, 0)).toHaveAttribute("aria-invalid", "true");
  let writes = 0;
  page.on("request", (request) => {
    if (request.url().includes("/data/manual") && request.method() !== "GET")
      writes++;
  });
  await page.getByRole("button", { name: t.saveReference }).click();
  await expect(gridCell(page, t, 4, 0)).toBeFocused();
  await expect(page.getByTestId("content").getByRole("alert")).toContainText(
    t.referenceEditor.problems.keyMissing,
  );
  // Removed again (selected, then Remove 1 row). The third row given the
  // first row's day has its key (day, app, country) twice: both rows are
  // marked, and Save names the value.
  await page
    .getByRole("checkbox", {
      name: fill(t.referenceEditor.selectRow, { row: 5 }),
    })
    .check();
  // (Plural wording: the catalog's ICU form, written out.)
  await page
    .getByRole("button", {
      name: locale === "de" ? "1 Zeile entfernen" : "Remove 1 row",
      exact: true,
    })
    .click();
  await expect(grid.getByRole("row")).toHaveCount(salesEu.rows.length + 1);
  await gridCell(page, t, 2, 0).click();
  await page.keyboard.press("Enter");
  await grid.getByRole("textbox").fill(salesEu.rows[0]!.day);
  await page.keyboard.press("Enter");
  await expect(gridCell(page, t, 0, 0)).toHaveAttribute("aria-invalid", "true");
  await expect(gridCell(page, t, 2, 0)).toHaveAttribute("aria-invalid", "true");
  await expect(gridCell(page, t, 1, 0)).not.toHaveAttribute("aria-invalid");
  await page.getByRole("button", { name: t.saveReference }).click();
  await expect(page.getByTestId("content").getByRole("alert")).toContainText(
    salesEu.rows[0]!.day,
  );
  await expect(gridCell(page, t, 0, 0)).toBeFocused();
  expect(writes).toBe(0);
});

test("on a phone: Save stays in the header, Paste a table is in the … menu, and Save at a problem shows the rows", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  await page.setViewportSize({ width: 375, height: 800 });
  await openSales(page, locale);
  const save = page.getByRole("button", { name: t.saveReference });
  await expect(save).toBeInViewport();
  const more = page.getByTestId("page-more");
  await hydrated(more);
  await more.click();
  await expect(page.getByRole("menuitem").first()).toHaveText(
    t.referenceEditor.pasteTitle,
  );
  await page.keyboard.press("Escape");
  // The rows' tab: a key emptied, then back on the fields' tab.
  const rowsTab = page.getByRole("tab", { name: t.referenceEditor.preview });
  const fieldsTab = page.getByRole("tab", { name: t.referenceEditor.edit });
  await rowsTab.click();
  await gridCell(page, t, 2, 0).click();
  await page.keyboard.press("Delete");
  await fieldsTab.click();
  await expect(rowsTab).toHaveAttribute("aria-selected", "false");
  await save.click();
  await expect(rowsTab).toHaveAttribute("aria-selected", "true");
  await expect(gridCell(page, t, 2, 0)).toBeFocused();
  const width = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(width).toBe(0);
});

test("a pasted table's 1.234 is never read by a guess: marked, Save waits, and the column's answer reads it", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  await page.setViewportSize({ width: 1280, height: 800 });
  const { workspaceId } = await openSales(page, locale);
  let writes = 0;
  page.on("request", (request) => {
    if (request.url().includes("/data/manual") && request.method() !== "GET")
      writes++;
  });
  await pasteReferenceTable(page, t, "Code;Menge\nA;1.234\nB;5.678\nC;12");
  // Thousands or decimals? Both fit the column, so neither is taken.
  await expect(gridCell(page, t, 0, 1)).toHaveAttribute("aria-invalid", "true");
  await expect(gridCell(page, t, 1, 1)).toHaveAttribute("aria-invalid", "true");
  await expect(gridCell(page, t, 2, 1)).not.toHaveAttribute("aria-invalid");
  await expect(gridCell(page, t, 0, 1)).toContainText("1.234");
  // Save points to the field's question: one for the whole column.
  const answers = page.getByRole("button", {
    name: /^Menge: .1\.234. (is|ist) /,
  });
  await expect(answers).toHaveCount(2);
  await page.getByRole("button", { name: t.saveReference }).click();
  await expect(answers.first()).toBeFocused();
  await expect(page.getByTestId("content").getByRole("alert")).toContainText(
    t.referenceEditor.problems.twoReadings,
  );
  expect(writes).toBe(0);
  await page
    .getByRole("button", { name: /^Menge: .1\.234. \S+ 1234$/ })
    .click();
  await expect(answers).toHaveCount(0);
  // The field says which reading is in use, and offers the other.
  await expect(
    page.getByRole("button", { name: /^Menge: .*1\.234.* (instead|lesen)$/ }),
  ).toBeVisible();
  await expect(gridCell(page, t, 0, 1)).not.toHaveAttribute("aria-invalid");
  await expect(gridCell(page, t, 0, 1)).toHaveText("1234");
  await expect(gridCell(page, t, 1, 1)).toHaveText("5678");
  // A block from an English sheet into the same field: 1,234,567 says
  // what 2,345 is, in either language's page. (The answer above stands
  // for the dots; these values hold none.)
  await gridCell(page, t, 0, 1).click();
  await pasteText(page, "2,345\n1,234,567");
  await expect(gridCell(page, t, 0, 1)).toHaveText("2345");
  await expect(gridCell(page, t, 1, 1)).toHaveText("1234567");
  await expect(gridCell(page, t, 0, 1)).not.toHaveAttribute("aria-invalid");
  await page.getByRole("button", { name: t.saveReference }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: salesEu.name }),
  ).toBeHidden();
  const sources = (await (
    await page.request.get(`/v1/workspaces/${workspaceId}/data/sources`)
  ).json()) as { sources: { name: string; fields: { type: string }[] }[] };
  expect(
    sources.sources
      .find((source) => source.name === salesEu.name)
      ?.fields.map((field) => field.type),
    // German detects whole numbers (1.234 groups thousands there), English
    // decimals; the answer, not the language, decided the values.
  ).toEqual(["string", locale === "de" ? "integer" : "decimal"]);
});

/** The Revenue cell of a row, and the question's buttons about 1,234. */
function revenueKit(page: Page, t: ReturnType<typeof labels>) {
  return {
    revenue: (row: number) => gridCell(page, t, row, 3),
    answerTo: (meaning: RegExp) =>
      page.getByRole("button", {
        name: new RegExp(`^Revenue: .1[.,]234. \\S+ ${meaning.source}$`),
      }),
    switchButton: page.getByRole("button", {
      name: /^Revenue: .*1[.,]234.* (instead|lesen)$/,
    }),
  };
}

test("a reading rests on the column's text (#1181): the value that settled it removed, the field asks again", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  await page.setViewportSize({ width: 1280, height: 800 });
  await openSales(page, locale);
  const { revenue, answerTo, switchButton } = revenueKit(page, t);
  // The other language's notation, which this page's does not write.
  const [grouped, evidence, read] =
    locale === "de" ? ["1.234", "12.5", "1,234"] : ["1,234", "12,5", "1.234"];

  // 20 values from a sheet in the other notation and one, 12,5 (12.5),
  // only that notation reads: the column reads them that way, and says so.
  await revenue(0).click();
  await pasteText(
    page,
    [...Array.from({ length: 20 }, () => grouped), evidence].join("\n"),
  );
  await expect(revenue(0)).toHaveText(read);
  await expect(revenue(0)).not.toHaveAttribute("aria-invalid");
  await expect(switchButton).toBeVisible();
  // The row of 12,5 removed: nothing says what 1,234 is any more.
  await page
    .getByRole("checkbox", {
      name: fill(t.referenceEditor.selectRow, { row: 21 }),
    })
    .check();
  await page
    .getByRole("button", {
      name: locale === "de" ? "1 Zeile entfernen" : "Remove 1 row",
      exact: true,
    })
    .click();
  await expect(revenue(0)).toHaveAttribute("aria-invalid", "true");
  await expect(revenue(19)).toHaveAttribute("aria-invalid", "true");
  await expect(switchButton).toHaveCount(0);
  await answerTo(/1234/).click();
  await expect(revenue(0)).toHaveText("1234");
  await expect(revenue(19)).not.toHaveAttribute("aria-invalid");
});

test("a single value typed into a column answered the other way is marked, not read in the page's notation (#1181)", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  await page.setViewportSize({ width: 1280, height: 800 });
  await openSales(page, locale);
  const { revenue, answerTo } = revenueKit(page, t);
  let writes = 0;
  page.on("request", (request) => {
    if (request.url().includes("/data/manual") && request.method() !== "GET")
      writes++;
  });
  // A block from a sheet in the other notation, answered that way.
  await revenue(0).click();
  await pasteText(page, locale === "de" ? "1.234\n5.678" : "1,234\n5,678");
  await answerTo(/1[.,]234/).click();
  await expect(revenue(0)).toHaveText(locale === "de" ? "1,234" : "1.234");
  // 2,000 typed on a German page (2.000 on an English one) is 2 in the
  // page's notation and 2000 in the answer's: neither is taken.
  await revenue(2).click();
  await page.keyboard.press("Enter");
  await referenceGrid(page, t)
    .getByRole("textbox")
    .fill(locale === "de" ? "2,000" : "2.000");
  await page.keyboard.press("Enter");
  await expect(revenue(0)).not.toHaveAttribute("aria-invalid");
  await expect(revenue(2)).toHaveAttribute("aria-invalid", "true");
  await page.getByRole("button", { name: t.saveReference }).click();
  await expect(page.getByTestId("content").getByRole("alert")).toContainText(
    t.referenceEditor.problems.twoReadings,
  );
  expect(writes).toBe(0);
});

test("a value typed beside a reading the values chose stays marked until the field is answered, then reads by the answer (#1181 review)", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  await page.setViewportSize({ width: 1280, height: 800 });
  await openSales(page, locale);
  const { revenue, answerTo } = revenueKit(page, t);
  // The other language's sheet: 2.5 (2,5) says how 1,234 (1.234) is read.
  const [evidence, grouped, typed] =
    locale === "de" ? ["2.5", "1,234", "5,678"] : ["2,5", "1.234", "5.678"];
  await revenue(0).click();
  await pasteText(page, `${evidence}\n${grouped}`);
  await expect(revenue(1)).toHaveText("1234");
  // Typed in the page's notation, it means another number than the
  // column's reading gives it: marked.
  await revenue(2).click();
  await page.keyboard.press("Enter");
  await referenceGrid(page, t).getByRole("textbox").fill(typed);
  await page.keyboard.press("Enter");
  await expect(revenue(2)).toHaveAttribute("aria-invalid", "true");
  // The row of 2.5 removed: nothing settles either value; both marked.
  await page
    .getByRole("checkbox", {
      name: fill(t.referenceEditor.selectRow, { row: 1 }),
    })
    .check();
  await page
    .getByRole("button", {
      name: locale === "de" ? "1 Zeile entfernen" : "Remove 1 row",
      exact: true,
    })
    .click();
  await expect(revenue(0)).toHaveAttribute("aria-invalid", "true");
  await expect(revenue(1)).toHaveAttribute("aria-invalid", "true");
  // The answer the other sheet's way reads both: 1234 and 5678.
  await answerTo(/1234/).click();
  await expect(revenue(0)).toHaveText("1234");
  await expect(revenue(1)).toHaveText("5678");
  await expect(revenue(1)).not.toHaveAttribute("aria-invalid");
});

test("a mark stays until the user acts on it: contradicting values pasted, then an unrelated value typed (#1181 re-review 2)", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  await page.setViewportSize({ width: 1280, height: 800 });
  await openSales(page, locale);
  const { revenue } = revenueKit(page, t);
  // The other language's sheet: 17.470,5 says how 874,702 is read; then
  // 278.5 (the page's notation) replaces that evidence and the field asks.
  const [first, evidence, replacement, shown] =
    locale === "en"
      ? [
          ["874,702", "225,904", "221,869"],
          ["620,791", "17.470,5"],
          ["114,163", "278.5"],
          "874.702",
        ]
      : [
          ["574.999", "225.904", "221.869"],
          ["620.791", "17,470.5"],
          ["114.163", "278,5"],
          "574,999",
        ];
  // One block: its 17.470,5 decides how its 874,702 is read.
  await revenue(0).click();
  await pasteText(page, [...first, ...evidence].join("\n"));
  await expect(revenue(0)).toHaveText(shown);
  await revenue(3).click();
  await pasteText(page, replacement.join("\n"));
  await expect(revenue(0)).toHaveAttribute("aria-invalid", "true");
  // An unrelated value typed into a new row: the marks and the question
  // stay; nothing is read the other way silently.
  await page.getByRole("button", { name: t.addRow, exact: true }).click();
  await revenue(5).click();
  await page.keyboard.press("Enter");
  await referenceGrid(page, t).getByRole("textbox").fill("7");
  await page.keyboard.press("Enter");
  await expect(revenue(5)).toHaveText("7");
  for (const row of [0, 1, 2])
    await expect(revenue(row)).toHaveAttribute("aria-invalid", "true");
  // The answer the way they were read gives them back.
  await page
    .getByRole("button", {
      name: new RegExp(
        `^Revenue: .${first[0]!.replace(".", "\\.")}. \\S+ ${shown.replace(".", "\\.")}$`,
      ),
    })
    .click();
  await expect(revenue(0)).toHaveText(shown);
  await expect(revenue(0)).not.toHaveAttribute("aria-invalid");
});

test("Paste a table over a table pasted before (#1206): a column added in front and then removed, every value saved under its own field", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  await page.setViewportSize({ width: 1280, height: 800 });
  const { workspaceId } = await startWorkspace(page, locale);
  // A table saved from an earlier paste: the old positional ids.
  const rates = {
    name: "Rates",
    key: "reference_rates",
    fields: [
      { id: "column_0", name: "Country", type: "string", nullable: false },
      { id: "column_1", name: "Rate", type: "string", nullable: true },
    ] as const,
    rows: [
      { column_0: "Germany", column_1: "19" },
      { column_0: "France", column_1: "20" },
    ],
  };
  const id = await seedReferenceTable(page, workspaceId, {
    ...rates,
    fields: [...rates.fields],
  });
  /** The saved table's records, by field name, in the key's (Country) order. */
  async function stored() {
    const response = await page.request.post(
      `/v1/workspaces/${workspaceId}/data/manual/${id}/read`,
      { headers: { origin: ORIGIN }, data: { offset: 0 } },
    );
    const body = (await response.json()) as {
      definition: { fields: { id: string; name: string }[] };
      records: { values: Record<string, unknown> }[];
    };
    return {
      ids: body.definition.fields.map((field) => field.id),
      records: body.records
        .map((record) =>
          Object.fromEntries(
            body.definition.fields.map((field) => [
              field.name,
              record.values[field.id],
            ]),
          ),
        )
        .sort((a, b) => String(a.Country).localeCompare(String(b.Country))),
    };
  }
  async function openRates() {
    await page.goto(
      `/workspaces/${workspaceId}/data?reference=${encodeURIComponent(id)}`,
    );
    await expect(
      page.getByRole("heading", { level: 1, name: rates.name }),
    ).toBeVisible();
    await hydrated(page.getByRole("textbox", { name: t.referenceName }));
  }
  const saved = page.getByRole("heading", { level: 1, name: rates.name });

  // A column added in front in the spreadsheet, pasted again: it saves,
  // each value under its own field, and the saved fields keep their ids.
  await openRates();
  await pasteReferenceTable(
    page,
    t,
    "Code;Country;Rate\nDE;Germany;19\nFR;France;20\nIT;Italy;22",
  );
  await page.getByRole("button", { name: t.saveReference }).click();
  await expect(saved).toBeHidden();
  const first = await stored();
  expect(first.ids.slice(1)).toEqual(["column_0", "column_1"]);
  expect(new Set(first.ids).size).toBe(3);
  expect(first.records).toEqual([
    { Code: "FR", Country: "France", Rate: "20" },
    { Code: "DE", Country: "Germany", Rate: "19" },
    { Code: "IT", Country: "Italy", Rate: "22" },
  ]);

  // Pasted once more with another column in front, which is then removed:
  // it takes exactly its own cells.
  await openRates();
  await pasteReferenceTable(
    page,
    t,
    "Region;Code;Country;Rate\nWest;DE;Germany;19\nWest;FR;France;21",
  );
  await page
    .getByRole("button", {
      name: fill(t.referenceEditor.fieldActions, { name: "Region" }),
    })
    .click();
  await page
    .getByRole("menuitem", { name: t.referenceEditor.removeField })
    .click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: t.referenceEditor.removeField })
    .click();
  await page.getByRole("button", { name: t.saveReference }).click();
  await expect(saved).toBeHidden();
  const second = await stored();
  expect(second.ids).toEqual(first.ids);
  expect(second.records).toEqual([
    { Code: "FR", Country: "France", Rate: "21" },
    { Code: "DE", Country: "Germany", Rate: "19" },
  ]);
});

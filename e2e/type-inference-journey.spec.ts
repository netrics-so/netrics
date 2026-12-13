import { expect, test, type Page } from "@playwright/test";
import { readPreparation } from "./support/api.ts";
import { fill, labels, type Locale } from "./support/labels.ts";
import { seedReferenceTable, startWorkspace } from "./support/session.ts";
import { choose } from "./support/select.ts";
import {
  addStep,
  createNew,
  fieldType,
  gridCell,
  pasteReferenceTable,
  prepareTable,
  referenceFields,
  rowLink,
} from "./support/data-page.ts";

/** The pasted table's columns and the types they are expected to get. */
const pasted = [
  "ID;Menge;Preis;Datum;Aktiv",
  "007;12;1.234,50;01.02.2026;ja",
  "010;3;0,99;13.02.2026;nein",
  "120;5;12,00;28.02.2026;ja",
].join("\n");

async function sourceFields(page: Page, workspaceId: string, name: string) {
  const response = await page.request.get(
    `/v1/workspaces/${workspaceId}/data/sources`,
  );
  expect(response.status(), await response.text()).toBe(200);
  const { sources } = (await response.json()) as {
    sources: Array<{
      name: string;
      fields: Array<{ id: string; type: string }>;
    }>;
  };
  return sources.find((source) => source.name === name)?.fields ?? [];
}

/**
 * Type inference (#958) in the browser, in English and in German: a pasted
 * German export (semicolons, decimal commas, dotted dates, ja/nein, an ID
 * column with leading zeros) arrives typed, with a hint per column; one type
 * is changed back to text before saving. Then "Detect column types" in a
 * preparation turns a text-only table's columns into typed ones.
 */
test("pasted data and preparations detect column types", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const exact = { exact: true } as const;
  const { workspaceId } = await startWorkspace(page, locale);
  await page.goto(`/workspaces/${workspaceId}/data`);

  // ── Paste: each column gets the type its values read as ─────────────
  await createNew(page, t, "reference");
  await page.getByRole("textbox", { name: t.referenceName }).fill("Export");
  await pasteReferenceTable(page, t, pasted);
  const typeOf = (name: string) => fieldType(page, t, name);
  // A field's row in the fields table, with what the paste read under it.
  const fieldRow = (name: string) =>
    referenceFields(page, t)
      .getByRole("row")
      .filter({ has: typeOf(name) });
  await expect(typeOf("ID")).toHaveText(t.types.string);
  await expect(typeOf("Menge")).toHaveText(t.types.integer);
  await expect(typeOf("Preis")).toHaveText(t.types.decimal);
  await expect(typeOf("Datum")).toHaveText(t.types.date);
  await expect(typeOf("Aktiv")).toHaveText(t.types.boolean);
  // How sure it is, and what it read.
  await expect(
    fieldRow("Preis").locator('[data-confidence="certain"]'),
  ).toContainText(t.inference.decimalComma);
  await expect(fieldRow("Aktiv")).toContainText(
    locale === "de" ? "Erkannt aus 3 Werten." : "Detected from 3 values.",
  );
  await expect(fieldRow("Datum")).toContainText(t.inference.dayFirst);
  // Cells show the values as they will be stored, numbers in the page's
  // notation; the IDs keep their zeros.
  await expect(gridCell(page, t, 0, 0)).toHaveText("007");
  await expect(gridCell(page, t, 0, 2)).toHaveText(
    locale === "de" ? "1234,50" : "1234.50",
  );
  await expect(gridCell(page, t, 0, 3)).toHaveText("2026-02-01");
  await expect(gridCell(page, t, 0, 4)).toHaveText("true");
  // A changed type reads the pasted text again (no question: text reads
  // every value).
  await choose(typeOf("Aktiv"), t.types.string);
  await expect(gridCell(page, t, 0, 4)).toHaveText("ja");
  await expect(fieldRow("Aktiv")).toContainText(
    fill(t.inference.detectedType, { type: t.types.boolean }),
  );
  await page.getByRole("button", { name: t.saveReference }).click();
  await expect(rowLink(page, t, "datasets", "Export")).toBeVisible();
  expect(
    (await sourceFields(page, workspaceId, "Export")).map((f) => f.type),
  ).toEqual(["string", "integer", "decimal", "date", "string"]);

  // ── Detect column types in a preparation ─────────────────────────────
  await seedReferenceTable(page, workspaceId, {
    name: "Text export",
    key: "text_export",
    fields: [
      { id: "id", name: "Code", type: "string", nullable: false },
      { id: "amount", name: "Betrag", type: "string", nullable: false },
      { id: "day", name: "Tag", type: "string", nullable: false },
    ],
    rows: [
      { id: "007", amount: "1.234,50", day: "01.02.2026" },
      { id: "010", amount: "0,99", day: "13.02.2026" },
    ],
  });
  await page.reload();
  await prepareTable(page, t, "Text export");
  await page.getByRole("textbox", { name: t.preparationName }).fill("Typed");
  await addStep(page, t, t.detect);
  const detected = (name: string) =>
    page.getByRole("combobox", { name: `${name} · ${t.type}`, ...exact });
  await expect(detected("Code")).toHaveText(t.types.string);
  await expect(detected("Betrag")).toHaveText(t.types.decimal);
  await expect(detected("Tag")).toHaveText(t.types.date);
  // A type no value reads as names the row and value.
  await choose(detected("Code"), t.types.integer);
  await expect(
    page.getByText(
      fill(t.inference.failure, {
        row: 1,
        value: "007",
        type: t.types.integer,
      }),
    ),
  ).toBeVisible();
  await choose(detected("Code"), t.types.string);
  await page.getByRole("button", { name: t.applyStep }).click();
  await expect(page.getByRole("button", { name: t.applyStep })).toBeHidden();
  await page.getByRole("button", { name: t.save, ...exact }).click();
  await expect(
    page.getByRole("status").filter({ hasText: t.saved }),
  ).toBeVisible();
  const stored = await readPreparation(page, workspaceId, "Typed");
  const casts = stored.value.nodes.filter((node) => node.type === "cast");
  expect(
    casts.map(
      (node) => node.type === "cast" && [node.fieldId, node.to, node.read],
    ),
  ).toEqual([
    ["amount", "decimal", { decimalSeparator: "," }],
    ["day", "date", { dateOrder: "dmy" }],
  ]);
});

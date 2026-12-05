import { expect, test, type Page } from "@playwright/test";
import { readPreparation } from "./support/api.ts";
import { fill, labels, type Locale } from "./support/labels.ts";
import { seedReferenceTable, startWorkspace } from "./support/session.ts";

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
  await page.getByRole("button", { name: t.newReference }).click();
  await page.getByRole("textbox", { name: t.referenceName }).fill("Export");
  await page.getByText(t.pasteTable, exact).first().click();
  await page.getByRole("textbox", { name: t.pasteTable }).fill(pasted);
  await page.getByRole("button", { name: t.importTable }).click();
  const column = (index: number) =>
    page.locator(".data-reference-table th").nth(index);
  const typeOf = (index: number) =>
    column(index).getByRole("combobox", { name: t.type, ...exact });
  await expect(typeOf(0)).toHaveValue("string");
  await expect(typeOf(1)).toHaveValue("integer");
  await expect(typeOf(2)).toHaveValue("decimal");
  await expect(typeOf(3)).toHaveValue("date");
  await expect(typeOf(4)).toHaveValue("boolean");
  // How sure it is, and what it read.
  await expect(column(2).locator('[data-confidence="certain"]')).toContainText(
    t.inference.decimalComma,
  );
  await expect(column(4)).toContainText(
    locale === "de" ? "Erkannt aus 3 Werten." : "Detected from 3 values.",
  );
  await expect(column(3)).toContainText(t.inference.dayFirst);
  // Cells show the values as they will be stored; the IDs keep their zeros.
  await expect(page.getByRole("textbox", { name: "ID · 1" })).toHaveValue(
    "007",
  );
  await expect(page.getByRole("textbox", { name: "Preis · 1" })).toHaveValue(
    "1234.50",
  );
  await expect(page.getByRole("textbox", { name: "Datum · 1" })).toHaveValue(
    "2026-02-01",
  );
  await expect(page.getByRole("textbox", { name: "Aktiv · 1" })).toHaveValue(
    "true",
  );
  // A changed type reads the pasted text again.
  await typeOf(4).selectOption("string");
  await expect(page.getByRole("textbox", { name: "Aktiv · 1" })).toHaveValue(
    "ja",
  );
  await expect(column(4)).toContainText(
    fill(t.inference.detectedType, { type: t.types.boolean }),
  );
  await page.getByRole("button", { name: t.saveReference }).click();
  const sourceList = page.getByRole("complementary");
  await expect(
    sourceList.getByRole("button", { name: "Export" }),
  ).toBeVisible();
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
  await sourceList.getByRole("button", { name: "Text export" }).click();
  await page.getByRole("button", { name: t.prepare }).click();
  await page.getByRole("textbox", { name: t.preparationName }).fill("Typed");
  await page.getByRole("button", { name: t.addStep }).click();
  await page
    .getByRole("combobox", { name: t.operation })
    .selectOption({ label: t.detect });
  const detected = (name: string) =>
    page.getByRole("combobox", { name: `${name} · ${t.type}`, ...exact });
  await expect(detected("Code")).toHaveValue("string");
  await expect(detected("Betrag")).toHaveValue("decimal");
  await expect(detected("Tag")).toHaveValue("date");
  // A type no value reads as names the row and value.
  await detected("Code").selectOption("integer");
  await expect(
    page.getByText(
      fill(t.inference.failure, {
        row: 1,
        value: "007",
        type: t.types.integer,
      }),
    ),
  ).toBeVisible();
  await detected("Code").selectOption("string");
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

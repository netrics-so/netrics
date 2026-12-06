// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { PublishedModelCatalog } from "@netrics/contracts";
import type { RowsWidgetBinding } from "@netrics/domain";

import { mountI18n, renderI18n } from "@/lib/i18n/test-render";
import type { RowsWidget } from "@/lib/studio-rows";
import type { BindableTable } from "@/lib/studio-tables";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { personalQuestion, RowsFields } from "./rows-fields";

// The rows widget's editor (#948, R2): source, columns, sort, limit, row
// filter, shared filters and the personal-field confirmation.

const TABLE = "00000000-0000-4000-8000-0000000000aa";
const PREPARED = "prepared:00000000-0000-4000-8000-0000000000dd:kept";
const MODEL = "00000000-0000-4000-8000-000000000010";
const table = (
  overrides: Partial<BindableTable> & Pick<BindableTable, "id" | "name">,
): BindableTable => ({
  kind: "manual",
  fields: [],
  generationId: null,
  rowCount: 3,
  schemaVersion: 1,
  aggregated: false,
  expiresAt: null,
  connectionId: null,
  ...overrides,
});
const tables: BindableTable[] = [
  table({
    id: TABLE,
    name: "Customers",
    fields: [
      { id: "id", name: "ID", type: "string", nullable: false },
      {
        id: "email",
        name: "Email",
        type: "string",
        nullable: true,
        classification: "personal",
      },
      { id: "amount", name: "Amount", type: "decimal", nullable: false },
      { id: "raw", name: "Raw", type: "json", nullable: true },
    ],
  }),
  table({
    id: PREPARED,
    name: "Teams",
    kind: "prepared",
    schemaVersion: 3,
    fields: [{ id: "team", name: "Team", type: "string", nullable: false }],
  }),
];
const models: PublishedModelCatalog["models"] = [
  {
    modelId: MODEL,
    modelName: "Sales",
    measures: [{ id: "revenue", name: "Revenue" }],
    dimensions: [{ id: "country", name: "Country", type: "string" }],
  },
];
const widget = (patch: Partial<RowsWidgetBinding> = {}): RowsWidget => ({
  type: "rows",
  id: "00000000-0000-4000-8000-000000000001",
  x: 0,
  y: 0,
  w: 6,
  h: 4,
  title: null,
  options: {},
  binding: {
    source: { table: { ref: TABLE } },
    columns: [{ id: "id" }, { id: "amount", label: "Total" }],
    sort: { columnId: "amount", direction: "desc" },
    limit: 10,
    exclusions: [],
    ...patch,
  },
});
const render = (
  rows: RowsWidget,
  locale: "en" | "de" = "en",
  extra: Partial<Parameters<typeof RowsFields>[0]> = {},
) =>
  renderI18n(
    <RowsFields
      widget={rows}
      models={models}
      tables={tables}
      filters={[]}
      dispatch={() => {}}
      workspaceId="00000000-0000-4000-8000-0000000000ff"
      versions={[]}
      {...extra}
    />,
    locale,
  );
/** A select's chosen option's text. */
const selected = (html: string, id: string) =>
  new RegExp(
    `id="[^"]*-${id}"[^>]*>.*?<option[^>]*selected=""[^>]*>([^<]*)<`,
  ).exec(html)?.[1];

describe("the rows widget's fields (#948)", () => {
  it("edits columns in order, with headings, the sort and the rows", () => {
    const html = render(widget());
    expect(html).toContain("Column 1");
    expect(html).toContain("Column 2");
    expect(html).toContain('value="Total"');
    expect(html).toContain('placeholder="As the field: ID"');
    // JSON fields are no column; the personal one is marked.
    expect(html).not.toContain(">Raw<");
    expect(html).toContain("Email (personal)");
    expect(selected(html, "sort")).toBe("Total");
    expect(selected(html, "direction")).toBe("Descending");
    expect(html).toMatch(/type="number" min="1" max="50"[^>]*value="10"/);
    expect(html).toContain("Add row filter");
    // A number format per numeric column (#959), over its field's.
    expect(html).toContain("Number format");
    expect(html).toMatch(/<details class="measure-formats"[^>]*>/);
    expect(
      render(
        widget({
          columns: [{ id: "id" }],
          sort: { columnId: "id", direction: "asc" },
        }),
      ),
    ).not.toContain("Number format");
    expect(html).toContain("Shows the table&#x27;s rows.");
    // Nothing personal shown: no confirmation section.
    expect(html).not.toContain("Personal fields");
    // The first column cannot move up, the last not down.
    expect(html).toMatch(/disabled="" aria-label="Move column 1 up"/);
    expect(html).toMatch(/disabled="" aria-label="Move column 2 down"/);
  });

  it("says which personal columns screens show once confirmed", () => {
    const html = render(
      widget({
        columns: [{ id: "email" }, { id: "id" }],
        sort: { columnId: "id", direction: "asc" },
        personalFields: ["email"],
      }),
    );
    expect(html).toContain("Personal fields");
    expect(html).toContain(
      "Shown on TVs and kiosks after your confirmation: Email.",
    );
    const unconfirmed = render(
      widget({
        columns: [{ id: "email" }],
        sort: { columnId: "email", direction: "asc" },
      }),
      "de",
    );
    expect(unconfirmed).toContain(
      "Erst nach deiner Bestätigung auf TVs und Kiosken sichtbar: Email.",
    );
    expect(unconfirmed).toContain("Personenbezogene Felder erlauben");
  });

  it("labels a model's rows as distinct combinations", () => {
    const html = render(
      widget({
        source: { modelId: MODEL },
        columns: [{ id: "country" }],
        sort: { columnId: "country", direction: "asc" },
      }),
    );
    expect(html).toContain(
      "Shows distinct combinations of the chosen columns, not individual rows.",
    );
    // A model's dimensions may read personal fields: the confirmation is
    // offered there.
    expect(html).toContain("Allow personal fields…");
  });

  it("follows a preparation's latest version or a pinned one, and says it shows combinations", () => {
    const html = render(
      widget({
        source: { table: { ref: PREPARED } },
        columns: [{ id: "team" }],
        sort: { columnId: "team", direction: "asc" },
      }),
      "de",
    );
    expect(html).toContain("Version");
    expect(html).toContain("Neueste veröffentlichte");
    expect(html).toContain(
      "Zeigt unterschiedliche Kombinationen der gewählten Spalten",
    );
  });

  it("keeps a column whose field is gone, to be changed", () => {
    expect(
      render(
        widget({
          columns: [{ id: "gone" }],
          sort: { columnId: "gone", direction: "asc" },
        }),
      ),
    ).toContain("gone (not in the source)");
  });

  it("shows an applied row filter in the condition builder", () => {
    const html = render(
      widget({
        filter: {
          kind: "call",
          fn: "gt",
          args: [
            { kind: "field", fieldId: "amount" },
            { kind: "literal", type: "decimal", value: "5" },
          ],
        },
      }),
    );
    expect(html).toContain("Row filter");
    expect(html).toContain("Remove row filter");
    expect(html).not.toContain("Add row filter");
  });
});

describe("review of #1021", () => {
  it("offers the confirmation when a read refuses a column that became personal, naming it", () => {
    const html = render(widget(), "en", {
      preview: {
        widgetId: "00000000-0000-4000-8000-000000000001",
        status: "outage",
        columns: [],
        rows: [],
        totalRows: 0,
        distinct: true,
        error: "rows_personal_field_unconfirmed",
        personalColumns: ["amount"],
        personalFieldIds: ["amount"],
        exclusions: [],
      },
    });
    expect(html).toContain("Personal fields");
    // Named by its heading.
    expect(html).toContain(
      "Shown on TVs and kiosks only after your confirmation: Total.",
    );
    expect(html).toContain("Allow personal fields…");
  });

  it("lists sources without a usable column, disabled, and says why", () => {
    const html = render(widget(), "en", {
      tables: [
        ...tables,
        table({
          id: "00000000-0000-4000-8000-0000000000ab",
          name: "Raw events",
          fields: [{ id: "raw", name: "Raw", type: "json", nullable: true }],
        }),
      ],
      models: [
        ...models,
        {
          modelId: "00000000-0000-4000-8000-000000000011",
          modelName: "Totals",
          measures: [{ id: "n", name: "N" }],
          dimensions: [],
        },
      ],
    });
    expect(html).toMatch(
      /<option[^>]*disabled=""[^>]*>Raw events \(no columns to show\)<\/option>/,
    );
    expect(html).toMatch(
      /<option[^>]*disabled=""[^>]*>Totals \(no columns to show\)<\/option>/,
    );
    expect(html).toContain("Sources without a field a column can show");
    expect(
      render(widget(), "de", {
        models: [
          ...models,
          {
            modelId: "00000000-0000-4000-8000-000000000011",
            modelName: "Totals",
            measures: [{ id: "n", name: "N" }],
            dimensions: [],
          },
        ],
      }),
    ).toContain("Totals (keine Spalten zum Zeigen)");
  });

  it("names a model column whose classification is unknown", () => {
    const html = render(
      widget({
        source: { modelId: MODEL },
        columns: [{ id: "country" }],
        sort: { columnId: "country", direction: "asc" },
      }),
    );
    expect(html).toContain(
      "Shown on TVs and kiosks only after your confirmation: Country.",
    );
  });
});

describe("the personal-field confirmation (owner decision on #948)", () => {
  it("names the personal columns and says where they show", () => {
    const en = personalQuestion(["Email", "Phone"], "en");
    expect(en.title).toBe("Show personal fields on screens?");
    expect(en.text).toContain("Email and Phone are classified personal.");
    expect(en.text).toContain("Every TV and kiosk");
    expect(en.confirm).toBe("Show on screens");
    const de = personalQuestion(["Email"], "de");
    expect(de.text).toContain("Email ist als personenbezogen eingestuft.");
    expect(de.text).toContain("Jeder TV und Kiosk");
    // Without known names (a model's label field): the general warning.
    expect(personalQuestion([], "en").text).toContain(
      "may read fields classified personal",
    );
  });

  it("asks in the app's dialog", async () => {
    const view = await mountI18n(
      <ConfirmDialog
        question={personalQuestion(["Email"], "en")}
        onConfirm={() => {}}
        onCancel={() => {}}
      />,
    );
    // In a portal: the open dialog is in the document.
    const dialog = document.querySelector('[data-slot="modal"]')!;
    expect(dialog.textContent).toContain("Show personal fields on screens?");
    expect(dialog.textContent).toContain("Email is classified personal.");
    await view.unmount();
  });
});

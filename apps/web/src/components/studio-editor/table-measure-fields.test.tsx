import { describe, expect, it } from "vitest";
import type { PublishedModelCatalog } from "@netrics/contracts";
import type {
  DashboardDataFilter,
  TableMeasureWidgetBinding,
} from "@netrics/domain";
import { renderI18n } from "@/lib/i18n/test-render";
import type { BindableTable, TableMeasureWidget } from "@/lib/studio-tables";
import { MeasureFields, type ModelMeasureWidget } from "./measure-fields";
import {
  TableFilterMappings,
  TableMeasureFields,
  TableVersionField,
} from "./table-measure-fields";

const DATASET = "00000000-0000-4000-8000-0000000000aa";
const CONNECTION = "00000000-0000-4000-8000-0000000000cc";
const PREPARED = "prepared:00000000-0000-4000-8000-0000000000dd:kept";
const table = (
  overrides: Partial<BindableTable> & Pick<BindableTable, "id" | "name">,
): BindableTable => ({
  kind: "manual",
  fields: [],
  generationId: null,
  rowCount: 1,
  schemaVersion: 1,
  aggregated: false,
  expiresAt: null,
  connectionId: null,
  ...overrides,
});
const tables: BindableTable[] = [
  table({
    id: DATASET,
    name: "Orders",
    kind: "source",
    connectionId: CONNECTION,
    reportingFieldId: "ordered_on",
    fields: [
      { id: "id", name: "ID", type: "string", nullable: false },
      { id: "amount", name: "Amount", type: "number", nullable: false },
      { id: "ordered_on", name: "Ordered on", type: "date", nullable: false },
      { id: "country", name: "Country", type: "string", nullable: true },
      { id: "raw", name: "Raw", type: "json", nullable: true },
    ],
  }),
  table({
    id: "00000000-0000-4000-8000-0000000000ab",
    name: "Events",
    kind: "source",
    connectionId: CONNECTION,
    rowLimitExceeded: true,
  }),
  table({
    id: "00000000-0000-4000-8000-0000000000ac",
    name: "Targets",
    fields: [{ id: "goal", name: "Goal", type: "integer", nullable: false }],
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
    modelId: "00000000-0000-4000-8000-000000000010",
    modelName: "Sales",
    measures: [{ id: "revenue", name: "Revenue" }],
    dimensions: [{ id: "day", name: "Day", type: "date" }],
  },
];
const connections = {
  [CONNECTION]: {
    name: "Shop EU",
    state: {} as never,
    connector: {
      name: "Shopify",
      brandColor: "#95bf47",
      logo: '<svg xmlns="http://www.w3.org/2000/svg"/>',
    },
  },
};
const widget = (
  binding: Partial<TableMeasureWidgetBinding> = {},
  view: "value" | "table" | "bar" | "line" = "value",
): TableMeasureWidget => ({
  type: "measure",
  id: "00000000-0000-4000-8000-000000000020",
  x: 0,
  y: 0,
  w: 6,
  h: 3,
  title: null,
  binding: {
    table: { ref: DATASET },
    values: [{ op: "sum", fieldId: "amount" }],
    groupBy: [],
    exclusions: [],
    ...binding,
  },
  options: { view, limit: 20 },
});
const render = (
  entry: TableMeasureWidget,
  locale: "en" | "de" = "en",
  filters: DashboardDataFilter[] = [],
) =>
  renderI18n(
    <TableMeasureFields
      widget={entry}
      models={models}
      tables={tables}
      connections={connections}
      filters={filters}
      dispatch={() => {}}
      workspaceId="workspace"
      versions={[
        { version: 3, createdAt: "2026-12-02T10:00:00.000Z", active: true },
        {
          version: 1,
          createdAt: "2026-11-20T10:00:00.000Z",
          active: false,
          // Version 1's output had an amount the latest one lacks.
          outputs: {
            kept: [
              { id: "team", name: "Team", type: "string", nullable: false },
              { id: "amount", name: "Amount", type: "number", nullable: false },
            ],
          },
        },
      ]}
    />,
    locale,
  );
/** A select's markup by its label. */
const select = (html: string, label: string) => {
  const id = html.match(
    new RegExp(`<label for="([^"]+)">${label}</label>`),
  )?.[1];
  return id
    ? (html.match(new RegExp(`<select id="${id}"[^>]*>.*?</select>`))?.[0] ??
        "")
    : "";
};
const options = (markup: string) =>
  [...markup.matchAll(/<option[^>]*>([^<]*)<\/option>/g)].map(
    (match) => match[1],
  );

describe("the widget source picker (#947)", () => {
  it("lists tables next to models, grouped, with connection names", () => {
    const html = render(widget());
    const picker = select(html, "Data source");
    expect(picker).toContain('<optgroup label="Published models">');
    expect(picker).toContain('<optgroup label="Connector data">');
    expect(picker).toContain('<optgroup label="Manual tables">');
    expect(picker).toContain('<optgroup label="Preparations">');
    expect(options(picker)).toEqual([
      "Sales",
      "Events · Shop EU (too many rows)",
      "Orders · Shop EU",
      "Targets",
      "Teams",
    ]);
    // The bound table is chosen; refs are matched case-insensitively.
    expect(picker).toContain(
      `<option value="table:${DATASET}" selected="">Orders · Shop EU</option>`,
    );
    expect(
      select(
        render(widget({ table: { ref: DATASET.toUpperCase() } })),
        "Data source",
      ),
    ).toContain(`<option value="table:${DATASET}" selected="">`);
  });

  it("lists a table over the row budget disabled, and says why", () => {
    const html = render(widget());
    expect(select(html, "Data source")).toMatch(
      /<option value="table:[^"]*ab" disabled="">Events · Shop EU \(too many rows\)<\/option>/,
    );
    expect(html).toContain(
      "Tables with more rows than a query may read cannot be shown directly. Prepare a smaller table first.",
    );
    expect(render(widget(), "de")).toContain(
      "Events · Shop EU (zu viele Zeilen)",
    );
  });

  it("shows the connection with its connector's logo", () => {
    const html = render(widget());
    expect(html).toContain("connector-icon--logo");
    expect(html).toContain("Connection: Shop EU.");
    expect(
      render(
        widget({ table: { ref: tables[2]!.id }, values: [{ op: "count" }] }),
      ),
    ).toContain("Manual table.");
  });

  it("offers tables in a model-bound widget's picker too", () => {
    const html = renderI18n(
      <MeasureFields
        widget={
          {
            ...widget(),
            binding: {
              modelId: models[0]!.modelId,
              measureIds: ["revenue"],
              groupBy: [],
              exclusions: [],
            },
          } as ModelMeasureWidget
        }
        models={models}
        tables={tables}
        connections={connections}
        filters={[]}
        dispatch={() => {}}
        workspaceId="workspace"
      />,
    );
    const picker = select(html, "Data source");
    expect(picker).toContain(
      `<option value="model:${models[0]!.modelId}" selected="">Sales</option>`,
    );
    expect(options(picker)).toContain("Orders · Shop EU");
  });

  it("keeps an unavailable table visible", () => {
    expect(
      options(
        select(
          render(widget({ table: { ref: "prepared:gone:out" } })),
          "Data source",
        ),
      )[0],
    ).toBe("Table unavailable");
  });
});

describe("a table's values (#947)", () => {
  it("offers the aggregations the field's type allows", () => {
    const number = render(widget());
    expect(options(select(number, "Aggregation"))).toEqual([
      "Sum",
      "Average",
      "Minimum",
      "Maximum",
      "Count",
      "Distinct count",
    ]);
    const text = render(
      widget({ values: [{ op: "count", fieldId: "country" }] }),
    );
    expect(options(select(text, "Aggregation"))).toEqual([
      "Minimum",
      "Maximum",
      "Count",
      "Distinct count",
    ]);
    const date = render(
      widget({ values: [{ op: "max", fieldId: "ordered_on" }] }),
    );
    expect(options(select(date, "Aggregation"))).not.toContain("Sum");
    expect(options(select(date, "Aggregation"))).toContain("Maximum");
    // Without a field, rows are counted.
    const rows = render(widget({ values: [{ op: "count" }] }));
    expect(options(select(rows, "Aggregation"))).toEqual(["Count"]);
    expect(select(rows, "Field")).toContain(
      '<option value="" selected="">Rows</option>',
    );
    expect(options(select(render(widget(), "de"), "Berechnung"))).toEqual([
      "Summe",
      "Durchschnitt",
      "Minimum",
      "Maximum",
      "Anzahl",
      "Anzahl verschiedener Werte",
    ]);
  });

  it("adds values in a table only, and removes all but the last", () => {
    expect(render(widget())).not.toContain("Add value");
    const two = render(
      widget(
        { values: [{ op: "sum", fieldId: "amount" }, { op: "count" }] },
        "table",
      ),
    );
    expect(two).toContain("Add value");
    expect(two).toContain("Remove value 1");
    expect(two).toContain("Remove value 2");
    expect(render(widget({}, "table"))).not.toContain("Remove value 1");
  });

  it("groups by fields with a time grain on dates", () => {
    const html = render(
      widget(
        { groupBy: ["ordered_on"], groupByGrain: { ordered_on: "month" } },
        "bar",
      ),
    );
    expect(html).toMatch(
      /<input type="radio"[^>]*checked=""[^>]*\/>Ordered on/,
    );
    expect(html).toContain('aria-label="Ordered on: one group per"');
    expect(html).toContain('<option value="month" selected="">Month</option>');
  });

  it("reads its period from the reporting date unless it names another", () => {
    const html = render(widget());
    expect(options(select(html, "Date for the period"))).toEqual([
      "Reporting date: Ordered on",
      "Ordered on",
    ]);
    // A table without a reporting date needs one for its period.
    const manual = renderI18n(
      <TableMeasureFields
        widget={{
          ...widget({
            table: { ref: tables[2]!.id },
            values: [{ op: "sum", fieldId: "goal" }],
          }),
          options: { view: "value", limit: 20, period: "this_month" },
        }}
        models={models}
        tables={tables}
        filters={[]}
        dispatch={() => {}}
        workspaceId="workspace"
      />,
    );
    expect(options(select(manual, "Date for the period"))).toEqual([
      "No date field",
    ]);
    expect(manual).toContain(
      "Choose a date field: this table declares no reporting date for the period to read.",
    );
  });
});

describe("a preparation's version (#947)", () => {
  it("follows the latest published version unless one is pinned", () => {
    const latest = render(
      widget({ table: { ref: PREPARED }, values: [{ op: "count" }] }),
    );
    const version = select(latest, "Version");
    expect(options(version)).toEqual([
      "Follow latest published (now version 3)",
      "Version 3, published Dec 2, 2026",
      "Version 1, published Nov 20, 2026",
    ]);
    expect(version).toContain('<option value="" selected="">');
    const pinned = render(
      widget({
        table: { ref: PREPARED, version: 1 },
        values: [{ op: "count" }],
      }),
      "de",
    );
    expect(select(pinned, "Version")).toContain(
      '<option value="1" selected="">Version 1, veröffentlicht am 20.11.2026</option>',
    );
    // Other tables have no versions.
    expect(render(widget())).not.toContain(">Version<");
  });

  it("keeps a pinned version that is not listed", () => {
    const html = renderI18n(
      <TableVersionField
        id="v"
        output="kept"
        latest={3}
        pinned={2}
        versions={null}
        onChange={() => {}}
      />,
    );
    expect(options(html)).toEqual([
      "Follow latest published (now version 3)",
      "Version 2",
    ]);
    expect(html).toContain('<option value="2" selected="">');
  });
});

describe("shared filters on a table (#947, ADR 0032 §4)", () => {
  const filters: DashboardDataFilter[] = [
    {
      id: "country",
      name: "Country",
      type: "string",
      mode: "values",
      mappings: [{ table: DATASET.toUpperCase(), fieldId: "country" }],
      defaultValue: null,
    },
    {
      id: "day",
      name: "Day",
      type: "date",
      mode: "range",
      mappings: [],
      defaultValue: null,
    },
  ];
  it("shows each filter's field, of its type, and flags unmapped ones", () => {
    const html = renderI18n(
      <TableFilterMappings
        id="m"
        table={tables[0]!}
        filters={filters}
        exclusions={[]}
        onChange={() => {}}
      />,
    );
    const country = select(html, "Country");
    expect(options(country)).toEqual(["Not mapped", "ID", "Country"]);
    expect(country).toContain('<option value="country" selected="">');
    expect(country).not.toContain("aria-invalid");
    const day = select(html, "Day");
    expect(options(day)).toEqual(["Not mapped", "Ordered on"]);
    expect(day).toContain('aria-invalid="true"');
    // An exclusion is the other answer.
    expect(
      select(
        renderI18n(
          <TableFilterMappings
            id="m"
            table={tables[0]!}
            filters={filters}
            exclusions={[{ filterId: "day" }]}
            onChange={() => {}}
          />,
        ),
        "Day",
      ),
    ).not.toContain("aria-invalid");
  });

  it("is part of the table fields, in both languages", () => {
    expect(render(widget(), "en", filters)).toContain(
      "Shared filters on this table",
    );
    expect(render(widget(), "de", filters)).toContain(
      "Gemeinsame Filter auf dieser Tabelle",
    );
    expect(render(widget(), "en", [])).not.toContain(
      "Shared filters on this table",
    );
  });
});

describe("review of #1014", () => {
  it("offers a pinned version's own fields, not the latest output's", () => {
    const latest = render(
      widget({ table: { ref: PREPARED }, values: [{ op: "count" }] }),
    );
    expect(options(select(latest, "Field"))).toEqual(["Rows", "Team"]);
    // Text offers a minimum and maximum too, not only a count (#1019 review).
    expect(select(latest, "Field")).toContain(
      '<optgroup label="Other fields">',
    );
    const pinned = render(
      widget({
        table: { ref: PREPARED, version: 1 },
        values: [{ op: "sum", fieldId: "amount" }],
      }),
    );
    // Numbers first (#959).
    expect(options(select(pinned, "Field"))).toEqual([
      "Rows",
      "Amount",
      "Team",
    ]);
    expect(select(pinned, "Field")).toContain(
      '<option value="amount" selected="">Amount</option>',
    );
    // Grouping offers it too.
    expect(pinned).toMatch(/<input type="checkbox"[^>]*\/>Amount/);
  });

  it("offers JSON fields, which only count", () => {
    const html = render(widget({ values: [{ op: "count", fieldId: "raw" }] }));
    expect(options(select(html, "Field"))).toContain("Raw");
    expect(options(select(html, "Aggregation"))).toEqual(["Count"]);
  });

  it("keeps a grouped field the table lost, to be removed", () => {
    const html = render(widget({ groupBy: ["gone"] }, "table"));
    expect(html).toMatch(
      /<input type="checkbox"[^>]*checked=""[^>]*\/>gone \(not in the table\)/,
    );
    expect(render(widget({ groupBy: ["gone"] }, "table"), "de")).toContain(
      "gone (nicht in der Tabelle)",
    );
  });

  it("loads older versions of a preparation on request", () => {
    const html = renderI18n(
      <TableVersionField
        id="v"
        output="kept"
        latest={30}
        pinned={undefined}
        versions={[]}
        hasMore
        onLoadMore={() => {}}
        onChange={() => {}}
      />,
    );
    expect(html).toContain(">Load older versions</button>");
    expect(
      renderI18n(
        <TableVersionField
          id="v"
          output="kept"
          latest={30}
          pinned={undefined}
          versions={[]}
          onChange={() => {}}
        />,
      ),
    ).not.toContain("Load older versions");
  });

  it("shows a mapped field the table lost, so the mapping can be removed", () => {
    const html = renderI18n(
      <TableFilterMappings
        id="m"
        table={tables[0]!}
        filters={[
          {
            id: "region",
            name: "Region",
            type: "string",
            mode: "values",
            mappings: [{ table: DATASET, fieldId: "region" }],
            defaultValue: null,
          },
        ]}
        exclusions={[]}
        onChange={() => {}}
      />,
    );
    expect(select(html, "Region")).toContain(
      '<option value="region" selected="">region (not in the table)</option>',
    );
  });
});

describe("review 2 of #1014", () => {
  const GONE = "prepared:00000000-0000-4000-8000-0000000000dd:gone";
  const version = (n: number, outputs: Record<string, string[]>) => ({
    version: n,
    createdAt: "2026-11-20T10:00:00.000Z",
    active: false,
    outputs: Object.fromEntries(
      Object.entries(outputs).map(([output, ids]) => [
        output,
        ids.map((field) => ({
          id: field,
          name: field.toUpperCase(),
          type: "number" as const,
          nullable: false,
        })),
      ]),
    ),
  });
  const pinnedTo = (
    ref: string,
    pinned: number,
    versions: ReturnType<typeof version>[],
    locale: "en" | "de" = "en",
  ) =>
    renderI18n(
      <TableMeasureFields
        widget={widget({
          table: { ref, version: pinned },
          values: [{ op: "count" }],
        })}
        models={models}
        tables={tables}
        filters={[]}
        dispatch={() => {}}
        workspaceId="workspace"
        versions={versions}
      />,
      locale,
    );

  it("keeps a pinned output a later version removed editable", () => {
    // Version 2 removed the output: the catalogue lists it nowhere.
    const html = pinnedTo(GONE, 1, [
      version(2, { kept: ["team"] }),
      version(1, { gone: ["amount"], kept: ["team"] }),
    ]);
    expect(options(select(html, "Field"))).toEqual(["Rows", "AMOUNT"]);
    const picker = select(html, "Version");
    expect(options(picker)).toEqual([
      "Follow latest published (the latest version no longer has this table)",
      "Version 1, published Nov 20, 2026",
    ]);
    expect(picker).toMatch(/<option value="" disabled="">/);
  });

  it("never falls back to the latest fields for an unresolved pin", () => {
    // Version 5 is not among the published ones.
    const html = pinnedTo(PREPARED, 5, [version(3, { kept: ["team"] })]);
    expect(html).toContain(
      "The fields of version 5 could not be loaded. Try again, or choose another version.",
    );
    expect(html).toContain(">Try again</button>");
    expect(select(html, "Field")).toBe("");
    expect(html).not.toContain("Group by");
    expect(
      pinnedTo(PREPARED, 5, [version(3, { kept: ["team"] })], "de"),
    ).toContain("Die Felder von Version 5 konnten nicht geladen werden.");
  });

  it("offers only versions with the output, and marks a saved one without it", () => {
    const versions = [
      version(4, { other: ["x"] }),
      version(3, { kept: ["team"], other: ["x"] }),
      version(2, { kept: ["team"] }),
    ];
    const html = renderI18n(
      <TableVersionField
        id="v"
        output="kept"
        latest={3}
        pinned={undefined}
        versions={versions}
        onChange={() => {}}
      />,
    );
    expect(options(html)).toEqual([
      "Follow latest published (now version 3)",
      "Version 3, published Nov 20, 2026",
      "Version 2, published Nov 20, 2026",
    ]);
    const invalid = renderI18n(
      <TableVersionField
        id="v"
        output="kept"
        latest={3}
        pinned={4}
        versions={versions}
        onChange={() => {}}
      />,
    );
    expect(invalid).toContain('aria-invalid="true"');
    expect(invalid).toContain(
      '<option value="4" selected="">Version 4 (does not have this table)</option>',
    );
  });

  it("offers a line chart only for a table with a date or timestamp", () => {
    // Targets has no date.
    const html = render(
      widget({
        table: { ref: tables[2]!.id },
        values: [{ op: "sum", fieldId: "goal" }],
      }),
    );
    expect(select(html, "Show as")).toContain(
      '<option value="line" disabled="">Line chart</option>',
    );
    expect(select(render(widget()), "Show as")).toContain(
      '<option value="line">Line chart</option>',
    );
  });
});

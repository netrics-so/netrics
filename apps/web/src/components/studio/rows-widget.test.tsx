import { describe, expect, it } from "vitest";

import type { DeviceWidget, RowsWidgetData } from "@netrics/contracts";
import type { DataType } from "@netrics/domain";

import { renderI18n } from "@/lib/i18n/test-render";

import { failedRows } from "./dashboard-data-provider";
import { DeviceWidgetView } from "./device-widget";
import { RowsWidgetView, type RowsViewData } from "./rows-widget";

// The rows widget on the web (#948, R2): the Studio canvas, the dashboard
// page, the kiosk and the scroll view draw the same view.

const ID = "00000000-0000-4000-8000-000000000001";
const cell = (value: unknown, type: DataType, extra: object = {}) => ({
  value,
  type,
  status: value === null ? ("missing" as const) : ("ok" as const),
  ...extra,
});
const DATA: RowsViewData = {
  status: "ok",
  columns: [
    { id: "name", name: "Customer", type: "string", format: null },
    { id: "amount", name: "Amount", type: "decimal", format: null },
    { id: "paid", name: "Paid", type: "boolean", format: null },
  ],
  rows: [
    {
      cells: {
        name: cell("Ada", "string"),
        amount: cell("12.5", "decimal", { unit: "currency", currency: "EUR" }),
        paid: cell(true, "boolean"),
      },
    },
    {
      cells: {
        name: cell(null, "string"),
        amount: cell("7", "decimal", { unit: "currency", currency: "USD" }),
        paid: cell(false, "boolean"),
      },
    },
  ],
  totalRows: 2,
  distinct: false,
  error: null,
  exclusions: [],
};

const render = (
  data: RowsViewData | null,
  extra: Partial<Parameters<typeof RowsWidgetView>[0]> = {},
  locale: "en" | "de" = "en",
) =>
  renderI18n(
    <RowsWidgetView label="Customers" data={data} {...extra} />,
    locale,
  );
/** The text of every body cell, row by row. */
const bodyCells = (html: string) =>
  [...html.matchAll(/<tr data-rise="\d+">(.*?)<\/tr>/g)].map((row) =>
    [...row[1]!.matchAll(/<td[^>]*>(.*?)<\/td>/g)].map((match) => match[1]),
  );

describe("the rows widget's view (#948)", () => {
  it("draws a head and the rows, each cell formatted by its type", () => {
    const html = render(DATA);
    expect(html).toContain('<h3 class="sw-measure-title">Customers</h3>');
    expect(html).toMatch(/<th scope="col"[^>]*>Customer<\/th>/);
    const rows = bodyCells(html);
    expect(rows).toHaveLength(2);
    // An amount in its own currency, a yes/no in words (as a measure
    // table's), a missing value.
    expect(rows[0]).toEqual(["Ada", "12.50 EUR", "True"]);
    expect(rows[1]![1]).toBe("7.00 USD");
    expect(rows[1]![2]).toBe("False");
    expect(rows[1]![0]).toBe("—");
    // Numbers align to the end, text does not.
    expect(html).toMatch(/<td class="sw-rows-number"[^>]*>12.50 EUR<\/td>/);
    expect(html).toMatch(/<td(?: title="Ada")?>Ada<\/td>/);
  });

  it("formats in the screen's language", () => {
    const rows = bodyCells(render(DATA, {}, "de"));
    expect(rows[0]).toEqual(["Ada", "12,50 EUR", "Wahr"]);
  });

  it("uses a column's format", () => {
    const html = render({
      ...DATA,
      columns: [
        DATA.columns[0]!,
        {
          ...DATA.columns[1]!,
          format: { kind: "number", decimals: 0 },
        },
        DATA.columns[2]!,
      ],
    });
    expect(bodyCells(html)[0]![1]).not.toContain(".50");
  });

  it("fits the rows to its tile, says N of M and keeps every text in a tooltip when cut", () => {
    const many: RowsViewData = {
      ...DATA,
      rows: Array.from({ length: 10 }, (_, index) => ({
        cells: {
          name: cell(
            index === 0
              ? "A customer name far too long for this narrow column, cut with an ellipsis"
              : `Customer ${index}`,
            "string",
          ),
          amount: cell(String(index), "decimal"),
          paid: cell(true, "boolean"),
        },
      })),
      totalRows: 40,
    };
    // 4 × 3 at 16:9: two rows and the "N of M" line.
    const small = render(many, {
      placement: { x: 0, y: 0, w: 4, h: 3 },
      showHeader: true,
    });
    expect(bodyCells(small)).toHaveLength(2);
    expect(small).toContain("2 of 40 rows");
    expect(small).toContain(
      'title="A customer name far too long for this narrow column, cut with an ellipsis"',
    );
    // A short text that fits has no tooltip.
    expect(small).not.toContain('title="True"');
    // Column widths come from the domain: as many as the columns.
    expect(small.match(/<col /g)).toHaveLength(3);
    // Off a slide (scroll cards): every row received, and the line.
    const card = render(many);
    expect(bodyCells(card)).toHaveLength(10);
    expect(card).toContain("10 of 40 rows");
    // Distinct combinations are counted as such, and the line says it.
    const combinations = render(
      { ...many, distinct: true },
      { placement: { x: 0, y: 0, w: 4, h: 3 }, showHeader: true },
    );
    expect(combinations).toContain("2 of 40 combinations");
    expect(combinations).not.toContain("sw-rows-distinct");
    expect(render({ ...many, distinct: true }, {}, "de")).toContain(
      "10 von 40 Kombinationen",
    );
  });

  it("says when the rows are distinct combinations, all of them shown", () => {
    const placement = { x: 0, y: 0, w: 6, h: 4 };
    const note = (html: string) =>
      /<p class="sw-measure-scope sw-rows-distinct">(.*?)<\/p>/.exec(html)?.[1];
    expect(note(render({ ...DATA, distinct: true }, { placement }))).toBe(
      "Distinct combinations",
    );
    expect(note(render({ ...DATA, distinct: true }, { placement }, "de"))).toBe(
      "Unterschiedliche Kombinationen",
    );
    expect(note(render(DATA, { placement }))).toBeUndefined();
  });

  it("shows the error state for a failed read, worded for its audience", () => {
    const failed: RowsViewData = {
      ...DATA,
      status: "outage",
      error: "rows_personal_field_unconfirmed",
      rows: [],
    };
    const editor = render(failed);
    expect(editor).toContain("This widget shows personal fields.");
    expect(editor).not.toContain("<table");
    expect(render(failed, { audience: "viewer" })).toContain(
      "Data not available",
    );
    // A screen's payload says only the status.
    expect(
      render({ ...DATA, status: "outage", rows: [] }, { audience: "viewer" }),
    ).toContain("Data not available");
    expect(
      render({ ...failed, error: "table_field_changed" }, {}, "de"),
    ).not.toContain("<table");
  });

  it("shows no rows, loading and stale states", () => {
    expect(render({ ...DATA, rows: [], totalRows: 0 })).toContain(
      "No rows match.",
    );
    expect(
      render({ ...DATA, rows: [], totalRows: 0 }, { audience: "viewer" }),
    ).toContain("No data yet");
    expect(render(null, { loading: true })).toContain("Loading");
    const stale = render({ ...DATA, status: "stale" });
    expect(stale).toContain("sw-rows sw-stale");
    expect(bodyCells(stale)).toHaveLength(2);
  });

  it("names a source in trouble, and the filters that do not apply", () => {
    const html = render(
      {
        ...DATA,
        sourceHealth: [
          {
            connectionId: "00000000-0000-4000-8000-000000000031",
            name: "Shop",
            status: "needs_reauthorization",
            lastSuccessAt: null,
          },
        ],
        exclusions: [{ filterId: "team", reason: "All teams" }],
      },
      { workspaceId: ID },
    );
    expect(html).toContain("Reconnect Shop to resume imports.");
    expect(html).toContain(
      `/workspaces/${ID}/connections/00000000-0000-4000-8000-000000000031`,
    );
    expect(html).toContain("All teams");
  });

  it("shows its freshness line", () => {
    const html = render({
      ...DATA,
      freshness: {
        kind: "periodic",
        stream: "Customers",
        fetchedAt: new Date(Date.now() - 600_000).toISOString(),
        dataThrough: "2026-11-15",
      },
    });
    expect(html).toContain("sw-measure-freshness");
  });

  it("draws a screen's payload as the dashboard does", () => {
    const widget = {
      type: "rows",
      id: ID,
      x: 0,
      y: 0,
      w: 6,
      h: 4,
      label: "Customers",
      options: {},
      data: {
        status: DATA.status,
        sourceHealth: [],
        columns: DATA.columns,
        rows: DATA.rows,
        totalRows: 2,
        distinct: true,
      },
    } as unknown as DeviceWidget & {
      x: number;
      y: number;
      w: number;
      h: number;
    };
    const html = renderI18n(
      <DeviceWidgetView
        widget={widget}
        env={{
          timeZone: "UTC",
          fontScale: 1,
          showHeader: true,
          images: new Map(),
        }}
      />,
    );
    expect(bodyCells(html)).toHaveLength(2);
    expect(html).toContain("Distinct combinations");
  });
});

describe("distinct combinations at the fit's edge (review of #1021)", () => {
  it("keeps saying combinations when the note would cut a row", () => {
    // 4 × 3: two rows fit, but not with the note; one row and the count
    // line say they are combinations.
    const html = render(
      {
        ...DATA,
        distinct: true,
        // A one-line freshness line under the rows.
        freshness: {
          kind: "periodic",
          stream: "Customers",
          fetchedAt: new Date(Date.now() - 600_000).toISOString(),
          dataThrough: "2026-11-15",
        },
      },
      { placement: { x: 0, y: 0, w: 4, h: 3 }, showHeader: true },
    );
    expect(bodyCells(html)).toHaveLength(1);
    expect(html).toContain("1 of 2 combinations");
    expect(html).not.toContain("sw-rows-distinct");
  });
});

describe("rows after a failed load (#948)", () => {
  const widget = {
    id: ID,
    binding: {
      source: { table: { ref: ID } },
      columns: [{ id: "name" }],
      sort: { columnId: "name", direction: "asc" as const },
      limit: 10,
      exclusions: [],
    },
  };
  const last: RowsWidgetData = {
    ...DATA,
    widgetId: ID,
    error: null,
    exclusions: [],
  } as RowsWidgetData;

  it("shows the error state, or on a wall screen its last rows as stale", () => {
    expect(
      failedRows([widget], new Map([[ID, last]]), false).get(ID),
    ).toMatchObject({
      status: "outage",
      rows: [],
      error: "data_storage_failed",
    });
    expect(
      failedRows([widget], new Map([[ID, last]]), true).get(ID),
    ).toMatchObject({ status: "stale", rows: DATA.rows });
    // A last read that failed is no last good one.
    expect(
      failedRows(
        [widget],
        new Map([[ID, { ...last, status: "outage", error: "x" }]]),
        true,
      ).get(ID),
    ).toMatchObject({ status: "outage", error: "data_storage_failed" });
  });
});

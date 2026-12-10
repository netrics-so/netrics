import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  dashboardDataResponseSchema,
  dashboardResponseSchema,
  dataSourcesResponseSchema,
  deviceDashboardV3ResponseSchema,
  preparationPreviewResponseSchema,
  publishedModelCatalogSchema,
} from "@netrics/contracts";

import { withWorkspace } from "@netrics/database";

import { DATA_EXECUTION_VERSION } from "@netrics/domain";
import { readCompareMeasure } from "./dashboards/compare-measure.js";
import { preparedInputKey } from "./data/service.js";
import {
  createItemsFixture,
  FIXTURE_RETENTION_DAYS,
  ITEMS_NOW,
  type ItemsFixture,
} from "./test-items.js";

// Field formats stored and used (#959, ADR 0032 §8): a manual table's field
// formats, the catalogue's type and format per measure and dimension, a
// widget's override, each cell's resolved format with the legacy fields
// older screens read, a preparation's format step, and live screens woken
// by a changed schema.

let f: ItemsFixture;
let salesId: string;
let generationId: string;
let dashboardId: string;
let screen: { token: string; deviceId: string };

const field = (id: string, type: string, extra: object = {}) => ({
  id,
  name: id[0]!.toUpperCase() + id.slice(1),
  type,
  nullable: id !== "id",
  classification: "internal",
  ...extra,
});
const sales = (version: number, formats: boolean) => ({
  key: "sales",
  name: "Sales",
  version,
  mode: "snapshot",
  grain: "one sale",
  retentionDays: FIXTURE_RETENTION_DAYS,
  keyFields: ["id"],
  fields: [
    field("id", "string"),
    field("region", "string"),
    field("currency", "string", { nullable: false }),
    field("amount", "decimal", {
      unit: "currency",
      currencyField: "currency",
      ...(formats ? { format: { kind: "currency", decimals: 0 } } : {}),
    }),
    field("fee", "decimal", {
      ...(formats ? { format: { kind: "currency", currency: "EUR" } } : {}),
    }),
    field("share", "number", {
      ...(formats ? { format: { kind: "percent", base: "points" } } : {}),
    }),
  ],
});
const RECORDS = [
  {
    id: "a",
    region: "north",
    currency: "EUR",
    amount: "120.40",
    fee: "1.5",
    share: 12.5,
  },
  {
    id: "b",
    region: "north",
    currency: "EUR",
    amount: "80.10",
    fee: "2.25",
    share: 37.5,
  },
  {
    id: "c",
    region: "south",
    currency: "EUR",
    amount: "10.00",
    fee: "0.5",
    share: 50,
  },
].map((values) => ({ values }));

/**
 * The sales table with its formats (version 2), saved once: every test that
 * needs formatted data asks for it, so each also runs alone (`-t`).
 */
let formatted: Promise<void> | undefined;
const withFormats = () => (formatted ??= saveSales(2, true));

async function saveSales(version: number, formats: boolean) {
  const saved = await f.call(
    salesId ? "PUT" : "POST",
    salesId ? `/data/manual/${salesId}` : "/data/manual",
    {
      ...(salesId ? { generationId } : {}),
      definition: sales(version, formats),
      records: RECORDS,
    },
  );
  expect(saved.statusCode, saved.body).toBe(200);
  salesId = saved.json().datasetId as string;
  generationId = saved.json().generationId as string;
}

const tableWidget = (options: object = {}) => ({
  type: "measure",
  x: 0,
  y: 0,
  w: 6,
  h: 4,
  title: "Sales by region",
  binding: {
    table: { ref: salesId },
    values: [
      { op: "sum", fieldId: "amount" },
      { op: "sum", fieldId: "fee" },
      { op: "avg", fieldId: "share" },
      { op: "count" },
    ],
    groupBy: ["region"],
  },
  options: { view: "table", limit: 20, ...options },
});

async function dashboardData() {
  const response = await f.call("POST", `/dashboards/${dashboardId}/data`, {
    values: {},
  });
  expect(response.statusCode, response.body).toBe(200);
  return dashboardDataResponseSchema.parse(response.json()).widgets[0]!;
}

beforeAll(async () => {
  f = await createItemsFixture("field-formats");
  salesId = "";
  await saveSales(1, false);
  const saved = await f.call("POST", "/dashboards", {
    name: "Sales",
    slides: [{ widgets: [tableWidget()] }],
  });
  expect(saved.statusCode, saved.body).toBe(200);
  dashboardId = dashboardResponseSchema.parse(saved.json()).dashboard.id;
  screen = await f.pairScreen(dashboardId);
}, 120_000);

afterAll(async () => {
  await f?.close();
});

describe("field formats (#959)", () => {
  it("reads as before while no format is stored", async () => {
    const data = await dashboardData();
    expect(data.error).toBeNull();
    const north = data.result!.rows.find(
      (row) => row.dimensions.region === "north",
    )!;
    expect(north.measures.v1).not.toHaveProperty("format");
    expect(north.measures.v1!.currency).toBe("EUR");
    expect(data.metadata!.measures.map((m) => m.format)).toEqual([
      undefined,
      undefined,
      undefined,
      { kind: "count" },
    ]);
  });

  it("stores a manual table's field formats and lists them", async () => {
    await withFormats();
    const listed = dataSourcesResponseSchema
      .parse((await f.call("GET", "/data/sources")).json())
      .sources.find((source) => source.id === salesId)!;
    expect(
      Object.fromEntries(
        listed.fields.map((entry) => [entry.id, entry.format]),
      ),
    ).toEqual({
      id: undefined,
      region: undefined,
      currency: undefined,
      amount: { kind: "currency", decimals: 0 },
      fee: { kind: "currency", currency: "EUR" },
      share: { kind: "percent", base: "points" },
    });
  });

  it("refuses a format on a field that is no number", async () => {
    const definition = sales(3, true);
    definition.fields[1] = field("region", "string", {
      format: { kind: "count" },
    }) as (typeof definition.fields)[number];
    const refused = await f.call("PUT", `/data/manual/${salesId}`, {
      generationId,
      definition,
      records: RECORDS,
    });
    expect(refused.statusCode).toBe(400);
  });

  it("gives the catalogue type and format, and each cell its format with legacy fields", async () => {
    await withFormats();
    const data = await dashboardData();
    expect(
      data.metadata!.measures.map(({ id, type, format }) => ({
        id,
        type,
        format,
      })),
    ).toEqual([
      { id: "v1", type: "decimal", format: { kind: "currency", decimals: 0 } },
      {
        id: "v2",
        type: "decimal",
        format: { kind: "currency", currency: "EUR" },
      },
      // An average keeps its field's format; a count is a count.
      {
        id: "v3",
        type: expect.any(String),
        format: { kind: "percent", base: "points" },
      },
      { id: "v4", type: "integer", format: { kind: "count" } },
    ]);
    const north = data.result!.rows.find(
      (row) => row.dimensions.region === "north",
    )!;
    // Values are never rewritten; older screens read the legacy fields.
    // An amount with a currency column has a unit (#1024).
    expect(north.measures.v1).toMatchObject({
      value: "200.5",
      unit: "currency",
      currency: "EUR",
      format: { kind: "currency", decimals: 0 },
    });
    expect(north.measures.v2).toMatchObject({
      value: "3.75",
      currency: "EUR",
      format: { kind: "currency", currency: "EUR" },
    });
    expect(north.measures.v3).toMatchObject({
      value: 25,
      unit: "percent",
      format: { kind: "percent", base: "points" },
    });
    expect(north.measures.v4).toMatchObject({
      value: 2,
      unit: "count",
      format: { kind: "count" },
    });
  });

  it("puts a widget's override over the field's format, on the web and on screens", async () => {
    await withFormats();
    const dashboard = dashboardResponseSchema.parse(
      (await f.call("GET", `/dashboards/${dashboardId}`)).json(),
    ).dashboard;
    const current = dashboard.slides[0]!.widgets[0]!;
    const saved = await f.call("PUT", `/dashboards/${dashboardId}`, {
      name: dashboard.name,
      version: dashboard.version,
      projectId: dashboard.projectId,
      settings: dashboard.settings,
      slides: [
        {
          widgets: [
            {
              ...current,
              options: {
                ...(current as { options: object }).options,
                formats: {
                  v3: { kind: "number", decimals: 1 },
                  // A measure the widget does not show: dropped on save.
                  v9: { kind: "count" },
                },
              },
            },
          ],
        },
      ],
    });
    expect(saved.statusCode, saved.body).toBe(200);
    const stored = dashboardResponseSchema.parse(saved.json()).dashboard
      .slides[0]!.widgets[0]!;
    expect(stored.type === "measure" && stored.options.formats).toEqual({
      v3: { kind: "number", decimals: 1 },
    });
    const data = await dashboardData();
    const north = data.result!.rows.find(
      (row) => row.dimensions.region === "north",
    )!;
    // The override replaces the field's percent: no legacy unit for it.
    expect(north.measures.v3).toEqual(
      expect.objectContaining({
        value: 25,
        format: { kind: "number", decimals: 1 },
      }),
    );
    expect(north.measures.v3).not.toHaveProperty("unit");
    const device = await f.app.inject({
      method: "GET",
      url: "/v1/device/dashboard?schema=3",
      headers: { authorization: `Bearer ${screen.token}` },
    });
    expect(device.statusCode, device.body).toBe(200);
    const payload = deviceDashboardV3ResponseSchema.parse(device.json());
    const widget = payload.slides[0]!.widgets[0]!;
    expect(widget.type).toBe("measure");
    if (widget.type !== "measure") return;
    const cells = widget.data.result!.rows.find(
      (row) => row.dimensions.region === "north",
    )!.measures;
    expect(cells.v1!.format).toEqual({ kind: "currency", decimals: 0 });
    expect(cells.v3!.format).toEqual({ kind: "number", decimals: 1 });
    expect(cells.v4).toMatchObject({
      unit: "count",
      format: { kind: "count" },
    });
  });

  it("gives a published model's measures and dimensions their formats", async () => {
    await withFormats();
    const model = await f.call("POST", "/data/models", {
      name: "Sales model",
      definition: {
        version: 1,
        datasets: [salesId],
        relationships: [],
        dimensions: [
          {
            id: "region",
            name: "Region",
            datasetId: salesId,
            fieldId: "region",
          },
          { id: "share", name: "Share", datasetId: salesId, fieldId: "share" },
          {
            id: "amount",
            name: "Amount",
            datasetId: salesId,
            fieldId: "amount",
          },
          {
            id: "currency",
            name: "Currency",
            datasetId: salesId,
            fieldId: "currency",
          },
        ],
        measures: [
          {
            id: "revenue",
            name: "Revenue",
            kind: "aggregate",
            datasetId: salesId,
            aggregate: {
              id: "revenue",
              name: "Revenue",
              op: "sum",
              fieldId: "amount",
            },
          },
          {
            id: "fees",
            name: "Fees",
            kind: "aggregate",
            datasetId: salesId,
            format: { kind: "number", decimals: 2 },
            aggregate: { id: "fees", name: "Fees", op: "sum", fieldId: "fee" },
          },
        ],
      },
    });
    expect(model.statusCode, model.body).toBe(200);
    const { id, version } = model.json().model;
    const published = await f.call("POST", `/data/models/${id}/publish`, {
      version,
    });
    expect(published.statusCode, published.body).toBe(200);
    const entry = publishedModelCatalogSchema
      .parse((await f.call("GET", "/dashboards/published-models")).json())
      .models.find((candidate) => candidate.modelId === id)!;
    expect(
      entry.measures.map(({ id, type, format }) => ({ id, type, format })),
    ).toEqual([
      {
        id: "revenue",
        type: "decimal",
        format: { kind: "currency", decimals: 0 },
      },
      { id: "fees", type: "decimal", format: { kind: "number", decimals: 2 } },
    ]);
    expect(entry.dimensions.find((d) => d.id === "share")?.format).toEqual({
      kind: "percent",
      base: "points",
    });
    // A money dimension names the dimension of its currency column.
    expect(entry.dimensions.find((d) => d.id === "amount")).toMatchObject({
      format: { kind: "currency", decimals: 0 },
      currencyDimensionId: "currency",
    });
  });

  it("sets a field's format in a preparation step and keeps it through a sum", async () => {
    await withFormats();
    const preview = await f.call("POST", "/data/preparations/preview", {
      graph: {
        version: 1,
        nodes: [
          { id: "src", type: "source", datasetId: salesId },
          {
            id: "fmt",
            type: "format",
            input: "src",
            fieldId: "share",
            format: { kind: "percent", base: "points", decimals: 1 },
          },
          {
            id: "grp",
            type: "group",
            input: "fmt",
            keys: ["region"],
            aggregates: [
              { id: "share", name: "Share", op: "avg", fieldId: "share" },
              { id: "sales", name: "Sales", op: "count" },
            ],
          },
        ],
        outputs: ["fmt", "grp"],
      },
    });
    expect(preview.statusCode, preview.body).toBe(200);
    const outputs = preparationPreviewResponseSchema.parse(
      preview.json(),
    ).outputs;
    const formatOf = (output: string, id: string) =>
      outputs[output]!.fields.find((entry) => entry.id === id)?.format;
    expect(formatOf("fmt", "share")).toEqual({
      kind: "percent",
      base: "points",
      decimals: 1,
    });
    expect(formatOf("fmt", "amount")).toEqual({
      kind: "currency",
      decimals: 0,
    });
    expect(formatOf("grp", "share")).toEqual({
      kind: "percent",
      base: "points",
      decimals: 1,
    });
    expect(formatOf("grp", "sales")).toEqual({ kind: "count" });
  });

  it("wakes waiting screens when a table's schema or name changes", async () => {
    await withFormats();
    const notified: string[] = [];
    const listener = await f.admin.listen("netrics_screens", (payload) => {
      notified.push(payload);
    });
    try {
      // A new schema version alone (as a connector's new dataset version
      // registers before any rows), and a renamed table.
      await f.admin`
        insert into data_schema_versions (dataset_id, workspace_id, version, definition)
        select dataset_id, workspace_id, 99, definition from data_schema_versions
        where dataset_id = ${salesId} and version = 2`;
      await expect
        .poll(() => notified.filter((id) => id === f.workspaceId).length, {
          timeout: 5000,
        })
        .toBe(1);
      await f.admin`update data_datasets set name = 'Sales renamed' where id = ${salesId}`;
      await expect
        .poll(() => notified.filter((id) => id === f.workspaceId).length, {
          timeout: 5000,
        })
        .toBe(2);
      // Publishing marks has_published_data again: no wake-up of its own.
      await f.admin`update data_datasets set has_published_data = true where id = ${salesId}`;
      await f.admin`select pg_sleep(0.2)`;
      expect(notified.filter((id) => id === f.workspaceId)).toHaveLength(2);
      await f.admin`delete from data_schema_versions where dataset_id = ${salesId} and version = 99`;
    } finally {
      await listener.unlisten();
    }
  });
});

describe("formats never reach calculations (review of #1019)", () => {
  it("keeps a compare widget's result and units with a fixed currency display format", async () => {
    const costs = await f.call("POST", "/data/manual", {
      definition: {
        key: "costs",
        name: "Costs",
        version: 1,
        mode: "snapshot",
        grain: "one cost",
        retentionDays: FIXTURE_RETENTION_DAYS,
        keyFields: ["id"],
        fields: [
          field("id", "string"),
          field("day", "date", { nullable: false }),
          field("cost", "decimal"),
        ],
      },
      records: [
        { values: { id: "a", day: "2026-11-09", cost: "1.5" } },
        { values: { id: "b", day: "2026-11-09", cost: "2" } },
      ],
    });
    expect(costs.statusCode, costs.body).toBe(200);
    const costsId = costs.json().datasetId as string;
    // A decimal formula in major units ("currency"), shown as EUR.
    const publishCosts = async (format?: object) => {
      const model = await f.call("POST", "/data/models", {
        name: `Costs ${format ? "formatted" : "plain"}`,
        definition: {
          version: 1,
          datasets: [costsId],
          relationships: [],
          dimensions: [
            {
              id: "day",
              name: "Day",
              datasetId: costsId,
              fieldId: "day",
              timeAlignment: "reporting_date",
            },
          ],
          measures: [
            {
              id: "total",
              name: "Total",
              kind: "aggregate",
              datasetId: costsId,
              aggregate: {
                id: "total",
                name: "Total",
                op: "sum",
                fieldId: "cost",
              },
            },
            {
              id: "rows",
              name: "Rows",
              kind: "aggregate",
              datasetId: costsId,
              aggregate: { id: "rows", name: "Rows", op: "count" },
            },
            {
              id: "money",
              name: "Money",
              kind: "formula",
              ...(format ? { format } : {}),
              expression: {
                kind: "call",
                fn: "multiply",
                args: [
                  { kind: "field", fieldId: "total" },
                  {
                    kind: "literal",
                    type: "decimal",
                    value: "1",
                    unit: "currency",
                  },
                ],
              },
            },
          ],
        },
      });
      expect(model.statusCode, model.body).toBe(200);
      const { id, version } = model.json().model;
      const published = await f.call("POST", `/data/models/${id}/publish`, {
        version,
      });
      expect(published.statusCode, published.body).toBe(200);
      return id as string;
    };
    const read = (modelId: string) =>
      withWorkspace(f.db, { workspaceId: f.workspaceId }, (tx) =>
        readCompareMeasure(
          tx,
          f.workspaceId,
          {
            id: "33333333-3333-4333-8333-333333333333",
            period: "last_7_days",
            format: "ratio",
            measure: {
              modelId,
              dateDimensionId: "day",
              measureIds: {
                numerator: "money",
                denominator: "rows",
                ratio: "money",
              },
            },
          },
          ITEMS_NOW,
        ),
      );
    const plain = await read(await publishCosts());
    const formatted = await read(
      await publishCosts({ kind: "currency", currency: "EUR" }),
    );
    expect(plain.error ?? null).toBeNull();
    expect(plain.numerator.value).toBe(3.5);
    const pick = (reading: typeof plain) => ({
      error: reading.error ?? null,
      numerator: reading.numerator,
      denominator: reading.denominator,
      ratio: reading.ratio,
      unit: reading.unit,
    });
    expect({
      ...pick(formatted),
      numerator: { ...formatted.numerator, label: "money" },
    }).toEqual({
      ...pick(plain),
      numerator: { ...plain.numerator, label: "money" },
    });
  });
});

describe("prepared outputs cached before formats (review of #1019)", () => {
  it("never reuses a prepared generation an older engine cached", async () => {
    // Its own table with a formatted amount, so the test stands alone.
    const table = await f.call("POST", "/data/manual", {
      definition: {
        key: "cache_sales",
        name: "Cache sales",
        version: 1,
        mode: "snapshot",
        grain: "one sale",
        retentionDays: FIXTURE_RETENTION_DAYS,
        keyFields: ["id"],
        fields: [
          field("id", "string"),
          field("currency", "string", { nullable: false }),
          field("amount", "decimal", {
            unit: "currency",
            currencyField: "currency",
            format: { kind: "currency", decimals: 0 },
          }),
        ],
      },
      records: [{ values: { id: "a", currency: "EUR", amount: "12.5" } }],
    });
    expect(table.statusCode, table.body).toBe(200);
    const cacheId = table.json().datasetId as string;
    const created = await f.call("POST", "/data/preparations", {
      name: "Sales kept",
      graph: {
        version: 1,
        nodes: [
          { id: "source", type: "source", datasetId: cacheId },
          {
            id: "kept",
            type: "select",
            input: "source",
            fields: ["id", "currency", "amount"],
          },
        ],
        outputs: ["kept"],
      },
    });
    expect(created.statusCode, created.body).toBe(200);
    const { id: preparationId, version } = created.json().preparation;
    const published = await f.call(
      "POST",
      `/data/preparations/${preparationId}/publish`,
      { version },
    );
    expect(published.statusCode, published.body).toBe(200);
    const ref = `prepared:${preparationId}:kept`;
    const amountFormat = async () => {
      const response = await f.call("POST", "/dashboards/data/preview", {
        filters: [],
        widgets: [
          {
            id: "44444444-4444-4444-8444-444444444444",
            binding: {
              table: { ref },
              values: [{ op: "sum", fieldId: "amount" }],
              groupBy: [],
            },
            options: { view: "value", limit: 20 },
          },
        ],
      });
      expect(response.statusCode, response.body).toBe(200);
      const [widget] = dashboardDataResponseSchema.parse(
        response.json(),
      ).widgets;
      expect(widget!.error).toBeNull();
      return widget!.metadata!.measures[0]!.format;
    };
    expect(await amountFormat()).toEqual({ kind: "currency", decimals: 0 });
    // The generation this engine cached, under its key.
    const [cached] = await f.admin`
      select id, input_key, outputs from data_prepared_generations
      where preparation_id = ${preparationId}`;
    const [generation] = await f.admin`
      select id from data_generations where dataset_id = ${cacheId}
      order by sequence desc limit 1`;
    const inputs = [
      {
        source: cacheId,
        provenance: [{ datasetId: cacheId, generationId: generation!.id }],
      },
    ];
    expect(cached!.input_key).toBe(
      preparedInputKey(DATA_EXECUTION_VERSION, inputs),
    );
    // As an engine before formats cached it: the same outputs without
    // formats, under that engine's key.
    const outputs = cached!.outputs as {
      tables: Record<string, { fields: Array<Record<string, unknown>> }>;
    };
    for (const table of Object.values(outputs.tables))
      for (const entry of table.fields) delete entry.format;
    await f.admin`
      update data_prepared_generations
      set input_key = ${preparedInputKey(4, inputs)},
        outputs = ${f.admin.json(outputs as never)}
      where id = ${cached!.id}`;
    // Not reused: computed again, with the field's format.
    expect(await amountFormat()).toEqual({ kind: "currency", decimals: 0 });
  });
});

describe("saving with an override an earlier save kept (review of #1019)", () => {
  it("renames a dashboard whose stale model widget has a pruned override", async () => {
    const definition = (dimensionId: string) => ({
      version: 1,
      datasets: [salesId],
      relationships: [],
      dimensions: [
        {
          id: dimensionId,
          name: "Region",
          datasetId: salesId,
          fieldId: "region",
        },
      ],
      measures: [
        {
          id: "revenue",
          name: "Revenue",
          kind: "aggregate",
          datasetId: salesId,
          aggregate: {
            id: "revenue",
            name: "Revenue",
            op: "sum",
            fieldId: "amount",
          },
        },
      ],
    });
    const created = await f.call("POST", "/data/models", {
      name: "Stale formats",
      definition: definition("region"),
    });
    expect(created.statusCode, created.body).toBe(200);
    const model = created.json().model as { id: string; version: number };
    const publish = async (version: number) => {
      const published = await f.call(
        "POST",
        `/data/models/${model.id}/publish`,
        { version },
      );
      expect(published.statusCode, published.body).toBe(200);
    };
    await publish(model.version);
    const made = await f.call("POST", "/dashboards", {
      name: "Stale formats",
      slides: [
        {
          widgets: [
            {
              type: "measure",
              x: 0,
              y: 0,
              w: 6,
              h: 4,
              binding: {
                modelId: model.id,
                measureIds: ["revenue"],
                groupBy: ["region"],
                exclusions: [],
              },
              options: {
                view: "table",
                limit: 20,
                formats: { revenue: { kind: "number", decimals: 1 } },
              },
            },
          ],
        },
      ],
    });
    expect(made.statusCode, made.body).toBe(200);
    const id = dashboardResponseSchema.parse(made.json()).dashboard.id;
    // An override for a measure the widget does not show, as stored before
    // saves dropped them.
    await f.admin`
      update dashboard_widgets
      set options = jsonb_set(options, '{formats,gone}', '{"kind":"count"}')
      where dashboard_id = ${id}`;
    // The model changes under the widget: its binding has gone stale.
    const edited = await f.call("PUT", `/data/models/${model.id}`, {
      name: "Stale formats",
      definition: definition("area"),
      version: model.version,
    });
    expect(edited.statusCode, edited.body).toBe(200);
    await publish(edited.json().model.version as number);
    const current = dashboardResponseSchema.parse(
      (await f.call("GET", `/dashboards/${id}`)).json(),
    ).dashboard;
    const renamed = await f.call("PUT", `/dashboards/${id}`, {
      name: "Stale formats, renamed",
      version: current.version,
      projectId: current.projectId,
      settings: current.settings,
      slides: current.slides,
    });
    expect(renamed.statusCode, renamed.body).toBe(200);
    // The pruned override is stored pruned.
    const [stored] = await f.admin`
      select options from dashboard_widgets where dashboard_id = ${id}`;
    expect((stored!.options as { formats: object }).formats).toEqual({
      revenue: { kind: "number", decimals: 1 },
    });
  });
});

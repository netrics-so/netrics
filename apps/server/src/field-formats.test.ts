import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  dashboardDataResponseSchema,
  dashboardResponseSchema,
  dataSourcesResponseSchema,
  deviceDashboardV3ResponseSchema,
  preparationPreviewResponseSchema,
  publishedModelCatalogSchema,
} from "@netrics/contracts";

import { createItemsFixture, type ItemsFixture } from "./test-items.js";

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
  keyFields: ["id"],
  fields: [
    field("id", "string"),
    field("region", "string"),
    field("currency", "string", { nullable: false }),
    field("amount", "decimal", {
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
    await saveSales(2, true);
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
    expect(north.measures.v1).toMatchObject({
      value: "200.5",
      currency: "EUR",
      format: { kind: "currency", decimals: 0 },
    });
    expect(north.measures.v1).not.toHaveProperty("unit");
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
                formats: { v3: { kind: "number", decimals: 1 } },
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
  });

  it("sets a field's format in a preparation step and keeps it through a sum", async () => {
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

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  dashboardDataResponseSchema,
  dashboardResponseSchema,
} from "@netrics/contracts";

import { addMemberViaInvitation } from "./test-helpers.js";
import { createItemsFixture, type ItemsFixture } from "./test-items.js";

// Viewers see only what a saved dashboard shows (#1007, ADR 0022 §5): a
// shared filter's values for a model mapping are what the dashboard's own
// widgets show under its fixed values and slide scopes, and any model
// dimension's values or an unsaved widget need the preview permission.
// The photos: a, c, e of the red team; b, d, f of the blue team.

let f: ItemsFixture;
let viewer: string, editor: string;
/** Fixed to the red team, with a title filter viewers may choose from. */
let redId: string;

const teamFilter = (fixed?: string) => ({
  id: "team",
  name: "Team",
  type: "string",
  mode: "values",
  mappings: [{ modelId: f.modelId, dimensionId: "team" }],
  defaultValue: null,
  ...(fixed ? { fixedValue: { kind: "values", values: [fixed] } } : {}),
});
const titleFilter = () => ({
  id: "title",
  name: "Title",
  type: "string",
  mode: "values",
  mappings: [{ modelId: f.modelId, dimensionId: "title" }],
  defaultValue: null,
});
const measure = (binding: object = {}) => ({
  type: "measure",
  x: 0,
  y: 0,
  w: 6,
  h: 4,
  binding: {
    modelId: f.modelId,
    measureIds: ["photos"],
    groupBy: ["team"],
    exclusions: [],
    ...binding,
  },
  options: { view: "table", limit: 20 },
});
const items = () => ({
  type: "items",
  x: 6,
  y: 0,
  w: 6,
  h: 4,
  binding: {
    modelId: f.modelId,
    imageDimensionId: "photo",
    titleDimensionId: "title",
    timeDimensionId: "taken_at",
    exclusions: [],
  },
  options: { count: 3 },
});

async function save(
  slides: unknown[],
  dataFilters: unknown[] = [teamFilter("red"), titleFilter()],
) {
  const saved = await f.call("POST", "/dashboards", {
    name: "Scoped",
    settings: { dataFilters },
    slides,
  });
  expect(saved.statusCode, saved.body).toBe(200);
  return dashboardResponseSchema.parse(saved.json()).dashboard.id;
}

async function member(role: "viewer" | "editor") {
  const email = `scope-1007-${role}@example.com`;
  const cookie = await f.signUp(email);
  const added = await addMemberViaInvitation(
    f.app,
    f.db,
    f.owner,
    f.workspaceId,
    email,
    role,
  );
  expect(added.statusCode, added.body).toBe(200);
  return cookie;
}

const filterValues = (
  dashboardId: string,
  filterId: string,
  body: object = {},
  cookie = viewer,
) =>
  f.call(
    "POST",
    `/dashboards/${dashboardId}/filters/${filterId}/values`,
    body,
    cookie,
  );

beforeAll(async () => {
  f = await createItemsFixture("viewer-scope");
  viewer = await member("viewer");
  editor = await member("editor");
  redId = await save([{ widgets: [measure()] }]);
}, 120_000);

afterAll(async () => {
  await f?.close();
});

describe("viewers on a dashboard with a fixed scope (#1007)", () => {
  it("lists only the values the saved widgets show", async () => {
    const titles = await filterValues(redId, "title");
    expect(titles.statusCode, titles.body).toBe(200);
    expect(titles.json()).toEqual({
      values: ["a", "c", "e"],
      total: 3,
      offset: 0,
    });
    expect((await filterValues(redId, "team")).json()).toEqual({
      values: ["red"],
      total: 1,
      offset: 0,
    });
    // Searched and paged like a dimension's values.
    expect(
      (await filterValues(redId, "title", { search: "C" })).json(),
    ).toEqual({ values: ["c"], total: 1, offset: 0 });
    expect(
      (await filterValues(redId, "title", { limit: 1, offset: 1 })).json(),
    ).toEqual({ values: ["c"], total: 3, offset: 1 });
    // Only a filter of that dashboard, of a dashboard of the workspace.
    expect((await filterValues(redId, "unknown")).statusCode).toBe(404);
    expect(
      (await filterValues("0b9cc5c4-5a3e-4c1f-9a43-2f0d7e3e9f10", "title"))
        .statusCode,
    ).toBe(404);
  });

  it("refuses any model dimension's values and unsaved widgets to viewers", async () => {
    const dimension = (cookie: string) =>
      f.call(
        "POST",
        `/dashboards/models/${f.modelId}/dimensions/title/values`,
        {},
        cookie,
      );
    expect((await dimension(viewer)).statusCode).toBe(403);
    expect((await dimension(editor)).json()).toMatchObject({
      values: ["a", "b", "c", "d", "e", "f"],
    });
    const preview = (cookie: string) =>
      f.call(
        "POST",
        "/dashboards/data/preview",
        {
          filters: [teamFilter()],
          values: {},
          widgets: [
            {
              id: "11111111-1111-4111-8111-111111111111",
              binding: measure().binding,
              options: { view: "table", limit: 20 },
            },
          ],
        },
        cookie,
      );
    expect((await preview(viewer)).statusCode).toBe(403);
    const edited = await preview(editor);
    expect(edited.statusCode, edited.body).toBe(200);
    expect(
      dashboardDataResponseSchema
        .parse(edited.json())
        .widgets[0]!.result!.rows.map((row) => row.dimensions.team),
    ).toEqual(["blue", "red"]);
    // Latest-items and state widgets alike.
    const unsavedItems = await f.call(
      "POST",
      "/dashboards/data/preview",
      {
        filters: [],
        values: {},
        widgets: [],
        items: [
          {
            id: "22222222-2222-4222-8222-222222222222",
            binding: items().binding,
            options: items().options,
          },
        ],
      },
      viewer,
    );
    expect(unsavedItems.statusCode).toBe(403);
  });

  it("reads the saved dashboard within its fixed scope", async () => {
    const read = await f.call(
      "POST",
      `/dashboards/${redId}/data`,
      { values: { team: { kind: "values", values: ["blue"] } } },
      viewer,
    );
    expect(read.statusCode, read.body).toBe(200);
    const rows = dashboardDataResponseSchema.parse(read.json()).widgets[0]!
      .result!.rows;
    expect(rows.filter((row) => row.measures.photos?.value !== null)).toEqual(
      [],
    );
  });

  it("follows slide scopes, widget filters, exclusions and items widgets", async () => {
    // A slide scoped to the blue team, on a dashboard without a fixed team.
    const blue = await save(
      [
        {
          scope: { team: { kind: "values", values: ["blue"] } },
          widgets: [measure()],
        },
      ],
      [teamFilter(), titleFilter()],
    );
    expect((await filterValues(blue, "title")).json()).toMatchObject({
      values: ["b", "d", "f"],
    });
    // A widget's own filter narrows what it shows.
    const own = await save([
      {
        widgets: [
          measure({
            filter: {
              kind: "call",
              fn: "not",
              args: [
                {
                  kind: "call",
                  fn: "eq",
                  args: [
                    { kind: "field", fieldId: "title" },
                    { kind: "literal", type: "string", value: "a" },
                  ],
                },
              ],
            },
          }),
        ],
      },
    ]);
    expect((await filterValues(own, "title")).json()).toMatchObject({
      values: ["c", "e"],
    });
    // A widget that excludes the filter offers none of its values.
    const excluded = await save([
      {
        widgets: [
          measure({
            exclusions: [{ filterId: "title", reason: "All titles" }],
          }),
        ],
      },
    ]);
    expect((await filterValues(excluded, "title")).json()).toEqual({
      values: [],
      total: 0,
      offset: 0,
    });
    // A latest-items widget shows its items within the fixed team.
    const photos = await save([{ widgets: [items()] }]);
    expect((await filterValues(photos, "title")).json()).toMatchObject({
      values: ["a", "c", "e"],
    });
  });
});

// Review of #1013: what a widget counts and when a widget is left out.
// Orders join customers: Alpine (EU) ordered on Nov 1 and Nov 9, Cascade
// (US) on Nov 2; Baltic (EU) never ordered.
describe("filter values from the widgets' own facts (review of #1013)", () => {
  let ordersModel: string, otherModel: string, manyModel: string;

  const field = (id: string, type: string) => ({
    id,
    name: id,
    type,
    nullable: id !== "id",
    classification: "internal",
  });
  async function manual(
    key: string,
    fields: Array<[string, string, object?]>,
    rows: Array<Record<string, unknown>>,
  ) {
    const response = await f.call("POST", "/data/manual", {
      definition: {
        key,
        name: key,
        version: 1,
        mode: "snapshot",
        grain: `one ${key}`,
        keyFields: ["id"],
        fields: fields.map(([id, type, extra]) => ({
          ...field(id, type),
          ...extra,
        })),
      },
      records: rows.map((values) => ({ values })),
    });
    expect(response.statusCode, response.body).toBe(200);
    return response.json().datasetId as string;
  }
  async function publish(name: string, definition: object) {
    const model = await f.call("POST", "/data/models", { name, definition });
    expect(model.statusCode, model.body).toBe(200);
    const { id, version } = model.json().model;
    const published = await f.call("POST", `/data/models/${id}/publish`, {
      version,
    });
    expect(published.statusCode, published.body).toBe(200);
    return id as string;
  }
  const count = (id: string, datasetId: string) => ({
    id,
    name: id,
    kind: "aggregate",
    datasetId,
    aggregate: { id, name: id, op: "count" },
  });
  const customerFilter = (...modelIds: string[]) => ({
    id: "customer",
    name: "Customer",
    type: "string",
    mode: "values",
    mappings: modelIds.map((modelId) => ({
      modelId,
      dimensionId: "customer",
    })),
    defaultValue: null,
  });
  const ordersWidget = (modelId: string, binding: object = {}) => ({
    type: "measure",
    x: 0,
    y: 0,
    w: 6,
    h: 4,
    binding: {
      modelId,
      measureIds: ["orders"],
      groupBy: ["region"],
      exclusions: [],
      ...binding,
    },
    options: { view: "table", limit: 20 },
  });
  const values = async (dashboardId: string, body: object = {}) => {
    const response = await filterValues(dashboardId, "customer", body);
    expect(response.statusCode, response.body).toBe(200);
    return response.json().values as unknown[];
  };

  beforeAll(async () => {
    const customers = await manual(
      "customers",
      [
        ["id", "string"],
        ["name", "string"],
        ["region", "string"],
      ],
      [
        { id: "c1", name: "Alpine", region: "EU" },
        { id: "c2", name: "Baltic", region: "EU" },
        { id: "c3", name: "Cascade", region: "US" },
      ],
    );
    const orders = await manual(
      "orders",
      [
        ["id", "string"],
        ["customer", "string"],
        ["day", "date"],
      ],
      [
        { id: "o1", customer: "c1", day: "2026-11-01" },
        { id: "o2", customer: "c3", day: "2026-11-02" },
        { id: "o3", customer: "c1", day: "2026-11-09" },
      ],
    );
    const definition = (measures: object[]) => ({
      version: 1,
      datasets: [orders, customers],
      relationships: [
        {
          id: "customer",
          from: { datasetId: orders, fieldId: "customer" },
          to: { datasetId: customers, fieldId: "id" },
          cardinality: "many_to_one",
        },
      ],
      dimensions: [
        {
          id: "customer",
          name: "Customer",
          datasetId: customers,
          fieldId: "name",
        },
        {
          id: "region",
          name: "Region",
          datasetId: customers,
          fieldId: "region",
        },
        {
          id: "day",
          name: "Day",
          datasetId: orders,
          fieldId: "day",
          timeAlignment: "reporting_date",
        },
      ],
      measures,
    });
    ordersModel = await publish(
      "Orders",
      definition([count("orders", orders)]),
    );
    // As many measures as a model may have (100).
    otherModel = await publish(
      "Orders, every measure",
      definition([
        count("orders", orders),
        ...Array.from({ length: 99 }, (_, index) =>
          count(`orders_${index}`, orders),
        ),
      ]),
    );
    const many = await manual(
      "many_customers",
      [
        ["id", "string"],
        ["name", "string"],
      ],
      Array.from({ length: 1005 }, (_, index) => ({
        id: `m${index}`,
        name: `n${String(index).padStart(4, "0")}`,
      })),
    );
    manyModel = await publish("Many customers", {
      version: 1,
      datasets: [many],
      relationships: [],
      dimensions: [
        { id: "customer", name: "Customer", datasetId: many, fieldId: "name" },
      ],
      measures: [count("orders", many)],
    });
  }, 120_000);

  it("[P1] lists only customers the widget's orders reach, under a fixed order date", async () => {
    const all = await save(
      [{ widgets: [ordersWidget(ordersModel)] }],
      [customerFilter(ordersModel)],
    );
    // Baltic has no orders: the widget never shows it.
    expect(await values(all)).toEqual(["Alpine", "Cascade"]);
    const dated = await save(
      [{ widgets: [ordersWidget(ordersModel)] }],
      [
        customerFilter(ordersModel),
        {
          id: "day",
          name: "Day",
          type: "date",
          mode: "range",
          mappings: [{ modelId: ordersModel, dimensionId: "day" }],
          defaultValue: null,
          fixedValue: { kind: "range", from: "2026-11-02", to: "2026-11-03" },
        },
      ],
    );
    expect(await values(dated)).toEqual(["Cascade"]);
  });

  it("[P2] leaves out a widget its model no longer supports", async () => {
    const id = await save(
      [
        {
          widgets: [
            ordersWidget(ordersModel, {
              filter: {
                kind: "call",
                fn: "eq",
                args: [
                  { kind: "field", fieldId: "customer" },
                  { kind: "literal", type: "string", value: "Alpine" },
                ],
              },
            }),
            { ...ordersWidget(ordersModel), x: 6 },
          ],
        },
      ],
      [customerFilter(ordersModel)],
    );
    expect(await values(id)).toEqual(["Alpine", "Cascade"]);
    // The second widget groups by a dimension the model no longer has,
    // then reads a measure it no longer has: it offers nothing.
    await f.admin`
      update dashboard_widgets
      set model_binding = jsonb_set(model_binding, '{groupBy}', '["gone"]')
      where dashboard_id = ${id} and x = 6`;
    expect(await values(id)).toEqual(["Alpine"]);
    await f.admin`
      update dashboard_widgets
      set model_binding = jsonb_set(
        jsonb_set(model_binding, '{groupBy}', '["region"]'),
        '{measureIds}', '["gone"]')
      where dashboard_id = ${id} and x = 6`;
    expect(await values(id)).toEqual(["Alpine"]);
  });

  it("[P3] searches past the first 1,000 values", async () => {
    const id = await save(
      [{ widgets: [ordersWidget(manyModel, { groupBy: [] })] }],
      [customerFilter(manyModel)],
    );
    expect(await values(id, { search: "n1004" })).toEqual(["n1004"]);
    const page = await filterValues(id, "customer", { search: "n100" });
    expect(page.json()).toMatchObject({
      values: ["n1000", "n1001", "n1002", "n1003", "n1004"],
      total: 5,
    });
  });

  it("[P4] reads a model that already has 100 measures", async () => {
    const id = await save(
      [{ widgets: [ordersWidget(otherModel)] }],
      [customerFilter(otherModel)],
    );
    expect(await values(id)).toEqual(["Alpine", "Cascade"]);
  });

  it("[P5] leaves out only the widgets another filter's changed type breaks", async () => {
    const id = await save(
      [
        {
          widgets: [
            ordersWidget(ordersModel),
            {
              ...ordersWidget(otherModel, {
                filter: {
                  kind: "call",
                  fn: "eq",
                  args: [
                    { kind: "field", fieldId: "region" },
                    { kind: "literal", type: "string", value: "US" },
                  ],
                },
                exclusions: [{ filterId: "region", reason: "All regions" }],
              }),
              x: 6,
            },
          ],
        },
      ],
      [
        customerFilter(ordersModel, otherModel),
        {
          id: "region",
          name: "Region",
          type: "string",
          mode: "values",
          mappings: [{ modelId: ordersModel, dimensionId: "region" }],
          defaultValue: null,
        },
      ],
    );
    // The region filter's type no longer matches the model it maps.
    await f.admin`
      update dashboards
      set data_filters = jsonb_set(data_filters, '{1,type}', '"integer"')
      where id = ${id}`;
    // Only the widget on the other model still offers its customers.
    expect(await values(id)).toEqual(["Cascade"]);
    // The requested filter's own mapping: refused.
    const region = await filterValues(id, "region");
    expect(region.statusCode).toBe(400);
    expect(region.json()).toMatchObject({
      error: "dashboard_filter_type_changed",
    });
  });
  it("[R1] counts only the rows a filtered aggregate reads", async () => {
    // api had a failed deploy; web's deploys all succeeded.
    const deploys = await manual(
      "deploys",
      [
        ["id", "string"],
        ["service", "string"],
        ["status", "string"],
      ],
      [
        { id: "d1", service: "api", status: "failed" },
        { id: "d2", service: "api", status: "ok" },
        { id: "d3", service: "web", status: "ok" },
        { id: "d4", service: "web", status: "ok" },
      ],
    );
    const model = await publish("Deploys", {
      version: 1,
      datasets: [deploys],
      relationships: [],
      dimensions: ["service", "status"].map((id) => ({
        id,
        name: id,
        datasetId: deploys,
        fieldId: id,
      })),
      measures: [
        {
          id: "failed_deploys",
          name: "Failed deploys",
          kind: "aggregate",
          datasetId: deploys,
          aggregate: {
            id: "failed_deploys",
            name: "Failed deploys",
            op: "count",
            filter: {
              kind: "call",
              fn: "eq",
              args: [
                { kind: "field", fieldId: "status" },
                { kind: "literal", type: "string", value: "failed" },
              ],
            },
          },
        },
        {
          // Through a formula too.
          id: "failed_twice",
          name: "Failed twice",
          kind: "formula",
          expression: {
            kind: "call",
            fn: "multiply",
            args: [
              { kind: "field", fieldId: "failed_deploys" },
              { kind: "literal", type: "integer", value: 2 },
            ],
          },
        },
      ],
    });
    const service = {
      id: "service",
      name: "Service",
      type: "string",
      mode: "values",
      mappings: [{ modelId: model, dimensionId: "service" }],
      defaultValue: null,
    };
    for (const measureIds of [["failed_deploys"], ["failed_twice"]]) {
      const id = await save(
        [
          {
            widgets: [ordersWidget(model, { measureIds, groupBy: ["status"] })],
          },
        ],
        [service],
      );
      const response = await filterValues(id, "service");
      expect(response.json(), measureIds[0]).toMatchObject({
        values: ["api"],
      });
    }
  });

  it("[R2] lists a table's field under a money sum without regrouping it", async () => {
    const payments = await manual(
      "payments",
      [
        ["id", "string"],
        ["region", "string"],
        ["amount", "decimal", { unit: "currency", currencyField: "currency" }],
        ["currency", "string", { nullable: false }],
      ],
      [
        { id: "p1", region: "EU", amount: "10.00", currency: "EUR" },
        { id: "p2", region: "US", amount: "20.00", currency: "USD" },
        { id: "p3", region: "EU", amount: "5.00", currency: "USD" },
      ],
    );
    const id = await save(
      [
        {
          widgets: [
            {
              type: "measure",
              x: 0,
              y: 0,
              w: 6,
              h: 4,
              binding: {
                table: { ref: payments },
                values: [{ op: "sum", fieldId: "amount" }],
                groupBy: ["currency"],
              },
              options: { view: "table", limit: 20 },
            },
          ],
        },
      ],
      [
        {
          id: "region",
          name: "Region",
          type: "string",
          mode: "values",
          mappings: [{ table: payments, fieldId: "region" }],
          defaultValue: null,
        },
      ],
    );
    const response = await filterValues(id, "region");
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({
      values: ["EU", "US"],
      total: 2,
      offset: 0,
    });
  });

  it("[R3] searches thousands of labels in the query", async () => {
    const rows = Array.from({ length: 3200 }, (_, index) => {
      const n = String(index).padStart(4, "0");
      return { id: `k${n}`, name: `Customer ${n}` };
    });
    const labelled = await manual(
      "labelled",
      [
        ["id", "string"],
        ["name", "string"],
      ],
      rows,
    );
    const model = await publish("Labelled customers", {
      version: 1,
      datasets: [labelled],
      relationships: [],
      dimensions: [
        {
          id: "customer",
          name: "Customer",
          datasetId: labelled,
          fieldId: "id",
          labelFieldId: "name",
        },
      ],
      measures: [count("orders", labelled)],
    });
    const id = await save(
      [{ widgets: [ordersWidget(model, { groupBy: [] })] }],
      [customerFilter(model)],
    );
    // Every label matches: the widget's first 1,000, by value.
    const common = await filterValues(id, "customer", {
      search: "CUSTOMER",
      limit: 2,
    });
    expect(common.statusCode, common.body).toBe(200);
    expect(common.json()).toEqual({
      values: ["k0000", "k0001"],
      labels: ["Customer 0000", "Customer 0001"],
      total: 1000,
      offset: 0,
    });
    // A label past the first 1,000.
    const last = await filterValues(id, "customer", { search: "omer 3199" });
    expect(last.json()).toEqual({
      values: ["k3199"],
      labels: ["Customer 3199"],
      total: 1,
      offset: 0,
    });
  });
  it("[R4] reads a changed table field's type from the table's schema", async () => {
    const definition = (tierType: string, version: number) => ({
      key: "tiers",
      name: "tiers",
      version,
      mode: "snapshot",
      grain: "one tier",
      keyFields: ["id"],
      fields: [field("id", "string"), field("tier", tierType)],
    });
    const created = await f.call("POST", "/data/manual", {
      definition: definition("string", 1),
      records: ["1", "2", "3", "4", "5"].map((id) => ({
        values: { id, tier: `t${id}` },
      })),
    });
    expect(created.statusCode, created.body).toBe(200);
    const tiers = created.json().datasetId as string;
    const id = await save(
      [
        {
          widgets: [
            {
              type: "measure",
              x: 0,
              y: 0,
              w: 6,
              h: 4,
              binding: {
                table: { ref: tiers },
                values: [{ op: "count" }],
                groupBy: ["tier"],
              },
              options: { view: "table", limit: 20 },
            },
          ],
        },
      ],
      [
        {
          id: "tier",
          name: "Tier",
          type: "string",
          mode: "values",
          mappings: [{ table: tiers, fieldId: "tier" }],
          defaultValue: null,
        },
      ],
    );
    expect((await filterValues(id, "tier")).json()).toMatchObject({
      values: ["t1", "t2", "t3", "t4", "t5"],
    });
    // The field becomes a number, and the workspace reads at most two rows
    // per query: the filter's own changed type still answers, from the
    // table's schema rather than a load of its rows.
    const changed = await f.call("PUT", `/data/manual/${tiers}`, {
      generationId: created.json().generationId,
      definition: definition("integer", 2),
      records: ["1", "2", "3", "4", "5"].map((id) => ({
        values: { id, tier: Number(id) },
      })),
    });
    expect(changed.statusCode, changed.body).toBe(200);
    await f.admin`
      insert into data_workspace_policies (workspace_id, overrides)
      values (${f.workspaceId}, ${f.admin.json({ queryRows: 2 })})
      on conflict (workspace_id) do update set overrides = excluded.overrides`;
    try {
      const response = await filterValues(id, "tier");
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({
        error: "dashboard_filter_type_changed",
      });
    } finally {
      await f.admin`
        delete from data_workspace_policies
        where workspace_id = ${f.workspaceId}`;
    }
  });
});

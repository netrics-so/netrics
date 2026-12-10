import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import {
  dashboardDataResponseSchema,
  dashboardResponseSchema,
  type RowsWidgetData,
} from "@netrics/contracts";
import { findDashboard, withWorkspace } from "@netrics/database";
import { DEFAULT_DATA_POLICY } from "@netrics/domain";

import { queryDashboardRows, rowsSourceState } from "./dashboards/rows.js";
import { createUpdatedDashboardCopy } from "./dashboards/service.js";
import { normalizeDashboard } from "./dashboards/store-template-items.js";
import {
  createItemsFixture,
  FIXTURE_RETENTION_DAYS,
  ITEMS_NOW,
  type ItemsFixture,
} from "./test-items.js";

// Review of the rows widget (#948, R1): every displayed field's
// classification, read where the query reads it; an amount's currency
// without a currency dimension; a fact table counted between dimension
// tables; connection health; a changed column; the caller's timeout.

let f: ItemsFixture;

type Field = Record<string, unknown> & { id: string; type: string };
const field = (id: string, type: string, extra: object = {}): Field => ({
  id,
  name: id,
  type,
  nullable: id !== "id",
  classification: "internal",
  ...extra,
});
const personal = {
  classification: "personal",
  retentionDays: FIXTURE_RETENTION_DAYS,
};

interface Manual {
  id: string;
  generationId: string;
}
/** A manual table, created or replaced (a new definition version). */
async function manual(
  key: string,
  fields: Field[],
  rows: Array<Record<string, unknown>>,
  previous?: Manual & { version: number },
): Promise<Manual> {
  const response = await f.call(
    previous ? "PUT" : "POST",
    previous ? `/data/manual/${previous.id}` : "/data/manual",
    {
      ...(previous ? { generationId: previous.generationId } : {}),
      definition: {
        key,
        name: key,
        version: previous?.version ?? 1,
        mode: "snapshot",
        grain: `one ${key}`,
        retentionDays: FIXTURE_RETENTION_DAYS,
        keyFields: ["id"],
        fields,
      },
      records: rows.map((values) => ({ values })),
    },
  );
  expect(response.statusCode, response.body).toBe(200);
  return {
    id: response.json().datasetId as string,
    generationId: response.json().generationId as string,
  };
}

/** A published model; its id. */
async function model(name: string, definition: object): Promise<string> {
  const created = await f.call("POST", "/data/models", {
    name,
    definition: { version: 1, ...definition },
  });
  expect(created.statusCode, created.body).toBe(200);
  const { id, version } = created.json().model;
  const published = await f.call("POST", `/data/models/${id}/publish`, {
    version,
  });
  expect(published.statusCode, published.body).toBe(200);
  return id as string;
}
const count = (datasetId: string) => ({
  id: "n",
  name: "n",
  kind: "aggregate",
  datasetId,
  aggregate: { id: "n", name: "n", op: "count" },
});

let previews = 0;
async function previewRows(binding: object): Promise<RowsWidgetData> {
  previews += 1;
  const response = await f.call("POST", "/dashboards/data/preview", {
    filters: [],
    widgets: [],
    rows: [
      {
        id: `00000000-0000-4000-8000-${String(previews).padStart(12, "0")}`,
        binding,
        options: {},
      },
    ],
  });
  expect(response.statusCode, response.body).toBe(200);
  return dashboardDataResponseSchema.parse(response.json()).rows[0]!;
}
const save = (binding: object) =>
  f.call("POST", "/dashboards", {
    name: "Rows review",
    slides: [{ widgets: [{ type: "rows", x: 0, y: 0, w: 6, h: 4, binding }] }],
  });
/** The saved dashboard's rows widget, read as viewers read it. */
async function read(dashboardId: string): Promise<RowsWidgetData> {
  const response = await f.call("POST", `/dashboards/${dashboardId}/data`, {
    values: {},
  });
  expect(response.statusCode, response.body).toBe(200);
  return dashboardDataResponseSchema.parse(response.json()).rows[0]!;
}
const column = (data: RowsWidgetData, id: string) =>
  data.rows.map((row) => row.cells[id]?.value ?? null);
const rows = (source: object, columns: string[], extra: object = {}) => ({
  source,
  columns: columns.map((id) => ({ id })),
  sort: { columnId: columns[0]!, direction: "asc" },
  ...extra,
});

beforeAll(async () => {
  f = await createItemsFixture("rows-review");
}, 120_000);

afterAll(async () => {
  await f?.close();
});

describe("rows widget review (#948)", () => {
  it("asks for the confirmation when a model dimension shows a personal label", async () => {
    const contacts = await manual(
      "contacts",
      [field("id", "string"), field("email", "string", personal)],
      [
        { id: "c1", email: "ada@example.com" },
        { id: "c2", email: "bob@example.com" },
      ],
    );
    // An internal id, shown by its personal email.
    const modelId = await model("Contacts", {
      datasets: [contacts.id],
      relationships: [],
      dimensions: [
        {
          id: "contact",
          name: "Contact",
          datasetId: contacts.id,
          fieldId: "id",
          labelFieldId: "email",
        },
      ],
      measures: [count(contacts.id)],
    });
    const binding = rows({ modelId }, ["contact"]);
    const refused = await save(binding);
    expect(refused.statusCode, refused.body).toBe(400);
    expect(refused.json().error).toBe("rows_personal_field_unconfirmed");
    const unconfirmed = await previewRows(binding);
    expect(unconfirmed).toMatchObject({
      status: "outage",
      error: "rows_personal_field_unconfirmed",
    });
    // The label, qualified by its dataset (#948 review).
    expect(unconfirmed.personalFieldIds).toEqual([`${contacts.id}:email`]);
    const confirmed = await previewRows({
      ...binding,
      personalFields: unconfirmed.personalFieldIds,
    });
    expect(confirmed.error).toBeNull();
    expect(column(confirmed, "contact")).toEqual([
      "ada@example.com",
      "bob@example.com",
    ]);
  });

  it("asks for it when a later version classifies a shown field personal", async () => {
    const v1 = await manual(
      "members",
      [field("id", "string"), field("name", "string")],
      [
        { id: "m1", name: "Ada" },
        { id: "m2", name: "Bob" },
      ],
    );
    const modelId = await model("Members", {
      datasets: [v1.id],
      relationships: [],
      dimensions: [
        { id: "name", name: "Name", datasetId: v1.id, fieldId: "name" },
      ],
      measures: [count(v1.id)],
    });
    const onModel = await save(rows({ modelId }, ["name"]));
    const onTable = await save(rows({ table: { ref: v1.id } }, ["name"]));
    for (const saved of [onModel, onTable])
      expect(saved.statusCode, saved.body).toBe(200);
    const boards = [onModel, onTable].map(
      (saved) => dashboardResponseSchema.parse(saved.json()).dashboard.id,
    );
    for (const board of boards)
      expect(column(await read(board), "name")).toEqual(["Ada", "Bob"]);
    // A field keeps its classification from version to version: version
    // 2 drops the name, version 3 brings it back classified personal. The
    // published model still has the internal one.
    const v2 = await manual(
      "members",
      [field("id", "string")],
      [{ id: "m1" }, { id: "m2" }],
      { ...v1, version: 2 },
    );
    await manual(
      "members",
      [field("id", "string"), field("name", "string", personal)],
      [
        { id: "m1", name: "Ada" },
        { id: "m2", name: "Bob" },
      ],
      { ...v2, version: 3 },
    );
    for (const board of boards)
      expect(await read(board)).toMatchObject({
        status: "outage",
        error: "rows_personal_field_unconfirmed",
        rows: [],
      });
  });

  it("keeps 10 EUR and 10 USD apart, each with its currency, without a currency dimension", async () => {
    const payments = await manual(
      "payments",
      [
        field("id", "string"),
        field("amount", "decimal", { unit: "currency", currencyField: "cur" }),
        field("cur", "string", { nullable: false }),
      ],
      [
        { id: "p1", amount: "10.00", cur: "EUR" },
        { id: "p2", amount: "10.00", cur: "USD" },
        { id: "p3", amount: "10.00", cur: "EUR" },
      ],
    );
    const modelId = await model("Payments", {
      datasets: [payments.id],
      relationships: [],
      dimensions: [
        {
          id: "amount",
          name: "Amount",
          datasetId: payments.id,
          fieldId: "amount",
        },
      ],
      measures: [count(payments.id)],
    });
    const combinations = await previewRows(rows({ modelId }, ["amount"]));
    expect(combinations.error).toBeNull();
    expect(combinations.rows.map((row) => row.cells.amount)).toEqual([
      {
        value: "10.00",
        type: "decimal",
        unit: "currency",
        currency: "EUR",
        status: "ok",
      },
      {
        value: "10.00",
        type: "decimal",
        unit: "currency",
        currency: "USD",
        status: "ok",
      },
    ]);
    expect(combinations.totalRows).toBe(2);
    // A keyed table: every payment, with its currency.
    const table = await previewRows(
      rows({ table: { ref: payments.id } }, ["amount"]),
    );
    expect(table.rows.map((row) => row.cells.amount!.currency)).toEqual([
      "EUR",
      "USD",
      "EUR",
    ]);
  });

  it("counts on the fact table between dimension tables, and refuses an ambiguous one", async () => {
    const products = await manual(
      "products",
      [field("id", "string"), field("name", "string")],
      [
        { id: "p1", name: "Boots" },
        { id: "p2", name: "Shoes" },
      ],
    );
    const stores = await manual(
      "stores",
      [field("id", "string"), field("name", "string")],
      [
        { id: "s1", name: "Berlin" },
        { id: "s2", name: "Paris" },
      ],
    );
    const facts = (key: string) =>
      manual(
        key,
        [
          field("id", "string"),
          field("product_id", "string"),
          field("store_id", "string"),
        ],
        [
          { id: "x1", product_id: "p1", store_id: "s1" },
          { id: "x2", product_id: "p2", store_id: "s1" },
          { id: "x3", product_id: "p2", store_id: "s1" },
        ],
      );
    const sales = await facts("sales");
    const relationships = (datasetId: string, key: string) => [
      {
        id: `${key}_product`,
        from: { datasetId, fieldId: "product_id" },
        to: { datasetId: products.id, fieldId: "id" },
        cardinality: "many_to_one",
      },
      {
        id: `${key}_store`,
        from: { datasetId, fieldId: "store_id" },
        to: { datasetId: stores.id, fieldId: "id" },
        cardinality: "many_to_one",
      },
    ];
    const dimensions = [
      {
        id: "product",
        name: "Product",
        datasetId: products.id,
        fieldId: "name",
      },
      { id: "store", name: "Store", datasetId: stores.id, fieldId: "name" },
    ];
    const modelId = await model("Sales", {
      datasets: [sales.id, products.id, stores.id],
      relationships: relationships(sales.id, "sales"),
      dimensions,
      measures: [count(sales.id)],
    });
    const data = await previewRows(rows({ modelId }, ["product", "store"]));
    expect(data.error).toBeNull();
    expect(
      data.rows.map(
        (row) =>
          `${String(row.cells.product!.value)}/${String(row.cells.store!.value)}`,
      ),
    ).toEqual(["Boots/Berlin", "Shoes/Berlin"]);
    // A second fact table reaching both: which one's rows is unclear.
    const returns = await facts("returns");
    const both = await model("Sales and returns", {
      datasets: [sales.id, returns.id, products.id, stores.id],
      relationships: [
        ...relationships(sales.id, "sales"),
        ...relationships(returns.id, "returns"),
      ],
      dimensions,
      measures: [count(sales.id)],
    });
    const refused = await save(rows({ modelId: both }, ["product", "store"]));
    expect(refused.statusCode, refused.body).toBe(400);
    expect(refused.json().error).toBe("rows_count_dataset_ambiguous");
  });

  it("fails a removed or retyped column with table_field_changed", async () => {
    const v1 = await manual(
      "notes",
      [field("id", "string"), field("topic", "string")],
      [{ id: "n1", topic: "A" }],
    );
    const saved = await save(rows({ table: { ref: v1.id } }, ["topic"]));
    expect(saved.statusCode, saved.body).toBe(200);
    const board = dashboardResponseSchema.parse(saved.json()).dashboard.id;
    const v2 = await manual(
      "notes",
      [field("id", "string"), field("subject", "string")],
      [{ id: "n1", subject: "A" }],
      { ...v1, version: 2 },
    );
    expect(await read(board)).toMatchObject({
      status: "outage",
      error: "table_field_changed",
    });
    await manual(
      "notes",
      [field("id", "string"), field("topic", "integer")],
      [{ id: "n1", topic: 1 }],
      { ...v2, id: v1.id, version: 3 },
    );
    expect((await read(board)).error).toBe("table_field_changed");
  });

  it("reports its sources' connection health, and is stale while one fails", async () => {
    const orders = await manual(
      "orders",
      [field("id", "string"), field("state", "string")],
      [{ id: "o1", state: "open" }],
    );
    const binding = rows({ table: { ref: orders.id } }, ["state"]);
    const manualOnly = await previewRows(binding);
    expect(manualOnly.status).toBe("ok");
    expect(manualOnly.sourceHealth).toEqual([]);
    // The table as a connection's dataset, whose last syncs failed.
    await f.admin`
      insert into connectors (id, version, manifest)
      values ('fresh', '1.0.0', '{}'::jsonb) on conflict do nothing`;
    const [connection] = await f.admin`
      insert into connections (workspace_id, connector_id, name, config)
      values (${f.workspaceId}, 'fresh', 'Shop', '{}'::jsonb)
      returning id`;
    const connectionId = connection!.id as string;
    await f.admin`
      insert into connection_state (connection_id, workspace_id,
        last_success_at, poll_interval_seconds, next_due_at,
        consecutive_failures)
      values (${connectionId}, ${f.workspaceId}, ${ITEMS_NOW}, 300,
        ${ITEMS_NOW}, 3)`;
    await f.admin`
      update data_datasets set kind = 'source', connection_id = ${connectionId}
      where id = ${orders.id}`;
    const failing = await previewRows(binding);
    expect(failing.error).toBeNull();
    expect(failing.status).toBe("stale");
    expect(failing.sourceHealth).toEqual([
      {
        connectionId,
        name: "Shop",
        status: "outage",
        lastSuccessAt: ITEMS_NOW.toISOString(),
      },
    ]);
  });

  it("reads under the query timeout and gives the caller's back to a later widget", async () => {
    const timeout = await withWorkspace(
      f.db,
      { workspaceId: f.workspaceId },
      async (tx) => {
        await tx.execute(sql`set local statement_timeout = '7s'`);
        const data = await queryDashboardRows(
          tx,
          f.workspaceId,
          {
            id: "00000000-0000-4000-8000-0000000000aa",
            binding: {
              source: { table: { ref: f.datasetId } },
              columns: [{ id: "title" }],
              sort: { columnId: "title", direction: "asc" },
              limit: 10,
              exclusions: [],
            },
            options: {},
          },
          [],
          {},
          ITEMS_NOW,
          { ...DEFAULT_DATA_POLICY, queryTimeoutMs: 4321 },
        );
        expect(data.error).toBeNull();
        const [row] = await tx.execute<{ timeout: string }>(
          sql`select current_setting('statement_timeout') as timeout`,
        );
        return row!.timeout;
      },
    );
    expect(timeout).toBe("7s");
  });
});

describe("rows widget review, round 2 (#948)", () => {
  it("asks for the confirmation when a preparation passes on an input field that became personal", async () => {
    const v1 = await manual(
      "leads",
      [field("id", "string"), field("name", "string")],
      [
        { id: "l1", name: "Ada" },
        { id: "l2", name: "Bob" },
      ],
    );
    const prep = await f.call("POST", "/data/preparations", {
      name: "Lead names",
      graph: {
        version: 1,
        nodes: [
          { id: "source", type: "source", datasetId: v1.id },
          {
            id: "kept",
            type: "select",
            input: "source",
            fields: ["id", "name"],
          },
        ],
        outputs: ["kept"],
      },
    });
    expect(prep.statusCode, prep.body).toBe(200);
    const preparationId = prep.json().preparation.id as string;
    const published = await f.call(
      "POST",
      `/data/preparations/${preparationId}/publish`,
      { version: 1 },
    );
    expect(published.statusCode, published.body).toBe(200);
    const ref = `prepared:${preparationId}:kept`;
    const modelId = await model("Leads", {
      datasets: [ref],
      relationships: [],
      dimensions: [
        { id: "name", name: "Name", datasetId: ref, fieldId: "name" },
      ],
      measures: [count(ref)],
    });
    const boards = [];
    for (const source of [{ modelId }, { table: { ref } }]) {
      const saved = await save(rows(source, ["name"]));
      expect(saved.statusCode, saved.body).toBe(200);
      boards.push(dashboardResponseSchema.parse(saved.json()).dashboard.id);
    }
    for (const board of boards)
      expect(column(await read(board), "name")).toEqual(["Ada", "Bob"]);
    // After publishing: the input drops the name, then brings it back
    // classified personal. The preparation passes it on as it is now.
    const v2 = await manual("leads", [field("id", "string")], [{ id: "l1" }], {
      ...v1,
      version: 2,
    });
    await manual(
      "leads",
      [field("id", "string"), field("name", "string", personal)],
      [
        { id: "l1", name: "Ada" },
        { id: "l2", name: "Bob" },
      ],
      { ...v2, version: 3 },
    );
    for (const board of boards)
      expect(await read(board)).toMatchObject({
        status: "outage",
        error: "rows_personal_field_unconfirmed",
        rows: [],
      });
  });

  it("asks for the confirmation when a last valid snapshot read a generation where the field was personal", async () => {
    const v1 = await manual(
      "guests",
      [field("id", "string"), field("name", "string", personal)],
      [{ id: "g1", name: "Ada" }],
    );
    const v2 = await manual("guests", [field("id", "string")], [{ id: "g1" }], {
      ...v1,
      version: 2,
    });
    const v3 = await manual(
      "guests",
      [field("id", "string"), field("name", "string")],
      [{ id: "g1", name: "Bob" }],
      { ...v2, version: 3 },
    );
    const modelId = await model("Guests", {
      datasets: [v1.id],
      relationships: [],
      dimensions: [
        { id: "name", name: "Name", datasetId: v1.id, fieldId: "name" },
      ],
      measures: [count(v1.id)],
    });
    const saved = await save(rows({ modelId }, ["name"]));
    expect(saved.statusCode, saved.body).toBe(200);
    const board = dashboardResponseSchema.parse(saved.json()).dashboard.id;
    // A successful read leaves a last valid snapshot of its generations…
    expect(column(await read(board), "name")).toEqual(["Bob"]);
    // …here pointed at version 1's generation, where the name was personal.
    const updated = await f.admin`
      update data_model_query_snapshots
      set generations = jsonb_set(generations, ${[v1.id]}, ${f.admin.json(v1.generationId)})
      where workspace_id = ${f.workspaceId}
        and generations ? ${v1.id}
      returning query_key`;
    expect(updated.length).toBeGreaterThan(0);
    // Version 4 drops the name: the release no longer matches, and the
    // read falls back to that snapshot.
    await manual("guests", [field("id", "string")], [{ id: "g1" }], {
      ...v3,
      version: 4,
    });
    expect(await read(board)).toMatchObject({
      status: "outage",
      error: "rows_personal_field_unconfirmed",
      rows: [],
    });
  });

  it("counts on a dataset that reaches the dimensions its filters map to", async () => {
    const products = await manual(
      "products2",
      [field("id", "string"), field("name", "string")],
      [
        { id: "p1", name: "Boots" },
        { id: "p2", name: "Shoes" },
      ],
    );
    const stores = await manual(
      "stores2",
      [field("id", "string"), field("name", "string")],
      [
        { id: "s1", name: "Berlin" },
        { id: "s2", name: "Paris" },
      ],
    );
    const sales = await manual(
      "sales2",
      [
        field("id", "string"),
        field("product_id", "string"),
        field("store_id", "string"),
      ],
      [
        { id: "x1", product_id: "p1", store_id: "s1" },
        { id: "x2", product_id: "p2", store_id: "s2" },
      ],
    );
    const modelId = await model("Sales by store", {
      datasets: [sales.id, products.id, stores.id],
      relationships: [
        {
          id: "sales_product",
          from: { datasetId: sales.id, fieldId: "product_id" },
          to: { datasetId: products.id, fieldId: "id" },
          cardinality: "many_to_one",
        },
        {
          id: "sales_store",
          from: { datasetId: sales.id, fieldId: "store_id" },
          to: { datasetId: stores.id, fieldId: "id" },
          cardinality: "many_to_one",
        },
      ],
      dimensions: [
        {
          id: "product",
          name: "Product",
          datasetId: products.id,
          fieldId: "name",
        },
        { id: "store", name: "Store", datasetId: stores.id, fieldId: "name" },
      ],
      measures: [count(sales.id)],
    });
    // Product alone, with a Store filter: the rows are counted on sales.
    const created = await f.call("POST", "/dashboards", {
      name: "Products by store",
      settings: {
        dataFilters: [
          {
            id: "store",
            name: "Store",
            type: "string",
            mode: "values",
            mappings: [{ modelId, dimensionId: "store" }],
            defaultValue: null,
          },
        ],
      },
      slides: [
        {
          widgets: [
            {
              type: "rows",
              x: 0,
              y: 0,
              w: 6,
              h: 4,
              binding: rows({ modelId }, ["product"]),
            },
          ],
        },
      ],
    });
    expect(created.statusCode, created.body).toBe(200);
    const board = dashboardResponseSchema.parse(created.json()).dashboard.id;
    const berlin = await f.call("POST", `/dashboards/${board}/data`, {
      values: { store: { kind: "values", values: ["Berlin"] } },
    });
    expect(berlin.statusCode, berlin.body).toBe(200);
    const data = dashboardDataResponseSchema.parse(berlin.json()).rows[0]!;
    expect(data.error).toBeNull();
    expect(column(data, "product")).toEqual(["Boots"]);
  });

  it("derives connection health and the stale flag from one read of the connections", () => {
    const at = ITEMS_NOW;
    const connection = (extra: object) => ({
      id: "00000000-0000-4000-8000-0000000000c1",
      name: "Shop",
      paused: false,
      setupPending: false,
      authState: "ok",
      failures: 0,
      lastSuccess: at,
      interval: 300,
      ...extra,
    });
    expect(rowsSourceState([connection({})], at)).toEqual({
      sourceHealth: [
        {
          connectionId: "00000000-0000-4000-8000-0000000000c1",
          name: "Shop",
          status: "ok",
          lastSuccessAt: at.toISOString(),
        },
      ],
      stale: false,
    });
    const failing = rowsSourceState([connection({ failures: 2 })], at);
    expect(failing.sourceHealth[0]!.status).toBe("outage");
    expect(failing.stale).toBe(true);
    // Synced too long ago for its poll interval: ok, but stale.
    const overdue = rowsSourceState(
      [connection({ lastSuccess: new Date(at.getTime() - 3_600_000) })],
      at,
    );
    expect(overdue.sourceHealth[0]!.status).toBe("ok");
    expect(overdue.stale).toBe(true);
    expect(rowsSourceState([], at)).toEqual({ sourceHealth: [], stale: false });
  });
});

/** A published preparation over `inputs` (one: a select, several: an append). */
async function preparation(name: string, inputs: string[], fields: string[]) {
  const nodes =
    inputs.length === 1
      ? [
          { id: "source", type: "source", datasetId: inputs[0] },
          { id: "kept", type: "select", input: "source", fields },
        ]
      : [
          ...inputs.map((datasetId, index) => ({
            id: `in${index}`,
            type: "source",
            datasetId,
          })),
          {
            id: "kept",
            type: "append",
            inputs: inputs.map((_, index) => `in${index}`),
          },
        ];
  const created = await f.call("POST", "/data/preparations", {
    name,
    graph: { version: 1, nodes, outputs: ["kept"] },
  });
  expect(created.statusCode, created.body).toBe(200);
  const id = created.json().preparation.id as string;
  const published = await f.call("POST", `/data/preparations/${id}/publish`, {
    version: 1,
  });
  expect(published.statusCode, published.body).toBe(200);
  return { id, ref: `prepared:${id}:kept` };
}

describe("rows widget review, round 3 (#948)", () => {
  it("treats an appended column personal when only the second input marks it", async () => {
    const internal = await manual(
      "staff",
      [field("id", "string"), field("name", "string")],
      [{ id: "s1", name: "Ada" }],
    );
    const personalInput = await manual(
      "visitors",
      [field("id", "string"), field("name", "string", personal)],
      [{ id: "v1", name: "Bob" }],
    );
    const { ref } = await preparation(
      "People appended",
      [internal.id, personalInput.id],
      [],
    );
    const binding = rows({ table: { ref } }, ["name"]);
    const refused = await save(binding);
    expect(refused.statusCode, refused.body).toBe(400);
    expect(refused.json().error).toBe("rows_personal_field_unconfirmed");
    const confirmed = await previewRows({
      ...binding,
      personalFields: (await previewRows(binding)).personalFieldIds,
    });
    expect(confirmed.error).toBeNull();
    expect(column(confirmed, "name")).toEqual(["Ada", "Bob"]);
  });

  it("checks a prepared model source's fields as they evaluate now on save", async () => {
    const v1 = await manual(
      "patrons",
      [field("id", "string"), field("name", "string")],
      [{ id: "p1", name: "Ada" }],
    );
    const { ref } = await preparation("Patron names", [v1.id], ["id", "name"]);
    const modelId = await model("Patrons", {
      datasets: [ref],
      relationships: [],
      dimensions: [
        { id: "name", name: "Name", datasetId: ref, fieldId: "name" },
      ],
      measures: [count(ref)],
    });
    // The input's name becomes personal after the preparation was published.
    const v2 = await manual(
      "patrons",
      [field("id", "string")],
      [{ id: "p1" }],
      {
        ...v1,
        version: 2,
      },
    );
    await manual(
      "patrons",
      [field("id", "string"), field("name", "string", personal)],
      [{ id: "p1", name: "Ada" }],
      { ...v2, version: 3 },
    );
    const refused = await save(rows({ modelId }, ["name"]));
    expect(refused.statusCode, refused.body).toBe(400);
    expect(refused.json().error).toBe("rows_personal_field_unconfirmed");
  });

  it("checks reachability with three followed filters and a widget filter", async () => {
    const products = await manual(
      "products3",
      [field("id", "string"), field("name", "string")],
      [
        { id: "p1", name: "Boots" },
        { id: "p2", name: "Shoes" },
      ],
    );
    const stores = await manual(
      "stores3",
      [field("id", "string"), field("name", "string")],
      [
        { id: "s1", name: "Berlin" },
        { id: "s2", name: "Paris" },
      ],
    );
    const sales = await manual(
      "sales3",
      [
        field("id", "string"),
        field("product_id", "string"),
        field("store_id", "string"),
        field("channel", "string"),
      ],
      [
        { id: "x1", product_id: "p1", store_id: "s1", channel: "web" },
        { id: "x2", product_id: "p2", store_id: "s1", channel: "shop" },
        { id: "x3", product_id: "p2", store_id: "s2", channel: "web" },
      ],
    );
    const modelId = await model("Sales by channel", {
      datasets: [sales.id, products.id, stores.id],
      relationships: [
        {
          id: "s3_product",
          from: { datasetId: sales.id, fieldId: "product_id" },
          to: { datasetId: products.id, fieldId: "id" },
          cardinality: "many_to_one",
        },
        {
          id: "s3_store",
          from: { datasetId: sales.id, fieldId: "store_id" },
          to: { datasetId: stores.id, fieldId: "id" },
          cardinality: "many_to_one",
        },
      ],
      dimensions: [
        {
          id: "product",
          name: "Product",
          datasetId: products.id,
          fieldId: "name",
        },
        { id: "store", name: "Store", datasetId: stores.id, fieldId: "name" },
        {
          id: "channel",
          name: "Channel",
          datasetId: sales.id,
          fieldId: "channel",
        },
      ],
      measures: [count(sales.id)],
    });
    const filter = (id: string) => ({
      id,
      name: id,
      type: "string",
      mode: "values",
      mappings: [{ modelId, dimensionId: id }],
      defaultValue: null,
    });
    const created = await f.call("POST", "/dashboards", {
      name: "Three filters",
      settings: {
        dataFilters: ["product", "store", "channel"].map(filter),
      },
      slides: [
        {
          widgets: [
            {
              type: "rows",
              x: 0,
              y: 0,
              w: 6,
              h: 4,
              binding: rows({ modelId }, ["product"], {
                filter: {
                  kind: "call",
                  fn: "ne",
                  args: [
                    { kind: "field", fieldId: "product" },
                    { kind: "literal", type: "string", value: "Hats" },
                  ],
                },
              }),
            },
          ],
        },
      ],
    });
    expect(created.statusCode, created.body).toBe(200);
    const board = dashboardResponseSchema.parse(created.json()).dashboard.id;
    const response = await f.call("POST", `/dashboards/${board}/data`, {
      values: {
        store: { kind: "values", values: ["Berlin"] },
        channel: { kind: "values", values: ["web"] },
      },
    });
    expect(response.statusCode, response.body).toBe(200);
    const data = dashboardDataResponseSchema.parse(response.json()).rows[0]!;
    expect(data.error).toBeNull();
    expect(column(data, "product")).toEqual(["Boots"]);
  });

  it("does not read rows widgets for screens that cannot show them", async () => {
    const input = await manual(
      "visits",
      [field("id", "string"), field("page", "string")],
      [{ id: "w1", page: "/home" }],
    );
    const { id: preparationId, ref } = await preparation(
      "Visit pages",
      [input.id],
      ["id", "page"],
    );
    const saved = await save(rows({ table: { ref } }, ["page"]));
    expect(saved.statusCode, saved.body).toBe(200);
    const board = dashboardResponseSchema.parse(saved.json()).dashboard.id;
    const screen = await f.pairScreen(board);
    // No cached output: a read of the widget would evaluate and cache one.
    const cached = async () =>
      (
        await f.admin`
          select count(*)::int as n from data_prepared_generations
          where preparation_id = ${preparationId}`
      )[0]!.n as number;
    await f.admin`
      delete from data_prepared_generations
      where preparation_id = ${preparationId}`;
    const payload = async (query: string) => {
      const response = await f.app.inject({
        method: "GET",
        url: `/v1/device/dashboard${query}`,
        headers: { authorization: `Bearer ${screen.token}` },
      });
      expect(response.statusCode, response.body).toBe(200);
      return response.json() as {
        slides: Array<{ widgets: Array<Record<string, unknown>> }>;
      };
    };
    const older = await payload("?schema=3&features=measure_split,items,state");
    expect(older.slides[0]!.widgets[0]).toMatchObject({ type: "text" });
    expect(await cached()).toBe(0);
    const newer = await payload("?schema=3&features=rows");
    expect(newer.slides[0]!.widgets[0]).toMatchObject({
      type: "rows",
      data: { status: "ok", totalRows: 1 },
    });
    expect(await cached()).toBeGreaterThan(0);
  });
});

describe("consent per personal field (last review of #1021)", () => {
  const stored = (response: { json(): unknown }) =>
    dashboardResponseSchema.parse(response.json()).dashboard.slides[0]!
      .widgets[0]! as unknown as { binding: Record<string, unknown> };

  it("asks for a column's own and its currency's personal fields on a table, by field", async () => {
    const buyers = await manual(
      "buyers",
      [
        field("id", "string"),
        field("email", "string", personal),
        field("amount", "decimal", { unit: "currency", currencyField: "cur" }),
        field("cur", "string", { ...personal, nullable: false }),
      ],
      [{ id: "b1", email: "ada@example.com", amount: "12.50", cur: "EUR" }],
    );
    const source = { table: { ref: buyers.id } };
    // Its own field.
    expect(await previewRows(rows(source, ["email"]))).toMatchObject({
      error: "rows_personal_field_unconfirmed",
      personalColumns: ["email"],
      personalFieldIds: ["email"],
    });
    expect(
      (
        await previewRows(
          rows(source, ["email"], { personalFields: ["email"] }),
        )
      ).error,
    ).toBeNull();
    // An amount shows its currency: that field is the one to confirm.
    expect(
      await previewRows(
        rows(source, ["amount"], { personalFields: ["email"] }),
      ),
    ).toMatchObject({
      error: "rows_personal_field_unconfirmed",
      personalColumns: ["amount"],
      personalFieldIds: ["cur"],
    });
    expect(
      (await previewRows(rows(source, ["amount"], { personalFields: ["cur"] })))
        .error,
    ).toBeNull();
  });

  it("asks for a model dimension's personal label, by field", async () => {
    const contacts = await manual(
      "contacts2",
      [field("id", "string"), field("email", "string", personal)],
      [{ id: "c1", email: "ada@example.com" }],
    );
    const modelId = await model("Contacts 2", {
      datasets: [contacts.id],
      relationships: [],
      dimensions: [
        {
          id: "contact",
          name: "Contact",
          datasetId: contacts.id,
          fieldId: "id",
          labelFieldId: "email",
        },
      ],
      measures: [count(contacts.id)],
    });
    const binding = rows({ modelId }, ["contact"]);
    // Confirming the dimension's own field is not confirming its label,
    // and fields are named with their dataset (#948 review).
    expect(
      await previewRows({
        ...binding,
        personalFields: [`${contacts.id}:id`, "email"],
      }),
    ).toMatchObject({
      error: "rows_personal_field_unconfirmed",
      personalColumns: ["contact"],
      personalFieldIds: [`${contacts.id}:email`],
      personalColumnFields: { contact: [`${contacts.id}:email`] },
    });
    const saved = await save({
      ...binding,
      personalFields: [`${contacts.id}:email`],
    });
    expect(saved.statusCode, saved.body).toBe(200);
  });

  it("refuses a column whose field turned personal upstream after its confirmation went with another column", async () => {
    const v1 = await manual(
      "people2",
      [
        field("id", "string"),
        field("name", "string"),
        field("email", "string", personal),
      ],
      [{ id: "p1", name: "Ada", email: "ada@example.com" }],
    );
    const prep = await f.call("POST", "/data/preparations", {
      name: "People 2",
      graph: {
        version: 1,
        nodes: [
          { id: "source", type: "source", datasetId: v1.id },
          {
            id: "kept",
            type: "select",
            input: "source",
            fields: ["id", "name", "email"],
          },
        ],
        outputs: ["kept"],
      },
    });
    expect(prep.statusCode, prep.body).toBe(200);
    const preparationId = prep.json().preparation.id as string;
    expect(
      (
        await f.call("POST", `/data/preparations/${preparationId}/publish`, {
          version: 1,
        })
      ).statusCode,
    ).toBe(200);
    const source = { table: { ref: `prepared:${preparationId}:kept` } };
    // Confirm the email; add the name; remove the email (and its field).
    expect(
      (await save(rows(source, ["email"], { personalFields: ["email"] })))
        .statusCode,
    ).toBe(200);
    expect(
      (
        await save(
          rows(source, ["email", "name"], { personalFields: ["email"] }),
        )
      ).statusCode,
    ).toBe(200);
    const nameOnly = await save(rows(source, ["name"]));
    expect(nameOnly.statusCode, nameOnly.body).toBe(200);
    const board = dashboardResponseSchema.parse(nameOnly.json()).dashboard.id;
    // The name turns personal upstream: nothing confirmed it.
    const v2 = await manual(
      "people2",
      [field("id", "string"), field("email", "string", personal)],
      [{ id: "p1", email: "ada@example.com" }],
      { ...v1, version: 2 },
    );
    await manual(
      "people2",
      [
        field("id", "string"),
        field("name", "string", personal),
        field("email", "string", personal),
      ],
      [{ id: "p1", name: "Ada", email: "ada@example.com" }],
      { ...v2, version: 3 },
    );
    expect(await read(board)).toMatchObject({
      status: "outage",
      error: "rows_personal_field_unconfirmed",
      personalColumns: ["name"],
      personalFieldIds: ["name"],
    });
    // An earlier confirmation of the email is no confirmation of the name.
    const refused = await save(
      rows(source, ["name"], { personalFields: ["email"] }),
    );
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error).toBe("rows_personal_field_unconfirmed");
    expect(
      (await save(rows(source, ["name"], { personalFields: ["name"] })))
        .statusCode,
    ).toBe(200);
  });

  it("keeps one dataset's confirmation from covering another's field of the same name", async () => {
    const customers = await manual(
      "customers3",
      [field("id", "string"), field("email", "string", personal)],
      [{ id: "c1", email: "ada@example.com" }],
    );
    const suppliers = await manual(
      "suppliers3",
      [field("id", "string"), field("email", "string", personal)],
      [{ id: "c1", email: "acme@example.com" }],
    );
    const modelId = await model("Customers and suppliers", {
      datasets: [customers.id, suppliers.id],
      relationships: [
        {
          id: "same",
          from: { datasetId: customers.id, fieldId: "id" },
          to: { datasetId: suppliers.id, fieldId: "id" },
          cardinality: "many_to_one",
        },
      ],
      dimensions: [
        {
          id: "customer",
          name: "Customer",
          datasetId: customers.id,
          fieldId: "email",
        },
        {
          id: "supplier",
          name: "Supplier",
          datasetId: suppliers.id,
          fieldId: "email",
        },
      ],
      measures: [count(customers.id)],
    });
    const binding = rows({ modelId }, ["customer", "supplier"]);
    // The customers' email confirmed: the suppliers' is not.
    expect(
      await previewRows({
        ...binding,
        personalFields: [`${customers.id}:email`],
      }),
    ).toMatchObject({
      error: "rows_personal_field_unconfirmed",
      personalColumns: ["supplier"],
      personalColumnFields: { supplier: [`${suppliers.id}:email`] },
    });
    const refused = await save({
      ...binding,
      personalFields: [`${customers.id}:email`],
    });
    expect(refused.statusCode).toBe(400);
    // A save says which widget and what to confirm (#948 review).
    expect(refused.json()).toMatchObject({
      error: "rows_personal_field_unconfirmed",
      slideIndex: 0,
      widgetIndex: 0,
      personalColumns: ["supplier"],
      personalFieldIds: [`${suppliers.id}:email`],
    });
    expect(
      (
        await save({
          ...binding,
          personalFields: [`${customers.id}:email`, `${suppliers.id}:email`],
        })
      ).statusCode,
    ).toBe(200);
  });

  it("refuses R1's allowPersonal in requests and ignores it where stored", async () => {
    const legacy = await manual(
      "legacy",
      [field("id", "string"), field("email", "string", personal)],
      [{ id: "l1", email: "ada@example.com" }],
    );
    const binding = rows({ table: { ref: legacy.id } }, ["id", "email"]);
    const request = await save({ ...binding, allowPersonal: true });
    expect(request.statusCode).toBe(400);
    expect(request.json().error).toBe("invalid_request");
    const saved = await save({ ...binding, personalFields: ["email"] });
    expect(saved.statusCode, saved.body).toBe(200);
    const board = dashboardResponseSchema.parse(saved.json()).dashboard.id;
    // As R1 stored it: no list, the flag.
    await withWorkspace(f.db, { workspaceId: f.workspaceId }, (tx) =>
      tx.execute(sql`update dashboard_widgets
        set model_binding = (model_binding - 'personalFields')
          || '{"allowPersonal": true}'::jsonb
        where workspace_id = ${f.workspaceId}
          and dashboard_id = ${board}`),
    );
    expect(await read(board)).toMatchObject({
      status: "outage",
      error: "rows_personal_field_unconfirmed",
      personalColumns: ["email"],
    });
    const view = await f.call("GET", `/dashboards/${board}`);
    expect(view.statusCode, view.body).toBe(200);
    expect(stored(view).binding).not.toHaveProperty("allowPersonal");
  });
});

describe("final review of #1021", () => {
  it("falls back to the last valid rows when a preparation-backed model's evaluation fails now", async () => {
    const v1 = await manual(
      "visitors_fallback",
      [field("id", "string"), field("name", "string", personal)],
      [{ id: "v1", name: "Ada" }],
    );
    const prep = await f.call("POST", "/data/preparations", {
      name: "Visitors kept",
      graph: {
        version: 1,
        nodes: [
          { id: "source", type: "source", datasetId: v1.id },
          {
            id: "kept",
            type: "select",
            input: "source",
            fields: ["id", "name"],
          },
        ],
        outputs: ["kept"],
      },
    });
    expect(prep.statusCode, prep.body).toBe(200);
    const preparationId = prep.json().preparation.id as string;
    expect(
      (
        await f.call("POST", `/data/preparations/${preparationId}/publish`, {
          version: 1,
        })
      ).statusCode,
    ).toBe(200);
    const ref = `prepared:${preparationId}:kept`;
    const modelId = await model("Visitors", {
      datasets: [ref],
      relationships: [],
      dimensions: [
        { id: "name", name: "Name", datasetId: ref, fieldId: "name" },
      ],
      measures: [count(ref)],
    });
    const saved = await save(
      rows({ modelId }, ["name"], { personalFields: [`${ref}:name`] }),
    );
    expect(saved.statusCode, saved.body).toBe(200);
    const board = dashboardResponseSchema.parse(saved.json()).dashboard.id;
    // A successful read leaves a last valid snapshot…
    expect(column(await read(board), "name")).toEqual(["Ada"]);
    // …and the input drops the name: the preparation cannot evaluate now.
    await manual("visitors_fallback", [field("id", "string")], [{ id: "v1" }], {
      ...v1,
      version: 2,
    });
    const fallback = await read(board);
    expect(fallback.error).toBeNull();
    expect(fallback.status).toBe("stale");
    expect(column(fallback, "name")).toEqual(["Ada"]);
  });

  it("copies a dashboard for a template update with an R1 rows widget stored", async () => {
    const legacy = await manual(
      "legacy2",
      [field("id", "string"), field("email", "string", personal)],
      [{ id: "l1", email: "ada@example.com" }],
    );
    const saved = await save(
      rows({ table: { ref: legacy.id } }, ["id", "email"], {
        personalFields: ["email"],
      }),
    );
    expect(saved.statusCode, saved.body).toBe(200);
    const board = dashboardResponseSchema.parse(saved.json()).dashboard.id;
    await withWorkspace(f.db, { workspaceId: f.workspaceId }, (tx) =>
      tx.execute(sql`update dashboard_widgets
        set model_binding = model_binding || '{"allowPersonal": true}'::jsonb
        where workspace_id = ${f.workspaceId}
          and dashboard_id = ${board}`),
    );
    const [ownerRow] = await f.admin<{ user_id: string }[]>`
      select user_id from memberships
      where workspace_id = ${f.workspaceId} and role = 'owner' limit 1`;
    const copied = await withWorkspace(
      f.db,
      { workspaceId: f.workspaceId },
      async (tx) => {
        const source = (await findDashboard(tx, f.workspaceId, board))!;
        return createUpdatedDashboardCopy(
          tx,
          { workspaceId: f.workspaceId, callerId: ownerRow!.user_id },
          {
            sourceId: board,
            name: "Rows (updated)",
            merged: normalizeDashboard(source, {}, new Map()),
            widgetKeys: {},
          },
          {},
        );
      },
    );
    expect(copied.ok, JSON.stringify(copied)).toBe(true);
    if (copied.ok)
      expect(copied.value.dashboard.slides[0]!.widgets[0]!).not.toHaveProperty(
        "binding.allowPersonal",
      );
  });
});

describe("follow-ups of #1021 (#1022)", () => {
  it("checks an R1 rows widget again on the save that drops its allowPersonal", async () => {
    const legacy = await manual(
      "legacy3",
      [field("id", "string"), field("email", "string", personal)],
      [{ id: "l1", email: "ada@example.com" }],
    );
    const saved = await save(
      rows({ table: { ref: legacy.id } }, ["id", "email"], {
        personalFields: ["email"],
      }),
    );
    expect(saved.statusCode, saved.body).toBe(200);
    const board = dashboardResponseSchema.parse(saved.json()).dashboard.id;
    // As R1 stored it: no list, the flag.
    await withWorkspace(f.db, { workspaceId: f.workspaceId }, (tx) =>
      tx.execute(sql`update dashboard_widgets
        set model_binding = (model_binding - 'personalFields')
          || '{"allowPersonal": true}'::jsonb
        where workspace_id = ${f.workspaceId}
          and dashboard_id = ${board}`),
    );
    const dashboard = dashboardResponseSchema.parse(
      (await f.call("GET", `/dashboards/${board}`)).json(),
    ).dashboard;
    const widget = dashboard.slides[0]!.widgets[0]!;
    const put = (slideWidget: object) =>
      f.call("PUT", `/dashboards/${board}`, {
        name: "Rows review, renamed",
        version: dashboard.version,
        projectId: dashboard.projectId,
        settings: dashboard.settings,
        slides: [{ widgets: [slideWidget] }],
      });
    // An unrelated save (the name) sends the binding as read, without the
    // flag: refused, naming the widget and the field to confirm.
    const renamed = await put(widget);
    expect(renamed.statusCode, renamed.body).toBe(400);
    expect(renamed.json()).toMatchObject({
      error: "rows_personal_field_unconfirmed",
      widgetId: widget.id,
      personalColumns: ["email"],
      personalFieldIds: ["email"],
    });
    // Confirmed, it goes through, and the flag is gone.
    const confirmed = await put({
      ...widget,
      binding: {
        ...(widget as { binding: object }).binding,
        personalFields: ["email"],
      },
    });
    expect(confirmed.statusCode, confirmed.body).toBe(200);
    const [row] = await f.admin<{ model_binding: object }[]>`
      select model_binding from dashboard_widgets where id = ${widget.id}`;
    expect(row!.model_binding).not.toHaveProperty("allowPersonal");
    expect(row!.model_binding).toMatchObject({ personalFields: ["email"] });
  });
});

import { readFileSync, writeFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  dashboardDataResponseSchema,
  dashboardResponseSchema,
  deviceDashboardV2ResponseSchema,
  deviceDashboardV3ResponseSchema,
  preparationResponseSchema,
  type RowsWidgetData,
} from "@netrics/contracts";
import { dashboardHasModelWidgets, withWorkspace } from "@netrics/database";

import { addMemberViaInvitation } from "./test-helpers.js";
import {
  createItemsFixture,
  FIXTURE_RETENTION_DAYS,
  PHOTOS,
  type ItemsFixture,
} from "./test-items.js";

// The rows widget (#948, ADR 0032 §7): the rows of a table (its keys keep
// equal rows apart) or the distinct combinations of a model, sorted by a
// column before the limit, as measure cells. Preview, save (field types,
// the personal-field confirmation), the dashboard read under shared
// filters, a viewer's filter values, impact, the device payload behind
// `features=rows` and live screens.

let f: ItemsFixture;
let peopleId: string;
let dashboardId: string;
let rowsWidgetId: string;
let screen: { token: string; deviceId: string };

const LONG_NOTE = "n".repeat(300);

const photoRows = (extra: object = {}) => ({
  source: { table: { ref: f.datasetId } },
  columns: [{ id: "title", label: "Photo" }, { id: "team" }],
  sort: { columnId: "title", direction: "desc" },
  limit: 4,
  ...extra,
});
const teamFilter = (mappings: unknown[], type = "string") => ({
  id: "team",
  name: "Team",
  type,
  mode: "values",
  mappings,
  defaultValue: null,
});

beforeAll(async () => {
  f = await createItemsFixture("rows-widget");
  // A table with money, a personal field, long text and JSON.
  const field = (id: string, type: string, extra: object = {}) => ({
    id,
    name: id,
    type,
    nullable: id !== "id" && id !== "cur",
    classification: "internal",
    ...extra,
  });
  const people = await f.call("POST", "/data/manual", {
    definition: {
      key: "people",
      name: "People",
      version: 1,
      mode: "snapshot",
      grain: "one person",
      retentionDays: FIXTURE_RETENTION_DAYS,
      keyFields: ["id"],
      fields: [
        field("id", "string"),
        field("name", "string"),
        field("email", "string", {
          classification: "personal",
          retentionDays: FIXTURE_RETENTION_DAYS,
        }),
        field("amount", "decimal", { unit: "currency", currencyField: "cur" }),
        field("cur", "string"),
        field("note", "string"),
        field("meta", "json"),
      ],
    },
    records: [
      ["p1", "Ada", "ada@example.com", "12.50", "EUR", LONG_NOTE],
      ["p2", "Bob", "bob@example.com", "7.00", "USD", null],
      ["p3", "Ada", "ada2@example.com", "3.00", "EUR", null],
    ].map(([id, name, email, amount, cur, note]) => ({
      values: { id, name, email, amount, cur, note, meta: { a: 1 } },
    })),
  });
  expect(people.statusCode, people.body).toBe(200);
  peopleId = people.json().datasetId as string;
  const saved = await f.call("POST", "/dashboards", {
    name: "Rows",
    settings: {
      dataFilters: [
        teamFilter([
          { table: f.datasetId, fieldId: "team" },
          { modelId: f.modelId, dimensionId: "team" },
        ]),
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
            title: "Latest photos",
            binding: photoRows(),
          },
        ],
      },
    ],
  });
  expect(saved.statusCode, saved.body).toBe(200);
  const dashboard = dashboardResponseSchema.parse(saved.json()).dashboard;
  dashboardId = dashboard.id;
  rowsWidgetId = dashboard.slides[0]!.widgets[0]!.id;
  screen = await f.pairScreen(dashboardId);
}, 120_000);

afterAll(async () => {
  await f?.close();
});

let members = 0;
async function member(role: "viewer" | "editor") {
  const email = `rows-${role}-${++members}@example.com`;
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

let previews = 0;
async function preview(
  binding: unknown,
  options: { filters?: unknown[]; values?: object; cookie?: string } = {},
) {
  previews += 1;
  const response = await f.call(
    "POST",
    "/dashboards/data/preview",
    {
      filters: options.filters ?? [],
      values: options.values ?? {},
      widgets: [],
      rows: [
        {
          id: `00000000-0000-4000-8000-${String(previews).padStart(12, "0")}`,
          binding,
          options: {},
        },
      ],
    },
    options.cookie,
  );
  return response;
}
async function previewRows(binding: unknown, options = {}) {
  const response = await preview(binding, options);
  expect(response.statusCode, response.body).toBe(200);
  return dashboardDataResponseSchema.parse(response.json()).rows[0]!;
}
/** A column's values, row by row. */
const column = (data: Pick<RowsWidgetData, "rows">, id: string) =>
  data.rows.map((row) => row.cells[id]?.value ?? null);

const save = (binding: unknown, filters: unknown[] = []) =>
  f.call("POST", "/dashboards", {
    name: "Rows check",
    settings: { dataFilters: filters },
    slides: [
      {
        widgets: [{ type: "rows", x: 0, y: 0, w: 6, h: 4, binding }],
      },
    ],
  });
const refusal = async (response: Awaited<ReturnType<typeof save>>) => {
  expect(response.statusCode, response.body).toBe(400);
  return (response.json() as { error: string }).error;
};

describe("rows widget (#948)", () => {
  it("previews a table's rows, sorted by a column before the limit", async () => {
    const data = await previewRows(photoRows());
    expect(data.error).toBeNull();
    expect(data.status).toBe("ok");
    expect(data.columns).toEqual([
      { id: "title", name: "Photo", type: "string", format: null },
      { id: "team", name: "team", type: "string", format: null },
    ]);
    expect(column(data, "title")).toEqual(["f", "e", "d", "c"]);
    expect(column(data, "team")).toEqual(["blue", "red", "blue", "red"]);
    expect(data.rows[0]!.cells.title).toEqual({
      value: "f",
      type: "string",
      status: "ok",
    });
    // Every photo counts, also those past the limit; the table's key keeps
    // them apart, so they are rows, not combinations.
    expect(data.totalRows).toBe(PHOTOS.length);
    expect(data.distinct).toBe(false);
  });

  it("keeps equal rows of a keyed table apart, and groups a model's combinations", async () => {
    const people = await previewRows({
      source: { table: { ref: peopleId } },
      columns: [{ id: "name" }],
      sort: { columnId: "name", direction: "asc" },
    });
    expect(people.error).toBeNull();
    // Two people called Ada are two rows (the default limit is 10).
    expect(column(people, "name")).toEqual(["Ada", "Ada", "Bob"]);
    expect(people.distinct).toBe(false);
    // A model has no row key: distinct combinations, labelled as such.
    const teams = await previewRows({
      source: { modelId: f.modelId },
      columns: [{ id: "team" }],
      sort: { columnId: "team", direction: "asc" },
    });
    expect(teams.error).toBeNull();
    expect(column(teams, "team")).toEqual(["blue", "red"]);
    expect(teams.totalRows).toBe(2);
    expect(teams.distinct).toBe(true);
  });

  it("carries amounts with their currency, and cuts text at 200 characters", async () => {
    const data = await previewRows({
      source: { table: { ref: peopleId } },
      columns: [{ id: "amount", format: { kind: "currency" } }, { id: "note" }],
      sort: { columnId: "amount", direction: "desc" },
    });
    expect(data.error).toBeNull();
    expect(data.columns[0]).toEqual({
      id: "amount",
      name: "amount",
      type: "decimal",
      format: { kind: "currency" },
    });
    expect(data.rows.map((row) => row.cells.amount)).toEqual([
      {
        value: "12.50",
        type: "decimal",
        unit: "currency",
        currency: "EUR",
        status: "ok",
      },
      {
        value: "7.00",
        type: "decimal",
        unit: "currency",
        currency: "USD",
        status: "ok",
      },
      {
        value: "3.00",
        type: "decimal",
        unit: "currency",
        currency: "EUR",
        status: "ok",
      },
    ]);
    const note = data.rows[0]!.cells.note!.value as string;
    expect([...note]).toHaveLength(200);
    expect(note.endsWith("…")).toBe(true);
    expect(data.rows[1]!.cells.note).toEqual({
      value: null,
      type: "string",
      status: "missing",
    });
  });

  it("shows personal fields only after an explicit confirmation", async () => {
    const binding = {
      source: { table: { ref: peopleId } },
      columns: [{ id: "name" }, { id: "email" }],
      sort: { columnId: "name", direction: "asc" },
    };
    expect(await refusal(await save(binding))).toBe(
      "rows_personal_field_unconfirmed",
    );
    const unconfirmed = await previewRows(binding);
    expect(unconfirmed.status).toBe("outage");
    expect(unconfirmed.error).toBe("rows_personal_field_unconfirmed");
    expect(unconfirmed.rows).toEqual([]);
    // The columns to confirm, for the Studio to name (#948 review).
    expect(unconfirmed.personalColumns).toEqual(["email"]);
    // Another field confirmed is not this one.
    expect(
      await refusal(await save({ ...binding, personalFields: ["name"] })),
    ).toBe("rows_personal_field_unconfirmed");
    const confirmed = await save({ ...binding, personalFields: ["email"] });
    expect(confirmed.statusCode, confirmed.body).toBe(200);
    expect(
      column(
        await previewRows({ ...binding, personalFields: ["email"] }),
        "email",
      ),
    ).toEqual(["ada2@example.com", "ada@example.com", "bob@example.com"]);
  });

  it("asks for the confirmation on a model's or a preparation's personal field too", async () => {
    const model = await f.call("POST", "/data/models", {
      name: "People",
      definition: {
        version: 1,
        datasets: [peopleId],
        relationships: [],
        dimensions: ["name", "email"].map((id) => ({
          id,
          name: id,
          datasetId: peopleId,
          fieldId: id,
        })),
        measures: [
          {
            id: "people",
            name: "People",
            kind: "aggregate",
            datasetId: peopleId,
            aggregate: { id: "people", name: "people", op: "count" },
          },
        ],
      },
    });
    expect(model.statusCode, model.body).toBe(200);
    const { id: modelId, version } = model.json().model;
    expect(
      (await f.call("POST", `/data/models/${modelId}/publish`, { version }))
        .statusCode,
    ).toBe(200);
    // The catalogue says which fields a column shows and whether one is
    // personal as published, for the Studio's confirmation (#948 review).
    const catalogue = await f.call("GET", "/dashboards/published-models");
    expect(catalogue.statusCode, catalogue.body).toBe(200);
    const dimensions = (
      catalogue.json() as {
        models: Array<{
          modelId: string;
          dimensions: Array<{
            id: string;
            displayedFieldIds?: string[];
            personal?: boolean;
          }>;
        }>;
      }
    ).models.find((entry) => entry.modelId === modelId)!.dimensions;
    expect(
      dimensions.map(({ id, displayedFieldIds, personal }) => ({
        id,
        displayedFieldIds,
        personal,
      })),
    ).toEqual([
      { id: "name", displayedFieldIds: ["name"], personal: false },
      { id: "email", displayedFieldIds: ["email"], personal: true },
    ]);
    const prep = await f.call("POST", "/data/preparations", {
      name: "Emails",
      graph: {
        version: 1,
        nodes: [
          { id: "source", type: "source", datasetId: peopleId },
          {
            id: "kept",
            type: "select",
            input: "source",
            fields: ["name", "email"],
          },
        ],
        outputs: ["kept"],
      },
    });
    expect(prep.statusCode, prep.body).toBe(200);
    const preparationId = preparationResponseSchema.parse(prep.json())
      .preparation.id;
    expect(
      (
        await f.call("POST", `/data/preparations/${preparationId}/publish`, {
          version: 1,
        })
      ).statusCode,
    ).toBe(200);
    for (const source of [
      { modelId },
      { table: { ref: `prepared:${preparationId}:kept` } },
    ]) {
      const binding = {
        source,
        columns: [{ id: "email" }],
        sort: { columnId: "email", direction: "asc" },
      };
      expect(await refusal(await save(binding))).toBe(
        "rows_personal_field_unconfirmed",
      );
      expect((await previewRows(binding)).personalColumns).toEqual(["email"]);
      const confirmed = await previewRows({
        ...binding,
        personalFields: (await previewRows(binding)).personalFieldIds,
      });
      expect(confirmed.error).toBeNull();
      expect(column(confirmed, "email")).toEqual([
        "ada2@example.com",
        "ada@example.com",
        "bob@example.com",
      ]);
    }
  });

  it("stores a table source's field types and no model; a model source names its model", async () => {
    const response = await f.call("GET", `/dashboards/${dashboardId}`);
    const widget = dashboardResponseSchema.parse(response.json()).dashboard
      .slides[0]!.widgets[0]!;
    expect(widget).toMatchObject({
      type: "rows",
      binding: {
        ...photoRows(),
        exclusions: [],
        fieldTypes: { title: "string", team: "string", id: "string" },
      },
    });
    const [row] = await f.admin`
      select model_id from dashboard_widgets where id = ${rowsWidgetId}`;
    expect(row!.model_id).toBeNull();
    // A rows widget on a table makes the dashboard semantic (no payload cache).
    expect(
      await withWorkspace(f.db, { workspaceId: f.workspaceId }, (tx) =>
        dashboardHasModelWidgets(tx, f.workspaceId, dashboardId),
      ),
    ).toBe(true);
    const onModel = await save({
      source: { modelId: f.modelId },
      columns: [{ id: "team" }],
      sort: { columnId: "team", direction: "asc" },
      fieldTypes: { team: "string" },
    });
    expect(onModel.statusCode, onModel.body).toBe(200);
    const saved = dashboardResponseSchema.parse(onModel.json()).dashboard
      .slides[0]!.widgets[0]!;
    expect(saved).toMatchObject({ type: "rows" });
    expect((saved as { binding: object }).binding).not.toHaveProperty(
      "fieldTypes",
    );
    const [model] = await f.admin`
      select model_id from dashboard_widgets where id = ${saved.id}`;
    expect(model!.model_id).toBe(f.modelId);
  });

  it("refuses invalid rows bindings on save", async () => {
    // A field the table does not have, a JSON column, a sort that is no
    // column, a dimension the model does not have.
    expect(
      await refusal(
        await save(
          photoRows({
            columns: [{ id: "gone" }],
            sort: { columnId: "gone", direction: "asc" },
          }),
        ),
      ),
    ).toBe("table_field_not_found");
    expect(
      await refusal(
        await save({
          source: { table: { ref: peopleId } },
          columns: [{ id: "meta" }],
          sort: { columnId: "meta", direction: "asc" },
        }),
      ),
    ).toBe("rows_column_invalid");
    expect(
      await refusal(
        await save(
          photoRows({ sort: { columnId: "caption", direction: "asc" } }),
        ),
      ),
    ).toBe("rows_sort_invalid");
    expect(
      await refusal(
        await save({
          source: { modelId: f.modelId },
          columns: [{ id: "nope" }],
          sort: { columnId: "nope", direction: "asc" },
        }),
      ),
    ).toBe("model_dimension_not_found");
    // A shared filter mapped to a table field of another type, or one that
    // maps neither source nor is excluded.
    expect(
      await refusal(
        await save(photoRows(), [
          teamFilter([{ table: f.datasetId, fieldId: "team" }], "date"),
        ]),
      ),
    ).toBe("dashboard_filter_type_changed");
    expect(
      await refusal(
        await save(photoRows(), [
          teamFilter([{ modelId: f.modelId, dimensionId: "team" }]),
        ]),
      ),
    ).toBe("dashboard_filter_not_applicable");
    // The contract's bounds: 1–8 columns, a limit of 1–50.
    const nine = Array.from({ length: 9 }, (_, i) => ({ id: `c${i}` }));
    expect((await save(photoRows({ columns: nine }))).statusCode).toBe(400);
    expect((await save(photoRows({ limit: 51 }))).statusCode).toBe(400);
  });

  it("applies shared filters on a table and a model, for viewers too", async () => {
    const viewer = await member("viewer");
    const read = async (values: object, cookie = f.owner) => {
      const response = await f.call(
        "POST",
        `/dashboards/${dashboardId}/data`,
        { values },
        cookie,
      );
      expect(response.statusCode, response.body).toBe(200);
      return dashboardDataResponseSchema.parse(response.json()).rows[0]!;
    };
    const red = await read({ team: { kind: "values", values: ["red"] } });
    expect(column(red, "title")).toEqual(["e", "c", "a"]);
    expect(red.totalRows).toBe(3);
    const viewed = await read({}, viewer);
    expect(column(viewed, "title")).toEqual(["f", "e", "d", "c"]);
    // A model source follows its mapping.
    const filter = teamFilter([{ modelId: f.modelId, dimensionId: "team" }]);
    const teams = await previewRows(
      {
        source: { modelId: f.modelId },
        columns: [{ id: "team" }, { id: "title" }],
        sort: { columnId: "title", direction: "asc" },
      },
      {
        filters: [filter],
        values: { team: { kind: "values", values: ["blue"] } },
      },
    );
    expect(column(teams, "title")).toEqual(["b", "d", "f"]);
    // Unsaved widgets read raw data: viewers may not preview them.
    expect((await preview(photoRows(), { cookie: viewer })).statusCode).toBe(
      403,
    );
  });

  it("offers a viewer the filter values its rows widgets can show", async () => {
    const viewer = await member("viewer");
    const values = await f.call(
      "POST",
      `/dashboards/${dashboardId}/filters/team/values`,
      {},
      viewer,
    );
    expect(values.statusCode, values.body).toBe(200);
    expect(values.json()).toEqual({
      values: ["blue", "red"],
      total: 2,
      offset: 0,
    });
    // Under a widget's own filter: a model-bound rows widget on red photos.
    const saved = await f.call("POST", "/dashboards", {
      name: "Red rows",
      settings: {
        dataFilters: [
          teamFilter([{ modelId: f.modelId, dimensionId: "team" }]),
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
              binding: {
                source: { modelId: f.modelId },
                columns: [{ id: "title" }],
                sort: { columnId: "title", direction: "asc" },
                filter: {
                  kind: "call",
                  fn: "eq",
                  args: [
                    { kind: "field", fieldId: "team" },
                    { kind: "literal", type: "string", value: "red" },
                  ],
                },
              },
            },
          ],
        },
      ],
    });
    expect(saved.statusCode, saved.body).toBe(200);
    const red = dashboardResponseSchema.parse(saved.json()).dashboard.id;
    const listed = await f.call(
      "POST",
      `/dashboards/${red}/filters/team/values`,
      {},
      viewer,
    );
    expect(listed.json()).toEqual({ values: ["red"], total: 1, offset: 0 });
  });

  it("sends rows to screens that ask for them, a text to others", async () => {
    const payload = async (query: string) => {
      const response = await f.app.inject({
        method: "GET",
        url: `/v1/device/dashboard${query}`,
        headers: { authorization: `Bearer ${screen.token}` },
      });
      expect(response.statusCode, response.body).toBe(200);
      return response.json() as {
        version: string;
        slides: Array<{ widgets: Array<Record<string, unknown>> }>;
      };
    };
    for (const schema of ["2", "3"] as const) {
      const body = await payload(`?schema=${schema}&features=rows`);
      expect(
        (schema === "3"
          ? deviceDashboardV3ResponseSchema
          : deviceDashboardV2ResponseSchema
        ).parse(body),
      ).toEqual(body);
      const widget = body.slides[0]!.widgets[0]!;
      expect(widget).toMatchObject({
        type: "rows",
        id: rowsWidgetId,
        label: "Latest photos",
        options: {},
        data: {
          status: "ok",
          totalRows: 6,
          distinct: false,
          columns: [
            { id: "title", name: "Photo", type: "string", format: null },
            { id: "team", name: "team", type: "string", format: null },
          ],
        },
      });
      expect(column(widget.data as RowsWidgetData, "title")).toEqual([
        "f",
        "e",
        "d",
        "c",
      ]);
      // No error or exclusions on screens.
      expect(widget.data).not.toHaveProperty("error");
      if (schema === "3") expect(widget.min).toEqual({ w: 4, h: 3 });
      expect(body.version).not.toMatch(/-norows$/);
    }
    for (const schema of ["2", "3"] as const) {
      const body = await payload(
        `?schema=${schema}&features=measure_split,items,state`,
      );
      expect(body.slides[0]!.widgets[0]).toMatchObject({
        type: "text",
        id: rowsWidgetId,
        label: "Latest photos",
        text: "Update netrics TV to show these rows.",
      });
      if (schema === "2") expect(body.version).toMatch(/-norows$/);
    }
  });

  it("follows a screen's fixed scope", async () => {
    const scoped = await f.pairScreen(dashboardId);
    const patch = (scope: unknown) =>
      f.app.inject({
        method: "PATCH",
        url: `/v1/workspaces/${f.workspaceId}/devices/${scoped.deviceId}`,
        headers: { cookie: f.owner },
        payload: { scope },
      });
    // A scope on a filter the rows widget follows is applicable.
    const set = await patch({
      values: { team: { kind: "values", values: ["blue"] } },
    });
    expect(set.statusCode, set.body).toBe(200);
    const response = await f.app.inject({
      method: "GET",
      url: "/v1/device/dashboard?schema=3&features=rows",
      headers: { authorization: `Bearer ${scoped.token}` },
    });
    expect(response.statusCode, response.body).toBe(200);
    const widget = (
      response.json() as {
        slides: Array<{ widgets: Array<{ data: RowsWidgetData }> }>;
      }
    ).slides[0]!.widgets[0]!;
    expect(column(widget.data, "team")).toEqual(["blue", "blue", "blue"]);
    expect(widget.data.totalRows).toBe(3);
  });

  it("serves the payload the netrics TV fixture records", async () => {
    // NetricsKit decodes and draws this widget (RowsWidgetTests, #948 R3);
    // `pnpm fixtures:tv` rewrites the file when the payload changes on
    // purpose. The query is the one netrics TV sends.
    const saved = await f.call("POST", "/dashboards", {
      name: "Rows on TV",
      slides: [
        {
          widgets: [
            {
              type: "rows",
              x: 0,
              y: 0,
              w: 6,
              h: 4,
              title: "People",
              binding: {
                source: { table: { ref: peopleId } },
                columns: [
                  { id: "name", label: "Name" },
                  { id: "amount", format: { kind: "currency" } },
                  { id: "note" },
                ],
                sort: { columnId: "amount", direction: "desc" },
                limit: 2,
              },
            },
          ],
        },
      ],
    });
    expect(saved.statusCode, saved.body).toBe(200);
    const id = dashboardResponseSchema.parse(saved.json()).dashboard.id;
    const tv = await f.pairScreen(id);
    const response = await f.app.inject({
      method: "GET",
      url: "/v1/device/dashboard?schema=3&features=measure_split,items,state,rows",
      headers: { authorization: `Bearer ${tv.token}` },
    });
    expect(response.statusCode, response.body).toBe(200);
    const body = deviceDashboardV3ResponseSchema.parse(response.json());
    // Ids and times change on every run: the widget alone, with a fixed id
    // and without its freshness (decoded by its own tests); the retention
    // deadline (the personal e-mail's 90 days, ADR 0022) moved to a fixed
    // instant far ahead.
    const { freshness: _freshness, ...data } = (
      body.slides[0]!.widgets[0] as { data: Record<string, unknown> }
    ).data;
    expect(data.expiresAt).toEqual(expect.any(String));
    const widget = {
      ...body.slides[0]!.widgets[0]!,
      id: "00000000-0000-4000-8000-000000000948",
      data: { ...data, expiresAt: "2099-01-01T00:00:00.000Z" },
    };
    const file = new URL(
      "../../netrics-tv/fixtures/rows-widget-device.json",
      import.meta.url,
    );
    const text = `${JSON.stringify(widget, null, 2)}\n`;
    if (process.env.UPDATE_TV_FIXTURES) writeFileSync(file, text);
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual(widget);
  });

  it("carries its source's retention deadline to screens and the data read", async () => {
    // ADR 0022: rows are a derived copy, so a screen playing a cached
    // payload offline drops them at the source's deadline (#539).
    const listed = await f.call("GET", "/data/sources");
    expect(listed.statusCode, listed.body).toBe(200);
    const sources = (
      listed.json() as {
        sources: Array<{ id: string; expiresAt: string | null }>;
      }
    ).sources;
    const deadline = sources.find((s) => s.id === peopleId)?.expiresAt;
    expect(deadline).toEqual(expect.any(String));
    const binding = {
      source: { table: { ref: peopleId } },
      columns: [{ id: "name" }],
      sort: { columnId: "name", direction: "asc" },
    };
    expect((await previewRows(binding)).expiresAt).toBe(deadline);
    const saved = await save(binding);
    expect(saved.statusCode, saved.body).toBe(200);
    const tv = await f.pairScreen(
      dashboardResponseSchema.parse(saved.json()).dashboard.id,
    );
    const response = await f.app.inject({
      method: "GET",
      url: "/v1/device/dashboard?schema=3&features=rows",
      headers: { authorization: `Bearer ${tv.token}` },
    });
    expect(response.statusCode, response.body).toBe(200);
    const body = deviceDashboardV3ResponseSchema.parse(response.json());
    const widget = body.slides[0]!.widgets[0] as unknown as {
      data: RowsWidgetData;
    };
    expect(widget.data.expiresAt).toBe(deadline);
    // A source without a deadline sends none.
    const photos = sources.find((s) => s.id === f.datasetId)?.expiresAt;
    if (photos === null)
      expect(await previewRows(photoRows())).not.toHaveProperty("expiresAt");
  });

  it("shows a failed refresh as its error state", async () => {
    const missing = await previewRows({
      ...photoRows(),
      source: { table: { ref: "00000000-0000-4000-8000-0000000000ff" } },
    });
    expect(missing).toMatchObject({
      status: "outage",
      error: "data_source_not_found",
      rows: [],
      totalRows: 0,
    });
  });

  it("counts in a preparation's impact and keeps it from being deleted", async () => {
    const prep = await f.call("POST", "/data/preparations", {
      name: "Photo titles",
      graph: {
        version: 1,
        nodes: [
          { id: "source", type: "source", datasetId: f.datasetId },
          {
            id: "kept",
            type: "select",
            input: "source",
            fields: ["id", "title"],
          },
        ],
        outputs: ["kept"],
      },
    });
    expect(prep.statusCode, prep.body).toBe(200);
    const preparationId = preparationResponseSchema.parse(prep.json())
      .preparation.id;
    const published = await f.call(
      "POST",
      `/data/preparations/${preparationId}/publish`,
      { version: 1 },
    );
    expect(published.statusCode, published.body).toBe(200);
    const binding = {
      source: { table: { ref: `prepared:${preparationId}:kept`, version: 1 } },
      columns: [{ id: "title" }],
      sort: { columnId: "title", direction: "asc" },
      limit: 2,
    };
    // A preparation's output declares no key: distinct combinations.
    const data = await previewRows(binding);
    expect(data.error).toBeNull();
    expect(column(data, "title")).toEqual(["a", "b"]);
    expect(data.distinct).toBe(true);
    const saved = await save(binding);
    expect(saved.statusCode, saved.body).toBe(200);
    const dashboard = dashboardResponseSchema.parse(saved.json()).dashboard;
    const impact = await f.call(
      "GET",
      `/data/preparations/${preparationId}/impact`,
    );
    expect(impact.statusCode, impact.body).toBe(200);
    expect(
      (
        impact.json() as {
          dashboards: Array<{ id: string; widgets: unknown[] }>;
        }
      ).dashboards,
    ).toEqual([
      expect.objectContaining({
        id: dashboard.id,
        widgets: [
          {
            id: dashboard.slides[0]!.widgets[0]!.id,
            type: "rows",
            title: null,
          },
        ],
      }),
    ]);
    const deleted = await f.app.inject({
      method: "DELETE",
      url: `/v1/workspaces/${f.workspaceId}/data/preparations/${preparationId}`,
      headers: { cookie: f.owner },
    });
    expect(deleted.statusCode, deleted.body).toBe(409);
    expect(JSON.stringify(deleted.json())).toContain(dashboard.id);
  });

  it("wakes waiting screens when a rows widget changes or its table gets new rows", async () => {
    const notified: string[] = [];
    const listener = await f.admin.listen("netrics_screens", (payload) => {
      notified.push(payload);
    });
    try {
      // The dashboard_widgets trigger (ADR 0031).
      await f.admin`
        update dashboard_widgets set title = 'Photos' where id = ${rowsWidgetId}`;
      await expect
        .poll(() => notified.includes(f.workspaceId), { timeout: 5000 })
        .toBe(true);
      notified.length = 0;
      // The data_generations trigger.
      await f.writePhotos(
        PHOTOS.map((photo, index) => ({
          ...photo,
          team: "red",
          day: `2026-11-0${index + 1}`,
        })),
      );
      await expect
        .poll(() => notified.includes(f.workspaceId), { timeout: 5000 })
        .toBe(true);
      const response = await f.call("POST", `/dashboards/${dashboardId}/data`, {
        values: {},
      });
      const rows = dashboardDataResponseSchema.parse(response.json()).rows[0]!;
      expect(column(rows, "team")).toEqual(["red", "red", "red", "red"]);
    } finally {
      await listener.unlisten();
    }
  });
});

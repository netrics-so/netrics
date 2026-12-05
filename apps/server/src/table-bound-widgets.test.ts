import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  dashboardDataResponseSchema,
  dashboardResponseSchema,
  dataHistoryResponseSchema,
  dataSourcesResponseSchema,
  deviceDashboardV2ResponseSchema,
  deviceDashboardV3ResponseSchema,
  preparationResponseSchema,
  publishedModelCatalogSchema,
} from "@netrics/contracts";

import { sql } from "drizzle-orm";
import {
  adminSetDataPolicy,
  dashboardHasModelWidgets,
  withWorkspace,
} from "@netrics/database";
import {
  tableModelId,
  tableSourceRelease,
  withQueryTimeout,
} from "./dashboards/table-measure.js";
import { addMemberViaInvitation } from "./test-helpers.js";
import { createItemsFixture, PHOTOS, type ItemsFixture } from "./test-items.js";

// Measure widgets bound directly to a table (#947, ADR 0032): the Studio
// preview, saving (field types recorded, filter mappings checked), the
// dashboard read with a shared filter mapped to a table field, the
// field-value search, the device payload (a model id old TV builds
// decode), a changed field, impact and live screens.

let f: ItemsFixture;
let dashboardId: string;
let widgetId: string;
let screen: { token: string; deviceId: string };
let preparationId: string;

const UUID_V5 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const byTeam = () => ({
  table: { ref: f.datasetId },
  values: [{ op: "count" }],
  groupBy: ["team"],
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
  f = await createItemsFixture("table-bound");
  const prep = await f.call("POST", "/data/preparations", {
    name: "Photo teams",
    graph: {
      version: 1,
      nodes: [
        { id: "source", type: "source", datasetId: f.datasetId },
        { id: "kept", type: "select", input: "source", fields: ["id", "team"] },
      ],
      outputs: ["kept"],
    },
  });
  expect(prep.statusCode, prep.body).toBe(200);
  preparationId = preparationResponseSchema.parse(prep.json()).preparation.id;
  const published = await f.call(
    "POST",
    `/data/preparations/${preparationId}/publish`,
    { version: 1 },
  );
  expect(published.statusCode, published.body).toBe(200);
  const saved = await f.call("POST", "/dashboards", {
    name: "Teams",
    settings: {
      dataFilters: [teamFilter([{ table: f.datasetId, fieldId: "team" }])],
    },
    slides: [
      {
        widgets: [
          {
            type: "measure",
            x: 0,
            y: 0,
            w: 6,
            h: 4,
            title: "Photos per team",
            binding: byTeam(),
            options: { view: "table", limit: 20 },
          },
        ],
      },
    ],
  });
  expect(saved.statusCode, saved.body).toBe(200);
  const dashboard = dashboardResponseSchema.parse(saved.json()).dashboard;
  dashboardId = dashboard.id;
  widgetId = dashboard.slides[0]!.widgets[0]!.id;
  screen = await f.pairScreen(dashboardId);
}, 120_000);

afterAll(async () => {
  await f?.close();
});

let members = 0;
/** A new member of the workspace with `role`: their session cookie. */
async function member(role: "viewer" | "editor") {
  const email = `table-bound-${role}-${++members}@example.com`;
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

const counts = (data: {
  result: { rows: Array<{ dimensions: object; measures: object }> } | null;
}) =>
  Object.fromEntries(
    (data.result?.rows ?? []).map((row) => [
      (row.dimensions as Record<string, unknown>).team,
      (row.measures as Record<string, { value: unknown }>).v1?.value,
    ]),
  );

describe("table-bound measure widgets (#947)", () => {
  it("previews an unsaved table binding through the semantic engine", async () => {
    const response = await f.call("POST", "/dashboards/data/preview", {
      filters: [],
      widgets: [
        {
          id: "11111111-1111-4111-8111-111111111111",
          binding: byTeam(),
          options: { view: "table", limit: 20 },
        },
      ],
    });
    expect(response.statusCode, response.body).toBe(200);
    const [widget] = dashboardDataResponseSchema.parse(response.json()).widgets;
    expect(widget!.error).toBeNull();
    expect(counts(widget!)).toEqual({ red: 3, blue: 3 });
    // A deterministic model id, the table's name, only its own measures and
    // grouped fields; no release.
    expect(widget!.metadata).toEqual({
      modelId: tableModelId(f.datasetId),
      modelName: "Photos",
      // A row count is a count (#959).
      measures: [
        {
          id: "v1",
          name: "Photos",
          type: "integer",
          format: { kind: "count" },
        },
      ],
      dimensions: [{ id: "team", name: "team", type: "string" }],
    });
    expect(widget!.metadata!.modelId).toMatch(UUID_V5);
    expect(widget!.result!.releaseId).toBeNull();
    // A widget's own period reads the date field it names.
    const period = await f.call("POST", "/dashboards/data/preview", {
      filters: [],
      widgets: [
        {
          id: "22222222-2222-4222-8222-222222222222",
          binding: { ...byTeam(), groupBy: [], dateFieldId: "taken_at" },
          options: { view: "value", limit: 20, period: "last_7_days" },
        },
      ],
    });
    const [dated] = dashboardDataResponseSchema.parse(period.json()).widgets;
    expect(dated!.error).toBeNull();
    // Nov 4–10 of the photos taken Nov 1–6.
    expect(dated!.result!.rows[0]!.measures.v1!.value).toBe(3);
    // Without a date field there is no period.
    const undated = await f.call("POST", "/dashboards/data/preview", {
      filters: [],
      widgets: [
        {
          id: "33333333-3333-4333-8333-333333333333",
          binding: { ...byTeam(), groupBy: [] },
          options: { view: "value", limit: 20, period: "last_7_days" },
        },
      ],
    });
    expect(
      dashboardDataResponseSchema.parse(undated.json()).widgets[0]!.error,
    ).toBe("dashboard_measure_period_unsupported");
  });

  it("stores the field types it reads and no model", async () => {
    const response = await f.call("GET", `/dashboards/${dashboardId}`);
    const widget = dashboardResponseSchema.parse(response.json()).dashboard
      .slides[0]!.widgets[0]!;
    expect(widget).toMatchObject({
      type: "measure",
      binding: { ...byTeam(), fieldTypes: { team: "string" }, exclusions: [] },
    });
    const [row] = await f.admin`
      select model_id from dashboard_widgets where id = ${widgetId}`;
    expect(row!.model_id).toBeNull();
  });

  it("refuses invalid table bindings and mappings on save", async () => {
    const save = (binding: unknown, filters: unknown[] = []) =>
      f.call("POST", "/dashboards", {
        name: "Invalid",
        settings: { dataFilters: filters },
        slides: [
          {
            widgets: [
              {
                type: "measure",
                x: 0,
                y: 0,
                w: 6,
                h: 4,
                binding,
                options: { view: "value", limit: 20 },
              },
            ],
          },
        ],
      });
    const code = async (response: Awaited<ReturnType<typeof save>>) => {
      expect(response.statusCode, response.body).toBe(400);
      return (response.json() as { error: string }).error;
    };
    // A sum of text, a field the table does not have, an observation catalogue.
    expect(
      await code(
        await save({ ...byTeam(), values: [{ op: "sum", fieldId: "team" }] }),
      ),
    ).toBe("table_binding_aggregate_unsupported");
    expect(
      await code(
        await save({ ...byTeam(), values: [{ op: "max", fieldId: "gone" }] }),
      ),
    ).toBe("table_field_not_found");
    expect(
      await code(
        await save({
          ...byTeam(),
          table: { ref: `resources:${f.workspaceId}` },
        }),
      ),
    ).toBe("table_binding_source_unsupported");
    // A shared filter mapped to a table field of another type.
    expect(
      await code(
        await save({ ...byTeam(), groupBy: [] }, [
          teamFilter([{ table: f.datasetId, fieldId: "team" }], "date"),
        ]),
      ),
    ).toBe("dashboard_filter_type_changed");
    // A filter that maps neither the table nor is excluded.
    expect(
      await code(
        await save({ ...byTeam(), groupBy: [] }, [
          teamFilter([{ modelId: f.modelId, dimensionId: "team" }]),
        ]),
      ),
    ).toBe("dashboard_filter_not_applicable");
  });

  it("applies a shared filter through its table mapping and lists the field's values", async () => {
    const read = async (values: object) => {
      const response = await f.call("POST", `/dashboards/${dashboardId}/data`, {
        values,
      });
      expect(response.statusCode, response.body).toBe(200);
      return dashboardDataResponseSchema.parse(response.json()).widgets[0]!;
    };
    expect(counts(await read({}))).toEqual({ red: 3, blue: 3 });
    const red = await read({ team: { kind: "values", values: ["red"] } });
    expect(counts(red)).toEqual({ red: 3 });
    expect(red.scope).toEqual(["Team: red"]);
    const values = await f.call("POST", "/dashboards/tables/values", {
      table: { ref: f.datasetId },
      fieldId: "team",
      search: "",
    });
    expect(values.statusCode, values.body).toBe(200);
    expect(values.json()).toEqual({
      values: ["blue", "red"],
      total: 2,
      offset: 0,
    });
    const missing = await f.call("POST", "/dashboards/tables/values", {
      table: { ref: f.datasetId },
      fieldId: "gone",
    });
    expect(missing.statusCode).toBe(404);
  });

  it("sends the widget to screens with a model id released TV builds decode", async () => {
    for (const schema of [2, 3] as const) {
      const response = await f.app.inject({
        method: "GET",
        url: `/v1/device/dashboard?schema=${schema}`,
        headers: { authorization: `Bearer ${screen.token}` },
      });
      expect(response.statusCode, response.body).toBe(200);
      const body = response.json();
      expect(
        (schema === 3
          ? deviceDashboardV3ResponseSchema
          : deviceDashboardV2ResponseSchema
        ).parse(body),
      ).toEqual(body);
      const widget = (
        body as {
          slides: Array<{
            widgets: Array<{
              id: string;
              type: string;
              label: string;
              measureIds: string[];
              groupBy: string[];
              data: {
                error: string | null;
                metadata: { modelId: string; measures: unknown[] };
                result: { rows: unknown[] };
              };
            }>;
          }>;
        }
      ).slides[0]!.widgets.find((widget) => widget.id === widgetId)!;
      expect(widget).toMatchObject({
        type: "measure",
        label: "Photos per team",
        measureIds: ["v1"],
        groupBy: ["team"],
      });
      expect(widget.data.error).toBeNull();
      expect(widget.data.metadata.modelId).toBe(tableModelId(f.datasetId));
      expect(widget.data.metadata.modelId).toMatch(UUID_V5);
      expect(counts(widget.data as never)).toEqual({ red: 3, blue: 3 });
    }
  });

  it("fails with table_field_changed when a field it was saved against changed", async () => {
    const [row] = await f.admin`
      select model_binding from dashboard_widgets where id = ${widgetId}`;
    const binding = row!.model_binding as Record<string, unknown>;
    try {
      await f.admin`
        update dashboard_widgets
        set model_binding = ${f.admin.json({
          ...binding,
          fieldTypes: { team: "integer" },
        })}
        where id = ${widgetId}`;
      const response = await f.call("POST", `/dashboards/${dashboardId}/data`, {
        values: {},
      });
      const widget = dashboardDataResponseSchema.parse(response.json())
        .widgets[0]!;
      expect(widget).toMatchObject({
        error: "table_field_changed",
        status: "outage",
        result: null,
      });
    } finally {
      await f.admin`
        update dashboard_widgets set model_binding = ${f.admin.json(binding as never)}
        where id = ${widgetId}`;
    }
  });

  it("reads a preparation's output, at a pinned version, and counts in its impact", async () => {
    const ref = `prepared:${preparationId}:kept`;
    const response = await f.call("POST", "/dashboards/data/preview", {
      filters: [],
      widgets: [
        {
          id: "44444444-4444-4444-8444-444444444444",
          binding: { ...byTeam(), table: { ref, version: 1 } },
          options: { view: "table", limit: 20 },
        },
      ],
    });
    const [widget] = dashboardDataResponseSchema.parse(response.json()).widgets;
    expect(widget!.error).toBeNull();
    expect(counts(widget!)).toEqual({ red: 3, blue: 3 });
    // Its connection-free source still resolves (no health entries).
    expect(widget!.sourceHealth).toEqual([]);
    const pinnedMissing = await f.call("POST", "/dashboards/data/preview", {
      filters: [],
      widgets: [
        {
          id: "55555555-5555-4555-8555-555555555555",
          binding: { ...byTeam(), table: { ref, version: 9 } },
          options: { view: "table", limit: 20 },
        },
      ],
    });
    expect(
      dashboardDataResponseSchema.parse(pinnedMissing.json()).widgets[0]!.error,
    ).toBe("data_source_not_found");
    const saved = await f.call("POST", "/dashboards", {
      name: "Prepared",
      slides: [
        {
          widgets: [
            {
              type: "measure",
              x: 0,
              y: 0,
              w: 6,
              h: 4,
              title: "Prepared photos",
              binding: { ...byTeam(), table: { ref } },
              options: { view: "table", limit: 20 },
            },
          ],
        },
      ],
    });
    expect(saved.statusCode, saved.body).toBe(200);
    const prepared = dashboardResponseSchema.parse(saved.json()).dashboard;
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
        id: prepared.id,
        widgets: [
          {
            id: prepared.slides[0]!.widgets[0]!.id,
            type: "measure",
            title: "Prepared photos",
          },
        ],
      }),
    ]);
    // A preparation a dashboard reads cannot be deleted.
    const deleted = await f.app.inject({
      method: "DELETE",
      url: `/v1/workspaces/${f.workspaceId}/data/preparations/${preparationId}`,
      headers: { cookie: f.owner },
    });
    expect(deleted.statusCode, deleted.body).toBe(409);
    expect(JSON.stringify(deleted.json())).toContain(prepared.id);
  });

  it("lets only those who may preview raw data query unsaved table bindings (review of #1002)", async () => {
    const viewer = await member("viewer");
    const preview = (cookie: string) =>
      f.call(
        "POST",
        "/dashboards/data/preview",
        {
          filters: [],
          widgets: [
            {
              id: "66666666-6666-4666-8666-666666666666",
              binding: byTeam(),
              options: { view: "table", limit: 20 },
            },
          ],
        },
        cookie,
      );
    expect((await preview(viewer)).statusCode).toBe(403);
    expect((await preview(f.owner)).statusCode).toBe(200);
    // A viewer reads the saved widget through its dashboard.
    const saved = await f.call(
      "POST",
      `/dashboards/${dashboardId}/data`,
      { values: {} },
      viewer,
    );
    expect(saved.statusCode, saved.body).toBe(200);
    expect(
      counts(dashboardDataResponseSchema.parse(saved.json()).widgets[0]!),
    ).toEqual({ red: 3, blue: 3 });
  });

  it("lets viewers browse a dashboard filter's table values, not any field's (review of #1002)", async () => {
    const viewer = await member("viewer");
    const values = (body: object, cookie = viewer) =>
      f.call("POST", "/dashboards/tables/values", body, cookie);
    const any = { table: { ref: f.datasetId }, fieldId: "title" };
    expect((await values(any)).statusCode).toBe(403);
    expect((await values(any, f.owner)).json()).toMatchObject({
      values: ["a", "b", "c", "d", "e", "f"],
    });
    const mapped = await values({ dashboardId, filterId: "team" });
    expect(mapped.statusCode, mapped.body).toBe(200);
    expect(mapped.json()).toEqual({
      values: ["blue", "red"],
      total: 2,
      offset: 0,
    });
    // The dashboard's filter route answers alike, for tables and models
    // (#1007).
    const filtered = await f.call(
      "POST",
      `/dashboards/${dashboardId}/filters/team/values`,
      {},
      viewer,
    );
    expect(filtered.json()).toEqual(mapped.json());
    // Searched in the widget's query (review of #1013).
    const searched = await f.call(
      "POST",
      `/dashboards/${dashboardId}/filters/team/values`,
      { search: "RE" },
      viewer,
    );
    expect(searched.json()).toEqual({ values: ["red"], total: 1, offset: 0 });
    expect(
      (await values({ dashboardId, filterId: "unknown" })).statusCode,
    ).toBe(404);
    // A dataset has no versions to pin.
    const pinned = await values(
      { table: { ref: f.datasetId, version: 1 }, fieldId: "team" },
      f.owner,
    );
    expect(pinned.statusCode).toBe(400);
    expect(pinned.json()).toMatchObject({
      error: "table_binding_version_unsupported",
    });
  });

  it("browses a filter at the version the dashboard's widget pins (review of #1002)", async () => {
    const ref = `prepared:${preparationId}:kept`;
    // Version 2 keeps the red team only.
    const graph = {
      version: 1,
      nodes: [
        { id: "source", type: "source", datasetId: f.datasetId },
        {
          id: "red",
          type: "filter",
          input: "source",
          expression: {
            kind: "call",
            fn: "eq",
            args: [
              { kind: "field", fieldId: "team" },
              { kind: "literal", type: "string", value: "red" },
            ],
          },
        },
        { id: "kept", type: "select", input: "red", fields: ["id", "team"] },
      ],
      outputs: ["kept"],
    };
    const current = (
      await f.call("GET", `/data/preparations/${preparationId}`)
    ).json().preparation as { version: number; publishedVersion: number };
    const draft = await f.call("PUT", `/data/preparations/${preparationId}`, {
      name: "Photo teams",
      version: current.version,
      graph,
    });
    expect(draft.statusCode, draft.body).toBe(200);
    const published = await f.call(
      "POST",
      `/data/preparations/${preparationId}/publish`,
      { version: current.version + 1 },
    );
    expect(published.statusCode, published.body).toBe(200);
    const saved = await f.call("POST", "/dashboards", {
      name: "Pinned teams",
      settings: {
        dataFilters: [teamFilter([{ table: ref, fieldId: "team" }])],
      },
      slides: [
        {
          widgets: [
            {
              type: "measure",
              x: 0,
              y: 0,
              w: 6,
              h: 4,
              binding: { ...byTeam(), table: { ref, version: 1 } },
              options: { view: "table", limit: 20 },
            },
          ],
        },
      ],
    });
    expect(saved.statusCode, saved.body).toBe(200);
    const pinned = await f.call("POST", "/dashboards/tables/values", {
      dashboardId: dashboardResponseSchema.parse(saved.json()).dashboard.id,
      filterId: "team",
    });
    expect(pinned.json()).toMatchObject({ values: ["blue", "red"] });
    const latest = await f.call("POST", "/dashboards/tables/values", {
      table: { ref },
      fieldId: "team",
    });
    expect(latest.json()).toMatchObject({ values: ["red"] });
  });

  it("keeps the field types it was saved against on an unrelated save (review of #1002)", async () => {
    const [row] = await f.admin`
      select model_binding from dashboard_widgets where id = ${widgetId}`;
    const binding = row!.model_binding as Record<string, unknown>;
    const stale = { ...binding, fieldTypes: { team: "integer" } };
    try {
      await f.admin`
        update dashboard_widgets set model_binding = ${f.admin.json(stale)}
        where id = ${widgetId}`;
      const dashboard = dashboardResponseSchema.parse(
        (await f.call("GET", `/dashboards/${dashboardId}`)).json(),
      ).dashboard;
      const widget = dashboard.slides[0]!.widgets[0]!;
      // Only the options change: the binding comes back as stored.
      const saved = await f.call("PUT", `/dashboards/${dashboardId}`, {
        name: dashboard.name,
        version: dashboard.version,
        projectId: dashboard.projectId,
        settings: dashboard.settings,
        slides: [
          {
            widgets: [
              {
                ...widget,
                options: {
                  ...(widget as { options: object }).options,
                  limit: 5,
                },
              },
            ],
          },
        ],
      });
      expect(saved.statusCode, saved.body).toBe(400);
      expect(saved.json()).toMatchObject({ error: "table_field_changed" });
      const [after] = await f.admin`
        select model_binding from dashboard_widgets where id = ${widgetId}`;
      expect(after!.model_binding).toMatchObject({
        fieldTypes: { team: "integer" },
      });
    } finally {
      await f.admin`
        update dashboard_widgets set model_binding = ${f.admin.json(binding as never)}
        where id = ${widgetId}`;
    }
  });

  it("records the reporting field a saved period reads (review of #1001)", async () => {
    const saved = await f.call("POST", "/dashboards", {
      name: "Period",
      slides: [
        {
          widgets: [
            {
              type: "measure",
              x: 0,
              y: 0,
              w: 6,
              h: 4,
              binding: { ...byTeam(), groupBy: [], dateFieldId: "taken_at" },
              options: { view: "value", limit: 20, period: "last_7_days" },
            },
          ],
        },
      ],
    });
    expect(saved.statusCode, saved.body).toBe(200);
    expect(
      dashboardResponseSchema.parse(saved.json()).dashboard.slides[0]!
        .widgets[0]!,
    ).toMatchObject({ binding: { fieldTypes: { taken_at: "date" } } });
  });

  it("checks a table mapping against the schema of the generation widgets read (review of #1002)", async () => {
    // A newer schema version registered before any generation uses it
    // (a connector update): team is a number there.
    const [current] = await f.admin`
      select max(version) as version from data_schema_versions
      where dataset_id = ${f.datasetId}`;
    const [latest] = await f.admin`
      select definition from data_schema_versions
      where dataset_id = ${f.datasetId} and version = ${current!.version}`;
    const definition = latest!.definition as {
      version: number;
      fields: Array<{ id: string; type: string }>;
    };
    const next = Number(current!.version) + 1;
    await f.admin`
      insert into data_schema_versions (dataset_id, workspace_id, version, definition)
      values (${f.datasetId}, ${f.workspaceId}, ${next}, ${f.admin.json({
        ...definition,
        version: next,
        fields: definition.fields.map((field) =>
          field.id === "team" ? { ...field, type: "integer" } : field,
        ),
      } as never)})`;
    try {
      const saved = await f.call("POST", "/dashboards", {
        name: "Current schema",
        settings: {
          dataFilters: [teamFilter([{ table: f.datasetId, fieldId: "team" }])],
        },
        slides: [
          {
            widgets: [
              {
                type: "measure",
                x: 0,
                y: 0,
                w: 6,
                h: 4,
                binding: byTeam(),
                options: { view: "table", limit: 20 },
              },
            ],
          },
        ],
      });
      expect(saved.statusCode, saved.body).toBe(200);
    } finally {
      await f.admin`
        delete from data_schema_versions
        where dataset_id = ${f.datasetId} and version = ${next}`;
    }
  });

  it("counts a table-bound dashboard as semantic, so its payload is not cached (review of #1002)", async () => {
    expect(
      await withWorkspace(f.db, { workspaceId: f.workspaceId }, (tx) =>
        dashboardHasModelWidgets(tx, f.workspaceId, dashboardId),
      ),
    ).toBe(true);
  });

  it("loads a table under the query timeout and restores the previous one (review of #1002)", async () => {
    await withWorkspace(f.db, { workspaceId: f.workspaceId }, async (tx) => {
      await tx.execute(
        sql`select set_config('statement_timeout', '7000', true)`,
      );
      const setting = async (db: typeof tx) =>
        (
          await db.execute<{ timeout: string }>(
            sql`select current_setting('statement_timeout') as timeout`,
          )
        )[0]!.timeout;
      expect(
        await withQueryTimeout(tx, { queryTimeoutMs: 250 }, (savepoint) =>
          setting(savepoint),
        ),
      ).toBe("250ms");
      await expect(
        withQueryTimeout(tx, { queryTimeoutMs: 50 }, (savepoint) =>
          savepoint.execute(sql`select pg_sleep(1)`),
        ),
      ).rejects.toThrow();
      // The transaction goes on, with its own timeout back.
      expect(await setting(tx)).toBe("7s");
    });
  });

  it("lists only the values a dashboard's fixed scopes admit (review 2 of #1002)", async () => {
    const viewer = await member("viewer");
    const widget = {
      type: "measure",
      x: 0,
      y: 0,
      w: 6,
      h: 4,
      binding: byTeam(),
      options: { view: "table", limit: 20 },
    };
    const board = async (settings: object, scope?: object) => {
      const saved = await f.call("POST", "/dashboards", {
        name: "Fixed",
        settings,
        slides: [{ ...(scope ? { scope } : {}), widgets: [widget] }],
      });
      expect(saved.statusCode, saved.body).toBe(200);
      return dashboardResponseSchema.parse(saved.json()).dashboard.id;
    };
    const values = async (dashboard: string) => {
      const response = await f.call(
        "POST",
        "/dashboards/tables/values",
        { dashboardId: dashboard, filterId: "team" },
        viewer,
      );
      expect(response.statusCode, response.body).toBe(200);
      return (response.json() as { values: unknown[] }).values;
    };
    const mapped = (id: string, field: string, fixed?: string[]) => ({
      ...teamFilter([{ table: f.datasetId, fieldId: field }]),
      id,
      name: id,
      ...(fixed ? { fixedValue: { kind: "values", values: fixed } } : {}),
    });
    // The filter's own fixed value.
    expect(
      await values(
        await board({ dataFilters: [mapped("team", "team", ["red"])] }),
      ),
    ).toEqual(["red"]);
    // Another filter's fixed value on the same table: photos a and b only.
    expect(
      await values(
        await board({
          dataFilters: [
            mapped("team", "team"),
            mapped("title", "title", ["a", "b"]),
          ],
        }),
      ),
    ).toEqual(["blue", "red"]);
    expect(
      await values(
        await board({
          dataFilters: [
            mapped("team", "team"),
            mapped("title", "title", ["b"]),
          ],
        }),
      ),
    ).toEqual(["blue"]);
    // The scope of the slide whose widget reads the table.
    expect(
      await values(
        await board(
          { dataFilters: [mapped("team", "team")] },
          { team: { kind: "values", values: ["blue"] } },
        ),
      ),
    ).toEqual(["blue"]);
  });

  it("refuses a filter whose table field changed type (review 2 of #1002)", async () => {
    const saved = await f.call("POST", "/dashboards", {
      name: "Retyped filter",
      settings: {
        dataFilters: [teamFilter([{ table: f.datasetId, fieldId: "team" }])],
      },
      slides: [
        {
          widgets: [
            {
              type: "measure",
              x: 0,
              y: 0,
              w: 6,
              h: 4,
              binding: byTeam(),
              options: { view: "table", limit: 20 },
            },
          ],
        },
      ],
    });
    expect(saved.statusCode, saved.body).toBe(200);
    const id = dashboardResponseSchema.parse(saved.json()).dashboard.id;
    await f.admin`
      update dashboards
      set data_filters = jsonb_set(data_filters, '{0,type}', '"date"')
      where id = ${id}`;
    const response = await f.call("POST", "/dashboards/tables/values", {
      dashboardId: id,
      filterId: "team",
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      error: "dashboard_filter_type_changed",
    });
  });

  it("checks a new table mapping against the version the submitted widgets pin (review 2 of #1002)", async () => {
    const prep = await f.call("POST", "/data/preparations", {
      name: "Dropped team",
      graph: {
        version: 1,
        nodes: [
          { id: "source", type: "source", datasetId: f.datasetId },
          {
            id: "kept",
            type: "select",
            input: "source",
            fields: ["id", "team"],
          },
        ],
        outputs: ["kept"],
      },
    });
    const id = preparationResponseSchema.parse(prep.json()).preparation.id;
    await f.call("POST", `/data/preparations/${id}/publish`, { version: 1 });
    // Version 2 has no team.
    const draft = await f.call("PUT", `/data/preparations/${id}`, {
      name: "Dropped team",
      version: 1,
      graph: {
        version: 1,
        nodes: [
          { id: "source", type: "source", datasetId: f.datasetId },
          { id: "kept", type: "select", input: "source", fields: ["id"] },
        ],
        outputs: ["kept"],
      },
    });
    expect(draft.statusCode, draft.body).toBe(200);
    const published = await f.call("POST", `/data/preparations/${id}/publish`, {
      version: draft.json().preparation.version,
    });
    expect(published.statusCode, published.body).toBe(200);
    const ref = `prepared:${id}:kept`;
    const saved = await f.call("POST", "/dashboards", {
      name: "Pinned mapping",
      settings: {
        dataFilters: [teamFilter([{ table: ref, fieldId: "team" }])],
      },
      slides: [
        {
          widgets: [
            {
              type: "measure",
              x: 0,
              y: 0,
              w: 6,
              h: 4,
              binding: { ...byTeam(), table: { ref, version: 1 } },
              options: { view: "table", limit: 20 },
            },
          ],
        },
      ],
    });
    expect(saved.statusCode, saved.body).toBe(200);
  });

  it("keeps the error of a field the table lost on an options-only save (review 2 of #1002)", async () => {
    const [row] = await f.admin`
      select model_binding from dashboard_widgets where id = ${widgetId}`;
    const binding = row!.model_binding as Record<string, unknown>;
    // A field it read through the table (a currency, a reporting date)
    // that the table no longer has.
    const stale = {
      ...binding,
      fieldTypes: {
        ...(binding.fieldTypes as object),
        currency: "string",
      },
    };
    try {
      await f.admin`
        update dashboard_widgets set model_binding = ${f.admin.json(stale)}
        where id = ${widgetId}`;
      const dashboard = dashboardResponseSchema.parse(
        (await f.call("GET", `/dashboards/${dashboardId}`)).json(),
      ).dashboard;
      const widget = dashboard.slides[0]!.widgets[0]!;
      const saved = await f.call("PUT", `/dashboards/${dashboardId}`, {
        name: dashboard.name,
        version: dashboard.version,
        projectId: dashboard.projectId,
        settings: dashboard.settings,
        slides: [
          {
            widgets: [
              {
                ...widget,
                options: {
                  ...(widget as { options: object }).options,
                  limit: 7,
                },
              },
            ],
          },
        ],
      });
      expect(saved.statusCode, saved.body).toBe(400);
      expect(saved.json()).toMatchObject({ error: "table_field_changed" });
    } finally {
      await f.admin`
        update dashboard_widgets set model_binding = ${f.admin.json(binding as never)}
        where id = ${widgetId}`;
    }
  });

  it("names a table by one model id and source key, whatever case its UUID has (review 2 of #1002)", async () => {
    expect(tableModelId(f.datasetId.toUpperCase())).toBe(
      tableModelId(f.datasetId),
    );
    const release = await withWorkspace(
      f.db,
      { workspaceId: f.workspaceId },
      (tx) =>
        tableSourceRelease(tx, f.workspaceId, {
          ref: f.datasetId.toUpperCase(),
        }),
    );
    expect(Object.keys(release.bindings)).toEqual([f.datasetId]);
  });

  it("lists the values the dashboard's widgets show: their own filters (review 3 of #1002)", async () => {
    const viewer = await member("viewer");
    const saved = await f.call("POST", "/dashboards", {
      name: "Red only",
      settings: {
        dataFilters: [teamFilter([{ table: f.datasetId, fieldId: "team" }])],
      },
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
                ...byTeam(),
                filter: {
                  kind: "call",
                  fn: "eq",
                  args: [
                    { kind: "field", fieldId: "team" },
                    { kind: "literal", type: "string", value: "red" },
                  ],
                },
              },
              options: { view: "table", limit: 20 },
            },
          ],
        },
      ],
    });
    expect(saved.statusCode, saved.body).toBe(200);
    const values = await f.call(
      "POST",
      "/dashboards/tables/values",
      {
        dashboardId: dashboardResponseSchema.parse(saved.json()).dashboard.id,
        filterId: "team",
      },
      viewer,
    );
    expect(values.statusCode, values.body).toBe(200);
    expect(values.json()).toEqual({ values: ["red"], total: 1, offset: 0 });
  });

  it("joins a slide scoped on version 1 with an unscoped one on version 2 (review 3 of #1002)", async () => {
    const graph = (red: boolean) => ({
      version: 1,
      nodes: [
        { id: "source", type: "source", datasetId: f.datasetId },
        ...(red
          ? [
              {
                id: "red",
                type: "filter",
                input: "source",
                expression: {
                  kind: "call",
                  fn: "eq",
                  args: [
                    { kind: "field", fieldId: "team" },
                    { kind: "literal", type: "string", value: "red" },
                  ],
                },
              },
            ]
          : []),
        {
          id: "kept",
          type: "select",
          input: red ? "red" : "source",
          fields: ["id", "team"],
        },
      ],
      outputs: ["kept"],
    });
    const created = await f.call("POST", "/data/preparations", {
      name: "Two versions",
      graph: graph(false),
    });
    const id = preparationResponseSchema.parse(created.json()).preparation.id;
    await f.call("POST", `/data/preparations/${id}/publish`, { version: 1 });
    const draft = await f.call("PUT", `/data/preparations/${id}`, {
      name: "Two versions",
      version: 1,
      graph: graph(true),
    });
    await f.call("POST", `/data/preparations/${id}/publish`, {
      version: draft.json().preparation.version,
    });
    const ref = `prepared:${id}:kept`;
    const widget = (version?: number) => ({
      type: "measure",
      x: 0,
      y: 0,
      w: 6,
      h: 4,
      binding: {
        ...byTeam(),
        table: { ref, ...(version ? { version } : {}) },
      },
      options: { view: "table", limit: 20 },
    });
    const saved = await f.call("POST", "/dashboards", {
      name: "Versions",
      settings: {
        dataFilters: [teamFilter([{ table: ref, fieldId: "team" }])],
      },
      slides: [
        // Version 1 has both teams; its slide shows red only.
        {
          scope: { team: { kind: "values", values: ["red"] } },
          widgets: [widget(1)],
        },
        // Version 2 has red only.
        { widgets: [widget()] },
      ],
    });
    expect(saved.statusCode, saved.body).toBe(200);
    const values = await f.call("POST", "/dashboards/tables/values", {
      dashboardId: dashboardResponseSchema.parse(saved.json()).dashboard.id,
      filterId: "team",
    });
    expect(values.json()).toEqual({ values: ["red"], total: 1, offset: 0 });
  });

  it("lists values on a 12-slide dashboard with four fixed filters (review 3 of #1002)", async () => {
    const fixed = (id: string, values: string[]) => ({
      ...teamFilter([{ table: f.datasetId, fieldId: id }]),
      id,
      name: id,
      fixedValue: { kind: "values", values },
    });
    const all = ["a", "b", "c", "d", "e", "f"];
    const saved = await f.call("POST", "/dashboards", {
      name: "Twelve slides",
      settings: {
        dataFilters: [
          fixed("team", ["red", "blue"]),
          fixed("title", all),
          fixed("id", all),
          fixed(
            "photo",
            all.map((id) => `https://img.example/photos/${id}.png`),
          ),
        ],
      },
      // Each slide scoped too: one predicate per slide would not fit.
      slides: Array.from({ length: 12 }, () => ({
        scope: { team: { kind: "values", values: ["red", "blue"] } },
        widgets: [
          {
            type: "measure",
            x: 0,
            y: 0,
            w: 6,
            h: 4,
            binding: byTeam(),
            options: { view: "table", limit: 20 },
          },
        ],
      })),
    });
    expect(saved.statusCode, saved.body).toBe(200);
    const values = await f.call("POST", "/dashboards/tables/values", {
      dashboardId: dashboardResponseSchema.parse(saved.json()).dashboard.id,
      filterId: "team",
      search: "r",
    });
    expect(values.statusCode, values.body).toBe(200);
    expect(values.json()).toEqual({ values: ["red"], total: 1, offset: 0 });
  });

  it("names a pinned version's sources by the pin, whatever case the ref has (review 3 of #1002)", async () => {
    const release = await withWorkspace(
      f.db,
      { workspaceId: f.workspaceId },
      (tx) =>
        tableSourceRelease(tx, f.workspaceId, {
          ref: `prepared:${preparationId.toUpperCase()}:kept`,
          version: 1,
        }),
    );
    // Version 1, not the latest published one.
    expect(release.dependencies.prepared).toEqual({ [preparationId]: 1 });
    expect(Object.keys(release.bindings)).toEqual([
      `prepared:${preparationId}:kept`,
    ]);
  });

  it("checks a filter mapped to the table in another case (review 3 of #1002)", async () => {
    const response = await f.call("POST", "/dashboards/data/preview", {
      filters: [
        teamFilter(
          [{ table: f.datasetId.toUpperCase(), fieldId: "team" }],
          "date",
        ),
      ],
      widgets: [
        {
          id: "77777777-7777-4777-8777-777777777777",
          binding: byTeam(),
          options: { view: "table", limit: 20 },
        },
      ],
    });
    expect(
      dashboardDataResponseSchema.parse(response.json()).widgets[0]!.error,
    ).toBe("dashboard_filter_type_changed");
  });

  it("offers values only from widgets that follow the filter (review 4 of #1002)", async () => {
    const viewer = await member("viewer");
    const saved = await f.call("POST", "/dashboards", {
      name: "Red slide",
      settings: {
        dataFilters: [teamFilter([{ table: f.datasetId, fieldId: "team" }])],
      },
      slides: [
        {
          scope: { team: { kind: "values", values: ["red"] } },
          widgets: [
            {
              type: "measure",
              x: 0,
              y: 0,
              w: 6,
              h: 4,
              binding: byTeam(),
              options: { view: "table", limit: 20 },
            },
            // The total of every team: it excludes the team filter.
            {
              type: "measure",
              x: 6,
              y: 0,
              w: 6,
              h: 4,
              binding: {
                ...byTeam(),
                groupBy: [],
                exclusions: [{ filterId: "team", reason: "All teams" }],
              },
              options: { view: "value", limit: 20 },
            },
          ],
        },
      ],
    });
    expect(saved.statusCode, saved.body).toBe(200);
    const values = await f.call(
      "POST",
      "/dashboards/tables/values",
      {
        dashboardId: dashboardResponseSchema.parse(saved.json()).dashboard.id,
        filterId: "team",
      },
      viewer,
    );
    expect(values.statusCode, values.body).toBe(200);
    expect(values.json()).toEqual({ values: ["red"], total: 1, offset: 0 });
  });

  it("reads a pinned version for a ref spelled in upper case (review 4 of #1002)", async () => {
    // Version 2 of "Photo teams" keeps the red team only; version 1 both.
    const values = await f.call("POST", "/dashboards/tables/values", {
      table: {
        ref: `prepared:${preparationId.toUpperCase()}:kept`,
        version: 1,
      },
      fieldId: "team",
    });
    expect(values.statusCode, values.body).toBe(200);
    expect(values.json()).toEqual({
      values: ["blue", "red"],
      total: 2,
      offset: 0,
    });
  });

  it("lists what the Studio's table picker needs (T3)", async () => {
    // A table that declares its reporting field, over the row budget below.
    const manual = await f.call("POST", "/data/manual", {
      definition: {
        key: "visits",
        name: "Visits",
        version: 1,
        mode: "snapshot",
        grain: "one visit",
        keyFields: ["id"],
        reportingField: "day",
        fields: [
          {
            id: "id",
            name: "ID",
            type: "string",
            nullable: false,
            classification: "internal",
          },
          {
            id: "day",
            name: "Day",
            type: "date",
            nullable: false,
            classification: "internal",
          },
        ],
      },
      records: ["a", "b", "c"].map((id, index) => ({
        values: { id, day: `2026-11-0${index + 1}` },
      })),
    });
    expect(manual.statusCode, manual.body).toBe(200);
    const visits = manual.json().datasetId as string;
    const listed = async () =>
      new Map(
        dataSourcesResponseSchema
          .parse((await f.call("GET", "/data/sources")).json())
          .sources.map((source) => [source.id, source]),
      );
    const before = await listed();
    expect(before.get(visits)).toMatchObject({ reportingFieldId: "day" });
    expect(before.get(visits)?.rowLimitExceeded).toBeUndefined();
    expect(before.get(f.datasetId)?.reportingFieldId).toBeUndefined();
    await adminSetDataPolicy(f.db, f.workspaceId, { queryRows: 2 });
    try {
      // Listed, but no widget can read more rows than a query loads.
      expect((await listed()).get(visits)).toMatchObject({
        rowCount: 3,
        rowLimitExceeded: true,
      });
    } finally {
      await adminSetDataPolicy(f.db, f.workspaceId, {});
    }
    // The catalogue names the table and field behind each dimension, for
    // the Studio's shared filter proposals (ADR 0032 §4).
    const catalog = publishedModelCatalogSchema.parse(
      (await f.call("GET", "/dashboards/published-models")).json(),
    );
    expect(
      catalog.models
        .find((model) => model.modelId === f.modelId)
        ?.dimensions.find((dimension) => dimension.id === "team"),
    ).toEqual({
      id: "team",
      name: "team",
      type: "string",
      datasetId: f.datasetId,
      fieldId: "team",
      displayedFieldIds: ["team"],
      personal: false,
      personalFieldIds: [],
    });
  });

  it("names dimension sources only for those who may preview data (review 2 of #1014)", async () => {
    const catalogue = (cookie?: string) =>
      f.call("GET", "/dashboards/published-models", undefined, cookie);
    const team = async (cookie?: string) =>
      publishedModelCatalogSchema
        .parse((await catalogue(cookie)).json())
        .models.find((model) => model.modelId === f.modelId)
        ?.dimensions.find((dimension) => dimension.id === "team");
    // Viewers read saved dashboards only (#1015): no catalogue at all.
    const asViewer = await catalogue(await member("viewer"));
    expect(asViewer.statusCode, asViewer.body).toBe(403);
    // Editors propose table mappings from them.
    expect(await team(await member("editor"))).toMatchObject({
      datasetId: f.datasetId,
      fieldId: "team",
    });
  });

  it("lists each published version's output fields, for a pinned widget (review of #1014)", async () => {
    const response = await f.call(
      "GET",
      `/data/preparations/${preparationId}/history`,
    );
    expect(response.statusCode, response.body).toBe(200);
    const first = dataHistoryResponseSchema
      .parse(response.json())
      .versions.find((entry) => entry.version === 1);
    expect(first?.outputs?.kept?.map((field) => field.id)).toEqual([
      "id",
      "team",
    ]);
  });

  it("wakes waiting screens when its table gets new rows", async () => {
    const notified: string[] = [];
    const listener = await f.admin.listen("netrics_screens", (payload) => {
      notified.push(payload);
    });
    try {
      await f.writePhotos(
        PHOTOS.map((photo, index) => ({
          ...photo,
          team: "red",
          day: `2026-11-0${index + 1}`,
        })),
      );
      // The new generation notifies the workspace's waiting screens (the
      // data_generations trigger, ADR 0031), whose rebuilt payload reads it.
      await expect
        .poll(() => notified.includes(f.workspaceId), { timeout: 5000 })
        .toBe(true);
      const response = await f.call("POST", `/dashboards/${dashboardId}/data`, {
        values: {},
      });
      expect(
        counts(dashboardDataResponseSchema.parse(response.json()).widgets[0]!),
      ).toEqual({ red: 6 });
    } finally {
      await listener.unlisten();
    }
  });
});

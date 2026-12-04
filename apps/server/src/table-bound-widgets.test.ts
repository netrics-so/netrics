import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  dashboardDataResponseSchema,
  dashboardResponseSchema,
  deviceDashboardV2ResponseSchema,
  deviceDashboardV3ResponseSchema,
  preparationResponseSchema,
} from "@netrics/contracts";

import { tableModelId } from "./dashboards/table-measure.js";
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
      measures: [{ id: "v1", name: "Photos" }],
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
    expect(missing.statusCode).toBe(400);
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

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

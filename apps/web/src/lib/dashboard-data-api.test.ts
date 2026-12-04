import { afterEach, describe, expect, it, vi } from "vitest";
import {
  loadDimensionValues,
  loadSavedDashboardData,
  pinnedTableVersions,
} from "./dashboard-data-api";

// Where a table mapping's filter values and a saved dashboard's data are
// read (#947 review of #1002): viewers through their dashboard, editors
// through the table at the version its widget pins.

const PREP = "prepared:00000000-0000-4000-8000-0000000000b2:kept";
const requests: Array<{ url: string; body: unknown }> = [];

function stubFetch(answer: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: { body?: string }) => {
      requests.push({
        url,
        body: init.body === undefined ? undefined : JSON.parse(init.body),
      });
      return new Response(JSON.stringify(answer), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }),
  );
}
afterEach(() => {
  vi.unstubAllGlobals();
  requests.length = 0;
});

describe("table filter values and saved dashboard data (#947)", () => {
  const values = { values: ["red"], total: 1, offset: 0 };
  const mapping = { table: PREP, fieldId: "team" };

  it("asks a saved dashboard's filter when it knows the dashboard", async () => {
    stubFetch(values);
    await loadDimensionValues("w", mapping, "r", 0, {
      dashboardId: "d",
      filterId: "team",
      versions: { [PREP]: 1 },
    });
    expect(requests).toEqual([
      {
        url: "/v1/workspaces/w/dashboards/d/filters/team/values",
        body: { search: "r", offset: 0, limit: 100 },
      },
    ]);
  });

  it("asks a saved dashboard's filter for a model mapping too (#1007)", async () => {
    stubFetch(values);
    const model = { modelId: "m", dimensionId: "region" };
    await loadDimensionValues("w", model, "", 0, {
      dashboardId: "d",
      filterId: "region",
    });
    await loadDimensionValues("w", model, "", 0, { filterId: "region" });
    expect(requests.map((request) => request.url)).toEqual([
      "/v1/workspaces/w/dashboards/d/filters/region/values",
      "/v1/workspaces/w/dashboards/models/m/dimensions/region/values",
    ]);
  });

  it("reads the table at the version a widget pins otherwise", async () => {
    stubFetch(values);
    await loadDimensionValues("w", mapping, "", 0, {
      filterId: "team",
      versions: pinnedTableVersions([
        {
          widgets: [
            { type: "text" },
            {
              type: "measure",
              binding: { modelId: "m", measureIds: ["x"] },
            },
            {
              type: "measure",
              binding: { table: { ref: PREP, version: 3 } },
            },
            {
              type: "measure",
              binding: { table: { ref: PREP, version: 4 } },
            },
          ],
        },
      ]),
    });
    expect(requests[0]!.body).toEqual({
      table: { ref: PREP, version: 3 },
      fieldId: "team",
      search: "",
      offset: 0,
      limit: 100,
    });
  });

  it("keys pins by one spelling of the ref (review 3 of #1002)", async () => {
    stubFetch(values);
    const upper = PREP.replace(/[0-9a-f-]{36}/, (id) => id.toUpperCase());
    const versions = pinnedTableVersions([
      {
        widgets: [
          { type: "measure", binding: { table: { ref: upper, version: 2 } } },
        ],
      },
    ]);
    expect(versions).toEqual({ [PREP]: 2 });
    await loadDimensionValues("w", mapping, "", 0, {
      filterId: "team",
      versions,
    });
    expect(requests[0]!.body).toMatchObject({
      table: { ref: PREP, version: 2 },
    });
  });

  it("reads a saved dashboard's data through its own route", async () => {
    stubFetch({ widgets: [], items: [], states: [], values: {} });
    await loadSavedDashboardData("w", "d", { team: null });
    expect(requests).toEqual([
      {
        url: "/v1/workspaces/w/dashboards/d/data",
        body: { values: { team: null } },
      },
    ]);
  });
});

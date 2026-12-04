import { describe, expect, it } from "vitest";

import type { DataImpact } from "@netrics/contracts";

import {
  mergeImpacts,
  scopeNeedsUpdateFirst,
  versionLine,
  type StoreInstall,
} from "./store-updates";

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const impact = (values: Partial<DataImpact>): DataImpact => ({
  target: { kind: "model", id: id(1) },
  preparations: [],
  models: [],
  measures: [],
  dashboards: [],
  screens: [],
  hidden: { preparations: 0, models: 0, dashboards: 0, screens: 0 },
  changedMeasureIds: null,
  ...values,
});

describe("one impact for publishing every draft (#783)", () => {
  it("lists each dependent once, without the drafts being published", () => {
    const widget = (n: number) => ({ id: id(n), type: "metric", title: null });
    const merged = mergeImpacts(
      [
        impact({
          target: { kind: "preparation", id: id(2) },
          preparations: [{ id: id(3), name: "Append" }],
          models: [
            {
              id: id(1),
              name: "Downloads",
              publishedVersion: 2,
              pinnedVersion: 1,
            },
          ],
          dashboards: [
            {
              id: id(10),
              name: "Apps",
              widgets: [widget(11)],
              viaFilter: false,
            },
          ],
          screens: [{ id: id(20), name: "Lobby", dashboardId: id(10) }],
          hidden: { preparations: 1, models: 0, dashboards: 2, screens: 0 },
        }),
        impact({
          dashboards: [
            {
              id: id(10),
              name: "Apps",
              widgets: [widget(11), widget(12)],
              viaFilter: false,
            },
          ],
          screens: [{ id: id(20), name: "Lobby", dashboardId: id(10) }],
          hidden: { preparations: 0, models: 0, dashboards: 1, screens: 0 },
          changedMeasureIds: ["downloads"],
        }),
      ],
      new Set([id(1), id(2), id(3)]),
    );
    expect(merged.target).toEqual({ kind: "preparation", id: id(2) });
    expect(merged.preparations).toEqual([]);
    expect(merged.models).toEqual([]);
    expect(merged.dashboards).toEqual([
      {
        id: id(10),
        name: "Apps",
        widgets: [widget(11), widget(12)],
        viaFilter: false,
      },
    ]);
    expect(merged.screens).toHaveLength(1);
    expect(merged.hidden).toEqual({
      preparations: 1,
      models: 0,
      dashboards: 2,
      screens: 0,
    });
    expect(merged.changedMeasureIds).toEqual(["downloads"]);
  });
});

describe("the versions an update page names (#783)", () => {
  it("names an applied update's own versions", () => {
    const install = { templateVersion: 5, latestVersion: 5 };
    expect(versionLine(install, { fromVersion: 4, toVersion: 5 })).toEqual({
      from: 4,
      to: 5,
    });
    expect(versionLine({ templateVersion: 4, latestVersion: 5 }, null)).toEqual(
      { from: 4, to: 5 },
    );
  });
});

const install = (values: Partial<StoreInstall>): StoreInstall => ({
  requestId: "00000000-0000-4000-8000-0000000000f1",
  name: "App portfolio",
  templateVersion: 4,
  latestVersion: 4,
  updateAvailable: false,
  newerVersion: false,
  summary: null,
  error: null,
  dashboardIds: [],
  modelIds: [],
  preparationIds: [],
  openUpdate: null,
  lastUpdate: null,
  ...values,
});

describe("changing an install's apps", () => {
  it("waits for a newer template version the dashboard is not built from yet", () => {
    // Applied v3 → v4 and closed before the swap: the install says 4, its
    // dashboard is still version 3's.
    expect(
      scopeNeedsUpdateFirst(
        install({ updateAvailable: true, newerVersion: true }),
      ),
    ).toBe(true);
    expect(
      scopeNeedsUpdateFirst(
        install({
          templateVersion: 3,
          updateAvailable: true,
          newerVersion: true,
        }),
      ),
    ).toBe(true);
  });

  it("stays open for an update that only follows changed apps", () => {
    expect(
      scopeNeedsUpdateFirst(
        install({ updateAvailable: true, newerVersion: false }),
      ),
    ).toBe(false);
    expect(scopeNeedsUpdateFirst(install({}))).toBe(false);
    expect(
      scopeNeedsUpdateFirst(
        install({
          updateAvailable: true,
          newerVersion: true,
          error: "store_template_baseline_unavailable",
        }),
      ),
    ).toBe(false);
  });
});

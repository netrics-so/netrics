import { describe, expect, it } from "vitest";

import {
  scopeNeedsUpdateFirst,
  stageOf,
  updateAction,
  versionLine,
  type StoreInstall,
} from "./store-updates";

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

describe("updateAction: the one rule for Review update and Continue update", () => {
  const update = (swappedAt: string | null) =>
    ({
      dashboards: [
        {
          key: "dashboard",
          originalId: "00000000-0000-4000-8000-0000000000d1",
          copyId: "00000000-0000-4000-8000-0000000000d2",
          swappedAt,
          swappedBackAt: null,
          ready: true,
        },
      ],
      drafts: [],
    }) as unknown as StoreInstall["openUpdate"];

  it.each<[string, Partial<StoreInstall>, string, string | null]>([
    ["up to date", {}, "upToDate", null],
    [
      "an update available, not started",
      { updateAvailable: true },
      "review",
      "review",
    ],
    [
      "an update under way",
      { updateAvailable: true, openUpdate: update(null) },
      "progress",
      "continue",
    ],
    [
      "a problem",
      { error: "store_template_baseline_unavailable" },
      "unavailable",
      null,
    ],
    [
      "a finished update",
      { lastUpdate: update("2026-12-02T10:00:00.000Z") },
      "finished",
      null,
    ],
    // An update closed before the swap: its copy is still named by
    // lastUpdate, but nothing is under way.
    [
      "a closed update whose copy was never swapped in",
      { lastUpdate: update(null) },
      "upToDate",
      null,
    ],
  ])("%s", (_, values, stage, action) => {
    const entry = install(values);
    expect(stageOf(entry)).toBe(stage);
    expect(updateAction(entry)).toBe(action);
  });
});

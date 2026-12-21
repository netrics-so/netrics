import { describe, expect, it } from "vitest";

import {
  dashboardHref,
  developerProductsHref,
  installedAppPortfolioHref,
} from "@/lib/build-links";
import { installUpdatePath, type StoreInstall } from "@/lib/store-updates";

import { installRows, installStatus } from "./install-rows";

const W = "w1";
const REQUEST = "00000000-0000-4000-8000-0000000000f1";
const DASHBOARD = "00000000-0000-4000-8000-0000000000d1";

const install = (values: Partial<StoreInstall> = {}): StoreInstall => ({
  requestId: REQUEST,
  name: "Games",
  templateVersion: 4,
  latestVersion: 4,
  updateAvailable: false,
  newerVersion: false,
  summary: null,
  error: null,
  dashboardIds: [DASHBOARD],
  modelIds: [],
  preparationIds: [],
  openUpdate: null,
  lastUpdate: null,
  ...values,
});

const update = (swappedAt: string | null): StoreInstall["openUpdate"] => ({
  id: "00000000-0000-4000-8000-0000000000a1",
  requestId: REQUEST,
  fromVersion: 3,
  toVersion: 4,
  createdAt: "2026-12-01T10:00:00.000Z",
  drafts: [],
  dashboards: [
    {
      key: "dashboard",
      originalId: DASHBOARD,
      copyId: "00000000-0000-4000-8000-0000000000d2",
      swappedAt,
      swappedBackAt: null,
      ready: true,
    },
  ],
});

describe("installStatus", () => {
  it("maps each stage of stageOf to the status the table shows", () => {
    expect(installStatus(install())).toBe("upToDate");
    expect(installStatus(install({ updateAvailable: true }))).toBe("update");
    expect(installStatus(install({ openUpdate: update(null) }))).toBe(
      "progress",
    );
    expect(
      installStatus(install({ error: "store_template_baseline_unavailable" })),
    ).toBe("problem");
    // Finished: the update was carried through to the swap.
    expect(
      installStatus(install({ lastUpdate: update("2026-12-02T10:00:00Z") })),
    ).toBe("upToDate");
  });
});

describe("installRows", () => {
  it("links an App Portfolio row to its installed page (?install=)", () => {
    const [row] = installRows([install()], W);
    expect(row).toEqual({
      requestId: REQUEST,
      name: "Games",
      template: "stores",
      dashboards: 1,
      status: "upToDate",
      href: installedAppPortfolioHref(W, REQUEST),
      updateAction: null,
      updateHref: null,
      dashboardHref: dashboardHref(W, DASHBOARD),
    });
  });

  it("links a Developer Portfolio row to its products", () => {
    const [row] = installRows([install({ template: "developer" })], W);
    expect(row!.template).toBe("developer");
    expect(row!.href).toBe(developerProductsHref(W, REQUEST));
  });

  it("offers the update while one is available or under way, at its template's page", () => {
    const stores = install({ updateAvailable: true });
    const developer = install({
      template: "developer",
      openUpdate: update(null),
    });
    const [a, b] = installRows([stores, developer], W);
    expect(a!.updateHref).toBe(installUpdatePath(W, stores));
    expect(a!.updateAction).toBe("review");
    expect(b!.updateHref).toBe(installUpdatePath(W, developer));
    expect(b!.updateAction).toBe("continue");
    expect(b!.updateHref).toContain("/dashboards/developer/updates/");
  });

  it("calls for no update once one is finished, or closed before its copy was swapped in", () => {
    const rows = installRows(
      [
        install({ lastUpdate: update("2026-12-02T10:00:00Z") }),
        install({ lastUpdate: update(null) }),
      ],
      W,
    );
    for (const row of rows) {
      expect(row.status).toBe("upToDate");
      expect(row.updateAction).toBeNull();
      expect(row.updateHref).toBeNull();
    }
  });

  it("has no update for a problem and no dashboard without one", () => {
    const [row] = installRows(
      [
        install({
          error: "store_template_baseline_unavailable",
          dashboardIds: [],
        }),
      ],
      W,
    );
    expect(row!.status).toBe("problem");
    expect(row!.updateHref).toBeNull();
    expect(row!.dashboardHref).toBeNull();
    expect(row!.dashboards).toBe(0);
  });

  it("keeps the order it is given (the API's: oldest install first)", () => {
    const rows = installRows(
      [
        install({ name: "Zebra" }),
        install({ name: "Apps", requestId: "r2", template: "developer" }),
      ],
      W,
    );
    expect(rows.map((row) => row.name)).toEqual(["Zebra", "Apps"]);
  });
});

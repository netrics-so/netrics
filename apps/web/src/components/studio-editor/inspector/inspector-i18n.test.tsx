// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DashboardWidget, WorkspaceMetric } from "@netrics/contracts";

import { widgetTargetId } from "../studio-targets";
import {
  ID,
  allByRole,
  byRole,
  click,
  inspector,
  mountStudio,
  stubStudioBrowser,
  testDashboard,
  testLoad,
} from "./test-studio";

// Dashboards and the Studio in English and German (#253, ADR 0016; web UI
// redesign, stage 5, Task 13: rewritten on roles with the inspector): the
// inspector in German, by role and name.

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/workspaces/w/dashboards/d/studio",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => stubStudioBrowser());
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const downloads = {
  connectionId: ID(9),
  connectionName: "App Store",
  key: "downloads",
  name: "Downloads",
  description: "Erstmalige Downloads.",
  kind: "counter",
  unit: "count",
  granularity: "day",
  dimensions: ["resource", "territory"],
  dimensionNames: { territory: "Land" },
  aggregations: ["sum", "avg"],
  better: "higher",
  role: "primary",
} as WorkspaceMetric;

const widget = {
  type: "metric",
  id: ID(11),
  x: 0,
  y: 0,
  w: 4,
  h: 3,
  title: null,
  connectionId: ID(9),
  metricKey: "downloads",
  aggregation: "sum",
  period: "last_30_days",
  dimensions: {},
  displayCurrency: null,
  resourceName: null,
  allResourcesName: "Alle Apps",
  options: { showSparkline: true, showChange: false },
} as DashboardWidget;

describe("the Studio in German", () => {
  it("labels the inspector", async () => {
    ({ unmount } = await mountStudio(
      testDashboard([{ id: ID(2), widgets: [widget] }]),
      testLoad({
        metrics: [downloads],
        connections: {
          [ID(9)]: { name: "App Store", connectorId: "appstore" },
        },
      } as never),
      "de",
    ));
    // Nothing selected: the slide's tabs.
    expect(
      allByRole("tab", undefined, inspector()).map((tab) => tab.textContent),
    ).toEqual(["Folie", "Filter", "Dashboard"]);
    expect(byRole("spinbutton", "Dauer", inspector())).toBeDefined();
    expect(
      byRole("switch", "Auf Bildschirmen zeigen", inspector()),
    ).toBeDefined();
    await click(document.getElementById(widgetTargetId(ID(11)))!);
    const group = inspector().querySelector('[role="group"]')!;
    expect(
      document.getElementById(group.getAttribute("aria-labelledby")!)
        ?.textContent,
    ).toBe("Metrik");
    expect(
      document.getElementById(group.getAttribute("aria-describedby")!)
        ?.textContent,
    ).toBe("Spalte 1, Zeile 1 · 4 × 3");
    expect(
      allByRole("tab", undefined, inspector()).map((tab) => tab.textContent),
    ).toEqual(["Daten", "Stil", "Layout"]);
    const title = byRole("textbox", "Titel (optional)", inspector());
    expect(
      document.getElementById(title.getAttribute("aria-describedby")!)
        ?.textContent,
    ).toBe("Angezeigt als Downloads · Alle Apps");
    expect(byRole("combobox", "Typ", inspector()).textContent).toContain(
      "Metrik",
    );
    // Done in the footer (the metric's old filter pickers have their own).
    expect(allByRole("button", "Fertig", inspector()).length).toBeGreaterThan(
      0,
    );
    expect(byRole("button", "Widget löschen", inspector())).toBeDefined();
    expect(byRole("button", "Widget-Aktionen", inspector())).toBeDefined();
    // The old fields, in German too (until Task 14).
    expect(inspector().textContent).toContain("Verbindung");
    expect(inspector().textContent).not.toMatch(
      /Connection|Period|Delete widget|Content changes/,
    );
  });
});

import { describe, expect, it, vi } from "vitest";
import type { DashboardWidget, WorkspaceMetric } from "@netrics/contracts";
import { renderI18n } from "@/lib/i18n/test-render";
import { WidgetPanel } from "../widget-panel";

// Dashboards and the Studio in English and German (#253, ADR 0016; web UI
// redesign, stage 5, Task 3: from studio-i18n.test.tsx, unchanged): the
// inspector.

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
}));

// Dashboards and the Studio in English and German (#253, ADR 0016).

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const noop = () => undefined;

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

const widget: DashboardWidget = {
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
};

describe("the Studio in German", () => {
  it("labels the widget panel", () => {
    const html = renderI18n(
      <WidgetPanel
        widget={widget}
        workspaceId={ID(3)}
        metrics={[downloads]}
        images={[]}
        problems={[]}
        timeZone="Europe/Berlin"
        dispatch={noop}
      />,
      "de",
    );
    expect(html).toContain(">Metrik</h2>");
    expect(html).toContain("Sp. 1, Z. 1 · 4×3");
    expect(html).toContain('<label for="widget-connection">Verbindung</label>');
    expect(html).toContain('<option value="avg">Mittelwert</option>');
    expect(html).toContain(
      '<option value="last_90_days">Letzte 90 Tage</option>',
    );
    expect(html).toContain('<option value="this_week">Diese Woche</option>');
    expect(html).toContain(
      "Angezeigt als <strong>Downloads · Alle Apps</strong>",
    );
    expect(html).toContain("Downloads (pro Land)");
    expect(html).toContain('<label for="widget-filter-territory">Land</label>');
    expect(html).toContain(">Widget löschen</button>");
    expect(html).not.toMatch(/>(Connection|Period|Delete widget)</);
  });
});

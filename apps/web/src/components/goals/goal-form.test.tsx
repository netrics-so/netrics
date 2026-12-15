import { describe, expect, it, vi } from "vitest";

import type { Goal, WorkspaceMetric } from "@netrics/contracts";

import { renderI18n } from "@/lib/i18n/test-render";

import { GoalForm } from "./goal-form";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));

// The Studio's gauge picker keeps this form until stage 5; its test moved
// here from the old Goals page's when that page was rebuilt (stage 3).

const WORKSPACE = "00000000-0000-4000-8000-000000000001";
const CONNECTION = "00000000-0000-4000-8000-000000000002";

const signups = {
  connectionId: CONNECTION,
  connectionName: "Demo",
  connectorId: "demo",
  key: "demo.signups",
  name: "Signups",
  description: "New signups per day.",
  kind: "delta",
  unit: "signups",
  granularity: "day",
  dimensions: ["resource"],
  aggregations: ["sum", "avg"],
  better: "higher",
  role: "primary",
} as unknown as WorkspaceMetric;

const position = {
  ...signups,
  key: "gsc.position",
  name: "Average position",
  kind: "gauge",
  unit: "position",
  aggregations: ["last"],
  better: "lower",
} as unknown as WorkspaceMetric;

const goal: Goal = {
  id: "00000000-0000-4000-8000-000000000010",
  name: "Monthly downloads · Wurfel",
  connectionId: CONNECTION,
  metricKey: "demo.signups",
  aggregation: "sum",
  period: "this_month",
  dimensions: { resource: "wurfel" },
  displayCurrency: null,
  target: 15_000,
  version: 1,
  resourceName: "Wurfel",
  allResourcesName: null,
  current: null,
  dashboards: [],
  createdAt: "2026-10-04T10:00:00.000Z",
  updatedAt: "2026-10-04T10:00:00.000Z",
};

describe("goal form", () => {
  it("offers the Studio's picker with goal periods and a target", () => {
    const html = renderI18n(
      <GoalForm
        workspaceId={WORKSPACE}
        metrics={[signups, position]}
        goal={goal}
        onSaved={() => {}}
        onCancel={() => {}}
      />,
    );
    expect(html).toContain('value="Monthly downloads · Wurfel"');
    expect(html).toContain('id="widget-metric"');
    // Lower-is-better metrics are not offered.
    expect(html).not.toContain("Average position");
    // Periods to date only, and only sum or last.
    expect(html).toContain(">This quarter<");
    expect(html).not.toContain(">Last 30 days<");
    expect(html).toContain(">Total<");
    expect(html).not.toContain(">Average per day<");
    expect(html).toContain('value="15000"');
    expect(html).toContain(">Save goal<");
  });
});

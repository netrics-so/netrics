// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Goal, WorkspaceMetric } from "@netrics/contracts";

import { mountI18n } from "@/lib/i18n/test-render";
import { goalsEn } from "@/messages/goals/en";

import { GoalFlyout } from "./goal-flyout";

vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
}));
// The flyout's lists come from the metric routes; here, fixed answers.
vi.mock("@/components/studio-editor/use-metric-choices", () => ({
  useResources: () => ({ resources: null, noun: null, error: null }),
  useCurrencies: () => ({
    totals: [{ currency: "EUR", total: 123_400 }],
    error: null,
  }),
  useDimensionValues: () => ({
    values: [{ key: "DE", label: "Germany" }],
    error: null,
  }),
}));

const t = goalsEn.goals.flyout;
const WORKSPACE = "00000000-0000-4000-8000-000000000001";
const CONNECTION = "00000000-0000-4000-8000-000000000002";

const signups = {
  connectionId: CONNECTION,
  connectionName: "Shop",
  connectorId: "demo",
  key: "shop.signups",
  name: "Signups",
  description: "",
  kind: "delta",
  unit: "signups",
  granularity: "day",
  dimensions: ["country"],
  aggregations: ["sum"],
  better: "higher",
  role: "primary",
} as unknown as WorkspaceMetric;

const revenue = {
  ...signups,
  key: "shop.revenue",
  name: "Revenue",
  unit: "currency_minor",
  dimensions: ["country", "currency"],
} as unknown as WorkspaceMetric;

const METRICS = [signups, revenue];

const goal: Goal = {
  id: "00000000-0000-4000-8000-000000000010",
  name: "Revenue DE",
  connectionId: CONNECTION,
  metricKey: "shop.revenue",
  aggregation: "sum",
  period: "this_month",
  dimensions: { country: "DE" },
  displayCurrency: "EUR",
  target: 1_000_000,
  version: 2,
  resourceName: null,
  allResourcesName: null,
  current: null,
  dashboards: [],
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
};

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

async function open(target: Goal | "new", edit = true) {
  ({ unmount } = await mountI18n(
    <GoalFlyout
      workspaceId={WORKSPACE}
      goal={target}
      metrics={METRICS}
      currency={{ displayCurrency: "EUR", convertible: ["EUR", "USD"] }}
      can={{ edit, remove: edit }}
      onOpenChange={() => {}}
      onSaved={() => {}}
      onDelete={() => {}}
    />,
  ));
}

const flyout = () =>
  document.querySelector<HTMLElement>('[data-testid="goal-flyout"]')!;
/** The control a visible label names. */
const control = (label: string) => {
  const element = [...flyout().querySelectorAll("label")].find(
    (candidate) => candidate.textContent === label,
  );
  return element ? document.getElementById(element.htmlFor) : null;
};
const buttons = (text: string) =>
  [...flyout().querySelectorAll<HTMLElement>("button")].filter(
    (button) => button.textContent === text,
  );

async function click(element: Element) {
  await act(async () => {
    (element as HTMLElement).click();
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

describe("GoalFlyout", () => {
  it("changing the metric from a count to an amount shows Currency", async () => {
    await open("new");
    expect(control(t.name)).not.toBeNull();
    expect(control(t.metric)?.textContent).toContain("Signups");
    expect(control(t.currency)).toBeNull();
    expect(control(t.target)).not.toBeNull();

    await click(control(t.metric)!);
    const revenueOption = [
      ...document.querySelectorAll<HTMLElement>('[role="option"]'),
    ].find((option) => option.textContent?.includes("Revenue"));
    await click(revenueOption!);

    expect(control(t.metric)?.textContent).toContain("Revenue");
    const currency = control(t.currency);
    expect(currency).not.toBeNull();
    // No currency yet: the field asks for one, the target has no unit.
    expect(currency?.textContent).toContain(t.currencyPlaceholder);
    expect(control(t.target)).not.toBeNull();
  });

  it("shows a goal's fields in the spec's order, its filter and its unit", async () => {
    await open(goal);
    const labels = [
      ...flyout().querySelectorAll<HTMLElement>(
        "label, legend, [data-slot='field-group-label']",
      ),
    ]
      .map((label) => label.textContent)
      .filter((text) => text && !text.startsWith("Filter "));
    expect(labels).toEqual([
      t.name,
      t.source,
      t.metric,
      t.currency,
      t.period,
      "Target in EUR",
    ]);
    expect((control(t.name) as HTMLInputElement).value).toBe("Revenue DE");
    expect((control("Target in EUR") as HTMLInputElement).value).toBe("10000");
    expect(control(t.currency)?.textContent).toContain("Converted to EUR");
    // The filters' one name is their section's heading: the region named
    // "Where it counts" holds the filter rows, and no other label or
    // legend names them again.
    const where = [...flyout().querySelectorAll("section")].find(
      (section) =>
        document.getElementById(section.getAttribute("aria-labelledby") ?? "")
          ?.textContent === t.sections.where,
    );
    expect(where).toBeDefined();
    expect(
      where!.querySelector(`[id="${control("Filter 1: value")?.id}"]`),
    ).not.toBeNull();
    expect(where!.querySelectorAll("legend, fieldset")).toHaveLength(0);
    const visibleLabels = [...where!.querySelectorAll("label")].filter(
      (label) =>
        !label.closest('[class*="sr-only"]') &&
        !label.className.includes("sr-only"),
    );
    expect(visibleLabels).toHaveLength(0);
    // The saved filter: its dimension and its value, named by number.
    expect(control("Filter 1: dimension")?.textContent).toContain("Country");
    expect(control("Filter 1: value")?.textContent).toContain("Germany");
    expect(buttons(t.save)).toHaveLength(1);
    expect(buttons(t.delete)).toHaveLength(1);
  });

  it("a viewer's flyout has no Save and every field read-only", async () => {
    await open(goal, false);
    expect(buttons(t.save)).toHaveLength(0);
    expect(buttons(t.create)).toHaveLength(0);
    expect(buttons(t.delete)).toHaveLength(0);
    expect(buttons(t.addFilter)).toHaveLength(0);
    expect(buttons("Close").length).toBeGreaterThan(0);
    const name = control(t.name) as HTMLInputElement;
    expect(name.readOnly).toBe(true);
    expect((control("Target in EUR") as HTMLInputElement).readOnly).toBe(true);
    for (const label of [t.source, t.metric, t.currency, t.period])
      expect(control(label)?.getAttribute("aria-readonly")).toBe("true");
    // Nothing to remove, nothing to type.
    expect(flyout().querySelector('[aria-label^="Remove filter"]')).toBeNull();
  });
});

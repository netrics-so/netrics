// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DashboardWidget, WorkspaceMetric } from "@netrics/contracts";

import type { StudioLoad } from "../../context/studio-load";
import { widgetTargetId } from "../../shared/studio-targets";
import { optionsOf } from "@/test/interact";
import {
  accessibleDescription,
  allByRole,
  byRole,
  queryByRole,
} from "@/test/roles";

import {
  ID,
  click,
  inspector,
  mountStudio,
  settle,
  stubStudioBrowser,
  testDashboard,
  testLoad,
  type,
} from "../test-studio";

/*
 * The metric family's fields: metric, line, bar and table (spec "Per
 * type"; web UI redesign, stage 5), in the real Studio, found by
 * role and name as a person finds them. The old cases of
 * legacy-fields.test.tsx for this family moved here.
 */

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
  description: "First-time downloads.",
  kind: "counter",
  unit: "count",
  granularity: "day",
  dimensions: ["resource", "territory"],
  aggregations: ["sum", "avg"],
  better: "higher",
  role: "primary",
} as WorkspaceMetric;
const proceeds = {
  ...downloads,
  key: "proceeds",
  name: "Proceeds",
  description: "",
  unit: "currency_minor",
  dimensions: ["resource", "currency"],
  aggregations: ["sum"],
} as WorkspaceMetric;
const rating = {
  ...downloads,
  key: "rating",
  name: "Average rating",
  description: "",
  kind: "gauge",
  dimensions: [],
  aggregations: ["last"],
} as WorkspaceMetric;

const binding = {
  title: null,
  connectionId: ID(9),
  metricKey: "downloads",
  aggregation: "sum" as const,
  period: "last_30_days" as const,
  dimensions: {},
  displayCurrency: null,
  resourceName: null,
  allResourcesName: "All apps",
};
const place = { x: 0, y: 0, w: 4, h: 3 };

const metric = {
  type: "metric",
  id: ID(11),
  ...place,
  ...binding,
  options: { showSparkline: true, showChange: false },
} as DashboardWidget;
const line = {
  type: "line",
  id: ID(11),
  ...place,
  ...binding,
  options: { showPrevious: false, showAxis: true },
} as DashboardWidget;
const bar = {
  type: "bar",
  id: ID(11),
  ...place,
  ...binding,
  options: { groupBy: "territory", limit: 7 },
} as DashboardWidget;
const table = {
  type: "table",
  id: ID(11),
  ...place,
  ...binding,
  options: {
    groupBy: "territory",
    limit: 5,
    showChange: true,
    showOthers: false,
  },
} as DashboardWidget;

const barOf = () =>
  document.querySelector<HTMLElement>('[data-testid="studio-bar"]')!;

/** The Studio on `widget`, selected, on its `tab`. */
async function open(
  widget: DashboardWidget,
  tab: "Data" | "Style" = "Data",
  load: Partial<StudioLoad> = {},
  locale: "en" | "de" = "en",
) {
  ({ unmount } = await mountStudio(
    testDashboard([{ id: ID(2), widgets: [widget] }]),
    testLoad({
      metrics: [downloads, proceeds, rating],
      degradable: {
        projects: [],
        devices: [],
        convertible: ["EUR", "USD"],
        goals: [],
      },
      ...load,
    } as Partial<StudioLoad>),
    locale,
  ));
  await settle(20);
  await click(document.getElementById(widgetTargetId(widget.id))!);
  await click(byRole("tab", new RegExp(`^${tab}`), inspector()));
}

/** The open tab's panel. */
const panel = () =>
  inspector().querySelector<HTMLElement>(
    '[role="tabpanel"]:not([hidden]):not([data-hidden])',
  )!;

describe("the metric family's Data tab", () => {
  it.each([
    ["metric", metric],
    ["line", line],
    ["bar", bar],
    ["table", table],
  ] as const)(
    "%s: each field by its label, on the package",
    async (_, widget) => {
      await open(widget);
      const data = panel();
      const source = byRole("combobox", "Source", data);
      expect(source.textContent).toContain("App Store");
      const chosen = byRole("combobox", "Metric", data);
      expect(chosen.textContent).toContain("Downloads");
      expect(accessibleDescription(chosen)).toContain("First-time downloads.");
      expect(byRole("combobox", "Aggregation", data).textContent).toContain(
        "Total",
      );
      expect(byRole("combobox", "Period", data).textContent).toContain(
        "Last 30 days",
      );
      // The other dimension can be filtered: a filter group with "Add
      // filter" (a bar and a table do not filter on what they group by).
      const filters = queryByRole("group", "Filters", data);
      if (widget.type === "bar" || widget.type === "table") {
        expect(filters).toBeNull();
        expect(byRole("combobox", "Group by", data).textContent).toContain(
          "Territory",
        );
        const count = byRole(
          "spinbutton",
          widget.type === "bar" ? "Bars" : "Rows",
          data,
        ) as HTMLInputElement;
        expect(count.value).toBe(widget.type === "bar" ? "7" : "5");
      } else {
        expect(filters).not.toBeNull();
        expect(byRole("button", "Add filter", filters!)).toBeDefined();
        expect(queryByRole("combobox", "Group by", data)).toBeNull();
      }
      // No old field markup is left in the tab.
      expect(data.querySelector(".studio-page")).toBeNull();
      expect(data.querySelector("select")).toBeNull();
    },
  );

  it("offers the periods in their order and the metric's aggregations", async () => {
    await open(metric);
    const periods = await optionsOf(byRole("combobox", "Period", panel()));
    // Periods to date sit before the rolling period of their length.
    expect(periods.slice(0, 4)).toEqual([
      "Today",
      "This week",
      "Last 7 days",
      "This month",
    ]);
    expect(periods).toContain("Last 90 days");
    expect(await optionsOf(byRole("combobox", "Aggregation", panel()))).toEqual(
      ["Total", "Average"],
    );
  });

  it("a metric with one aggregation shows no Aggregation field", async () => {
    await open({
      ...metric,
      metricKey: "rating",
      aggregation: "last",
    } as DashboardWidget);
    expect(byRole("combobox", "Metric", panel()).textContent).toContain(
      "Average rating",
    );
    expect(byRole("combobox", "Source", panel())).toBeDefined();
    expect(queryByRole("combobox", "Aggregation", panel())).toBeNull();
  });

  it("a metric that is gone keeps its binding and the Metric combobox says it is unavailable", async () => {
    await open({ ...metric, metricKey: "gone" } as DashboardWidget);
    const chosen = byRole("combobox", "Metric", panel());
    expect(chosen.textContent).toContain("gone (not available)");
    // The source is still named, and nothing was changed on its own.
    expect(byRole("combobox", "Source", panel()).textContent).toContain(
      "App Store",
    );
    expect(
      byRole("button", "Save", barOf()).getAttribute("aria-disabled") ?? "",
    ).not.toBe("false");
    expect(document.body.textContent).not.toContain("Unsaved changes");
  });

  it("a removed connection is named so on the Source", async () => {
    await open({
      ...metric,
      connectionId: ID(99),
      metricKey: "lost",
    } as DashboardWidget);
    expect(byRole("combobox", "Source", panel()).textContent).toContain(
      "Removed connection",
    );
  });

  it("adds a filter as a row with its dimension and value, and removes it", async () => {
    await open(metric);
    const filters = byRole("group", "Filters", panel());
    await click(byRole("button", "Add filter", filters));
    const dimension = byRole("combobox", "Filter 1: dimension", filters);
    expect(dimension.textContent).toContain("Territory");
    expect(byRole("combobox", "Filter 1: value", filters)).toBeDefined();
    // Every dimension has a row: no other can be added, and it says why.
    const add = byRole("button", "Add filter", filters);
    expect(add.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleDescription(add)).toContain(
      "Every dimension of this metric has a filter.",
    );
    await click(byRole("button", "Remove filter 1", filters));
    expect(queryByRole("combobox", "Filter 1: dimension", filters)).toBeNull();
  });

  it("a set filter shows as its row with the value, and removing it clears it", async () => {
    await open({
      ...metric,
      dimensions: { territory: "DE" },
    } as DashboardWidget);
    const filters = byRole("group", "Filters", panel());
    expect(
      byRole("combobox", "Filter 1: value", filters).textContent,
    ).toContain("DE");
    await click(byRole("button", "Remove filter 1", filters));
    expect(document.body.textContent).toContain("Unsaved changes");
    expect(queryByRole("combobox", "Filter 1: value", filters)).toBeNull();
  });

  it("Bars takes 3 to 10; another number is held as unfinished and Save says so", async () => {
    await open(bar);
    const bars = byRole("spinbutton", "Bars", panel()) as HTMLInputElement;
    await type(bars, "12");
    expect(bars.value).toBe("12");
    await click(byRole("button", "Save", barOf()));
    await settle();
    const item = byRole("link", "Finish or clear “Bars”.");
    await click(item);
    await settle(50);
    expect(document.activeElement).toBe(byRole("spinbutton", "Bars", panel()));
    // The held text goes with the field: a metric has no bars.
    await click(byRole("combobox", "Type", inspector()));
    await click(byRole("option", /^Metric/));
    await click(byRole("button", "Save", barOf()));
    await settle();
    expect(document.body.textContent).not.toContain("Finish or clear “Bars”.");
  });

  it("dashboard filters are a group of checkboxes after the fields; unticking one asks for a reason", async () => {
    ({ unmount } = await mountStudio(
      testDashboard([{ id: ID(2), widgets: [metric] }], {
        settings: {
          showHeader: true,
          autoAdvance: true,
          defaultSlideSeconds: 20,
          transition: "fade",
          themeBuiltin: "netrics_dark",
          themeId: null,
          accentColor: null,
          logoImageId: null,
          dataFilters: [
            {
              id: "store",
              name: "Store",
              type: "string",
              mode: "values",
              mappings: [],
              defaultValue: null,
            },
          ],
        },
      } as never),
      testLoad({ metrics: [downloads, proceeds, rating] }),
    ));
    await settle(20);
    await click(document.getElementById(widgetTargetId(metric.id))!);
    const group = byRole("group", "Applies", panel());
    // After the binding's own filters.
    expect(
      byRole("group", "Filters", panel()).compareDocumentPosition(group) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const store = byRole("checkbox", "Store", group);
    expect(store.getAttribute("aria-checked")).toBe("true");
    await click(store);
    expect(
      (
        byRole(
          "textbox",
          "Why Store does not apply",
          panel(),
        ) as HTMLInputElement
      ).value,
    ).toBe("Independent total; this filter does not apply.");
    expect(document.body.textContent).toContain("Unsaved changes");
  });
});

describe("held texts", () => {
  it("a held Bars text goes with its widget when the widget is deleted", async () => {
    await open(bar);
    await type(byRole("spinbutton", "Bars", panel()), "12");
    await click(byRole("button", "Delete widget", inspector()));
    await click(byRole("button", "Save", barOf()));
    await settle();
    expect(document.body.textContent).not.toContain("Finish or clear “Bars”.");
  });

  it("App or site whose list failed says so, offers Try again, and reads it again", async () => {
    const fetch = vi.fn(
      async (_input: RequestInfo | URL) => new Response("{}", { status: 503 }),
    );
    vi.stubGlobal("fetch", fetch);
    await open(metric);
    const field = byRole("combobox", "Resource", panel());
    const reads = () =>
      fetch.mock.calls.filter(([url]) =>
        String(url).includes("/metrics/resources"),
      ).length;
    const before = reads();
    expect(before).toBeGreaterThan(0);
    expect(accessibleDescription(field)).not.toBe("");
    // The picker says the failure with its named retry (#1470), which
    // reads the list again.
    expect(accessibleDescription(field)).toContain(
      "The resources could not be loaded.",
    );
    await click(field);
    await click(byRole("button", "Try again: resources"));
    await settle(20);
    expect(reads()).toBeGreaterThan(before);
  });

  it("App or site whose list failed says the provider's reason, as before", async () => {
    // The provider's own (redacted) words, which a retry may not mend.
    const reason = "The App Store Connect key was revoked.";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).includes("/metrics/resources")
          ? new Response(JSON.stringify({ error: reason }), {
              status: 502,
              headers: { "content-type": "application/json" },
            })
          : new Response("{}", { status: 503 }),
      ),
    );
    await open(metric);
    const field = byRole("combobox", "Resource", panel());
    expect(accessibleDescription(field)).toContain(
      `The resources could not be loaded. ${reason}`,
    );
  });

  it("App or site whose list failed: choosing All changes nothing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 503 })),
    );
    await open(metric);
    await click(byRole("combobox", "Resource", panel()));
    const all = allByRole("option").find((option) =>
      option.textContent?.startsWith("All"),
    );
    expect(all).toBeDefined();
    await click(all!);
    await settle(20);
    expect(document.body.textContent).not.toContain("Unsaved changes");
  });
});

describe("currencies that failed", () => {
  it("the widget's currencies that could not be read are read again with Try again", async () => {
    const fetch = vi.fn(
      async (_input: RequestInfo | URL) => new Response("{}", { status: 503 }),
    );
    vi.stubGlobal("fetch", fetch);
    await open({
      ...metric,
      metricKey: "proceeds",
      options: { showSparkline: true, showChange: true },
    } as DashboardWidget);
    await settle(20);
    const reads = () =>
      fetch.mock.calls.filter(([url]) =>
        String(url).includes("/metrics/currencies"),
      ).length;
    const before = reads();
    expect(before).toBeGreaterThan(0);
    const currency = byRole("combobox", "Currency", panel());
    expect(currency.getAttribute("aria-invalid")).toBe("true");
    // Named, told apart from App or site's (#1470).
    await click(byRole("button", "Try again: currencies", panel()));
    await settle(20);
    expect(reads()).toBeGreaterThan(before);
  });
});

describe("Try again that mends the read", () => {
  it("goes with the failure and leaves the focus on the Currency field, not the page", async () => {
    let failing = true;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).includes("/metrics/currencies") && !failing
          ? new Response(JSON.stringify({ currencies: [] }), { status: 200 })
          : new Response("{}", { status: 503 }),
      ),
    );
    await open({
      ...metric,
      metricKey: "proceeds",
      options: { showSparkline: true, showChange: true },
    } as DashboardWidget);
    await settle(20);
    const retry = byRole("button", "Try again: currencies", panel());
    failing = false;
    await act(async () => retry.focus());
    await click(retry);
    await settle(50);
    expect(retry.isConnected).toBe(false);
    expect(document.activeElement).toBe(
      byRole("combobox", "Currency", panel()),
    );
  });
});

describe("retries in sight (#1470)", () => {
  it("two failed lists show retry buttons with distinct names", async () => {
    // Every read fails: the published models and tables (the banner), the
    // widget's apps and its currencies.
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 503 })),
    );
    await open({
      ...metric,
      metricKey: "proceeds",
      options: { showSparkline: true, showChange: true },
    } as DashboardWidget);
    await settle(20);
    // The App or site picker open, beside the Currency field and the
    // banner: each retry in sight says what it reads again.
    await click(byRole("combobox", "Resource", panel()));
    const names = allByRole("button")
      .map((button) => button.textContent?.trim() ?? "")
      .filter((name) => name.startsWith("Try again"));
    expect(names.length).toBeGreaterThanOrEqual(3);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toEqual(
      expect.arrayContaining(["Try again: resources", "Try again: currencies"]),
    );
  });
});

describe("retries in sight on a compare widget (#1470)", () => {
  it("two failed lists show retry buttons with distinct names: Top and Bottom, conversions and currencies", async () => {
    // Every read fails, the conversions too; both sides count an amount
    // per currency, so each side's Currency field offers its retry.
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 503 })),
    );
    const compare = {
      type: "compare",
      id: ID(11),
      ...place,
      ...binding,
      metricKey: "proceeds",
      denominator: {
        connectionId: ID(9),
        metricKey: "proceeds",
        aggregation: "sum",
        dimensions: {},
        resourceName: null,
        allResourcesName: null,
      },
      options: { format: "percent", ratioLabel: null, showChange: true },
    } as unknown as DashboardWidget;
    await open(compare, "Data", {
      degradable: {
        projects: [],
        devices: [],
        convertible: null,
        goals: [],
      },
    } as Partial<StudioLoad>);
    await settle(20);
    const names = allByRole("button", undefined, panel())
      .map((button) => button.textContent?.trim() ?? "")
      .filter((name) => name.startsWith("Try again"));
    expect(names).toEqual([
      "Try again: currencies (Top)",
      "Try again: currencies (Bottom)",
    ]);
    expect(new Set(names).size).toBe(names.length);
  });

  it("the conversions alone failing name their own list, per side", async () => {
    // The widget's currencies read; only the conversions failed.
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).includes("/metrics/currencies")
          ? new Response(
              JSON.stringify({ currencies: [{ currency: "USD", total: 1 }] }),
              {
                status: 200,
                headers: { "content-type": "application/json" },
              },
            )
          : new Response("{}", { status: 503 }),
      ),
    );
    const compare = {
      type: "compare",
      id: ID(11),
      ...place,
      ...binding,
      metricKey: "proceeds",
      denominator: {
        connectionId: ID(9),
        metricKey: "proceeds",
        aggregation: "sum",
        dimensions: {},
        resourceName: null,
        allResourcesName: null,
      },
      options: { format: "percent", ratioLabel: null, showChange: true },
    } as unknown as DashboardWidget;
    await open(compare, "Data", {
      degradable: {
        projects: [],
        devices: [],
        convertible: null,
        goals: [],
      },
    } as Partial<StudioLoad>);
    await settle(20);
    const names = allByRole("button", undefined, panel())
      .map((button) => button.textContent?.trim() ?? "")
      .filter((name) => name.startsWith("Try again"));
    expect(names).toEqual([
      "Try again: converted currencies (Top)",
      "Try again: converted currencies (Bottom)",
    ]);
  });
});

describe("the metric family's Style tab (from WIDGET_TABS)", () => {
  it("the Style tab holds Show change and Sparkline for metric", async () => {
    await open(metric, "Style");
    const style = panel();
    const change = byRole(
      "switch",
      "Change against the previous period",
      style,
    );
    const sparkline = byRole("switch", "Sparkline", style);
    expect(change.getAttribute("aria-checked")).toBe("false");
    expect(sparkline.getAttribute("aria-checked")).toBe("true");
    await click(change);
    expect(
      byRole(
        "switch",
        "Change against the previous period",
        panel(),
      ).getAttribute("aria-checked"),
    ).toBe("true");
  });

  it("a line's Previous period and Axis labels; a table's change and Others; a bar has nothing to style", async () => {
    await open(line, "Style");
    expect(
      byRole("switch", "Previous period (dashed)", panel()).getAttribute(
        "aria-checked",
      ),
    ).toBe("false");
    expect(
      byRole("switch", "Axis labels", panel()).getAttribute("aria-checked"),
    ).toBe("true");
    await unmount!();
    unmount = null;
    document.body.innerHTML = "";
    await open(table, "Style");
    expect(allByRole("switch", undefined, panel())).toHaveLength(2);
    expect(
      byRole("switch", "“Others” row with the rest added up", panel()),
    ).toBeDefined();
    await unmount!();
    unmount = null;
    document.body.innerHTML = "";
    await open(bar, "Style");
    expect(panel().textContent).toContain("This type has no style settings.");
  });
});

describe("currency", () => {
  /** The widget's currencies answer; everything else fails. */
  function stubCurrencies() {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).includes("/metrics/currencies")
          ? new Response(
              JSON.stringify({
                currencies: [
                  { currency: "USD", total: 120000 },
                  { currency: "JPY", total: 9000 },
                ],
              }),
              { status: 200, headers: { "content-type": "application/json" } },
            )
          : new Response("{}", { status: 503 }),
      ),
    );
  }
  const amount = {
    ...metric,
    metricKey: "proceeds",
    options: { showSparkline: true, showChange: true },
  } as DashboardWidget;

  it("offers the display currency, conversions and exact currencies", async () => {
    stubCurrencies();
    await open(amount);
    await settle(20);
    const currency = byRole("combobox", "Currency", panel());
    expect(await optionsOf(currency)).toEqual([
      "Workspace: converted to EUR (≈)",
      "Converted to EUR",
      "Converted to USD",
      expect.stringContaining("USD"),
      expect.stringContaining("JPY"),
    ]);
  });

  it("with the conversion list null the Currency select offers display and exact and shows its load error", async () => {
    stubCurrencies();
    await open(amount, "Data", {
      degradable: {
        projects: [],
        devices: [],
        convertible: null,
        goals: [],
      },
    } as unknown as Partial<StudioLoad>);
    await settle(20);
    const currency = byRole("combobox", "Currency", panel());
    expect(accessibleDescription(currency)).toContain(
      "Converted currencies could not be loaded",
    );
    const offered = await optionsOf(currency);
    expect(offered.some((name) => name.startsWith("Converted to"))).toBe(false);
    expect(offered).toContain("Workspace: converted to EUR (≈)");
  });
});

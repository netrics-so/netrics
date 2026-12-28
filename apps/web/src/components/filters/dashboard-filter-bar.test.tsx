// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type {
  DashboardDataFilter,
  DashboardFilterValue,
} from "@netrics/domain";

import { webTranslator } from "@/lib/i18n/catalogs";
import { mountI18n, renderI18n } from "@/lib/i18n/test-render";
import { dashboardsEn } from "@/messages/dashboards/en";
import { byRole, queryByRole } from "@/test/roles";
import { click, settle, typeInto } from "@/test/interact";
import { dataEn } from "@/messages/data/en";
import { screensEn } from "@/messages/screens/en";

import { DashboardFilterBar, filterSummary } from "./dashboard-filter-bar";

/*
 * The shared filter bar (spec "The filter bar", #1302): its line per
 * filter, the phone's one button and
 * sheet, Reset only while a value is set, where the values are read, and
 * the preview reset when the filters change (#56).
 */

const t = dashboardsEn.filterBar;
const screens = screensEn.screens.flyout;
const invalid = dataEn.data.dashboard.invalidValue;
const W = "00000000-0000-4000-8000-000000000001";
const DASHBOARD = "00000000-0000-4000-8000-000000000004";

function values(
  id: string,
  name: string,
  mappings: DashboardDataFilter["mappings"] = [
    { modelId: "00000000-0000-4000-8000-0000000000aa", dimensionId: id },
  ],
): DashboardDataFilter {
  return {
    id,
    name,
    type: "string",
    mode: "values",
    mappings,
    defaultValue: null,
  };
}

const day: DashboardDataFilter = {
  id: "day",
  name: "Day",
  type: "date",
  mode: "range",
  mappings: [],
  defaultValue: null,
};

/** Every request, by method, path and body. */
let requests: { method: string; path: string; body: unknown }[] = [];

let mounted: { unmount(): Promise<void> } | null = null;
beforeEach(() => {
  requests = [];
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push({
        method: init?.method ?? "GET",
        path: new URL(String(input), "http://localhost").pathname,
        body: init?.body ? JSON.parse(String(init.body)) : null,
      });
      return Response.json({ values: [], total: 0, offset: 0 });
    }),
  );
});
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("filterSummary", () => {
  const words = webTranslator("en", "filterBar");
  const region = values("region", "Region");
  it("none, one, three values and a range", () => {
    expect(filterSummary(region, undefined, words)).toBe("Region: All");
    expect(filterSummary(region, null, words)).toBe("Region: All");
    expect(
      filterSummary(region, { kind: "values", values: ["EU"] }, words),
    ).toBe("Region: EU");
    expect(
      filterSummary(
        region,
        { kind: "values", values: ["EU", "US", "APAC"] },
        words,
      ),
    ).toBe("Region: 3 values");
    expect(
      filterSummary(
        day,
        { kind: "range", from: "2026-01-01", to: null },
        words,
      ),
    ).toBe("Day: 2026-01-01 – …");
    expect(
      filterSummary(day, { kind: "range", from: null, to: null }, words),
    ).toBe("Day: All");
  });

  it("a day range in the locale's dates, in en and de (#619)", () => {
    const view = (locale: "en" | "de") =>
      renderI18n(
        <DashboardFilterBar
          workspaceId={W}
          filters={[day]}
          values={{
            day: { kind: "range", from: "2026-01-01", to: "2026-01-07" },
          }}
          onValuesChange={() => {}}
        />,
        locale,
      );
    const de = view("de");
    expect(de).toContain("Day: 01.01.2026 – 07.01.2026");
    expect(view("en")).toContain("Day: Jan 1, 2026 – Jan 7, 2026");
  });
});

/** The bar holding its own values, as a page does. */
function Host({
  filters,
  initial = {},
  valuesFrom,
  seen,
}: {
  filters: DashboardDataFilter[];
  initial?: Record<string, DashboardFilterValue>;
  valuesFrom?: { dashboardId?: string; versions?: Record<string, number> };
  seen?: (values: Record<string, DashboardFilterValue>) => void;
}) {
  const [shown, setShown] = useState(initial);
  const [list, setList] = useState(filters);
  return (
    <>
      <DashboardFilterBar
        workspaceId={W}
        filters={list}
        values={shown}
        onValuesChange={(next) => {
          seen?.(next);
          setShown(next);
        }}
        {...(valuesFrom ? { valuesFrom } : {})}
      />
      <button
        type="button"
        onClick={() => setList([...list, values("channel", "Channel")])}
      >
        Add a filter
      </button>
    </>
  );
}

describe("DashboardFilterBar", () => {
  it('below 720 px one "Filters" button with the count of set filters', async () => {
    mounted = await mountI18n(
      <Host
        filters={[values("region", "Region"), values("store", "Store"), day]}
        initial={{
          region: { kind: "values", values: ["EU"] },
          day: { kind: "range", from: "2026-01-01", to: null },
        }}
      />,
    );
    const bar = byRole("search", t.label);
    // Both forms are in the page from the first paint; CSS shows one at
    // 720 px (the journey checks what a phone and a laptop see): below
    // it the one button with the count, the row of filters hidden.
    const open = byRole("button", t.filtersSet.replace("{count}", "2"), bar);
    expect(open.className).toMatch(/(^| )phone:hidden( |$)/);
    const row = byRole("button", "Region: EU", bar).closest(
      '[data-slot="scroll-row"]',
    )!;
    expect(row.className).toMatch(/(^| )max-phone:hidden( |$)/);
    expect(byRole("button", t.reset, bar).className).toMatch(
      /(^| )max-phone:hidden( |$)/,
    );
    // It opens the sheet with every filter as a field, Reset and Done.
    await click(open);
    const sheet = byRole("dialog", t.filters);
    expect(byRole("combobox", "Region", sheet)).toBeDefined();
    expect(byRole("combobox", "Store", sheet)).toBeDefined();
    expect(byRole("group", "Day", sheet)).toBeDefined();
    await click(byRole("button", t.reset, sheet));
    await click(byRole("button", t.done, sheet));
    expect(queryByRole("dialog", t.filters)).toBeNull();
    expect(byRole("button", t.filters, bar)).toBeDefined();
  });

  it("from 720 px one button per filter with its line", async () => {
    mounted = await mountI18n(
      <Host
        filters={[values("region", "Region"), values("store", "Store")]}
        initial={{ region: { kind: "values", values: ["EU", "US"] } }}
      />,
    );
    const bar = byRole("search", t.label);
    expect(byRole("button", "Region: 2 values", bar)).toBeDefined();
    expect(byRole("button", "Store: All", bar)).toBeDefined();
  });

  it("one chosen model value is named by its label; nothing chosen reads nothing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        requests.push({
          method: init?.method ?? "GET",
          path: new URL(String(input), "http://localhost").pathname,
          body: init?.body ? JSON.parse(String(init.body)) : null,
        });
        return Response.json({
          values: ["EU"],
          labels: ["Europe"],
          total: 1,
          offset: 0,
        });
      }),
    );
    mounted = await mountI18n(
      <Host
        filters={[values("region", "Region"), values("store", "Store")]}
        initial={{ region: { kind: "values", values: ["EU"] } }}
      />,
    );
    await settle(500);
    expect(byRole("button", "Region: Europe")).toBeDefined();
    // Store has nothing chosen: none of its values were read.
    expect(
      requests.filter((request) => request.path.includes("/dimensions/store/")),
    ).toEqual([]);
  });

  describe("a chosen value's label is read", () => {
    const labelled = () =>
      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
          requests.push({
            method: init?.method ?? "GET",
            path: new URL(String(input), "http://localhost").pathname,
            body: init?.body ? JSON.parse(String(init.body)) : null,
          });
          return Response.json({
            values: ["EU"],
            labels: ["Europe"],
            total: 1,
            offset: 0,
          });
        }),
      );
    const regionReads = () =>
      requests.filter((request) => request.path.includes("/dimensions/region/"))
        .length;
    const width = (px: number) =>
      vi.stubGlobal("matchMedia", (query: string) => ({
        matches: Number(/min-width: (\d+)px/.exec(query)?.[1] ?? 0) <= px,
        media: query,
        addEventListener() {},
        removeEventListener() {},
      }));

    it("exactly once for the bar's button, however often it renders", async () => {
      labelled();
      width(1280);
      mounted = await mountI18n(
        <Host
          filters={[values("region", "Region"), values("store", "Store")]}
          initial={{ region: { kind: "values", values: ["EU"] } }}
        />,
      );
      await settle(500);
      expect(byRole("button", "Region: Europe")).toBeDefined();
      // Another filter's value changes: the bar renders again, the label
      // is not read again.
      await click(byRole("button", "Add a filter"));
      await settle(200);
      expect(regionReads()).toBe(1);
    });

    it("not on a phone, where the bar's buttons are hidden: the sheet reads it when it opens", async () => {
      labelled();
      width(375);
      mounted = await mountI18n(
        <Host
          filters={[values("region", "Region"), values("store", "Store")]}
          initial={{ region: { kind: "values", values: ["EU"] } }}
        />,
      );
      await settle(500);
      expect(regionReads()).toBe(0);
      await click(byRole("button", t.filtersSet.replace("{count}", "1")));
      await settle(500);
      expect(regionReads()).toBe(1);
    });
  });

  it("Reset filters also clears a range text that is no value", async () => {
    // A whole-number range: "1.5" is a number but not a whole one.
    const ordered: DashboardDataFilter = {
      id: "at",
      name: "Orders",
      type: "integer",
      mode: "range",
      mappings: [],
      defaultValue: null,
    };
    mounted = await mountI18n(
      <Host
        filters={[ordered]}
        initial={{
          at: { kind: "range", from: 2, to: null },
        }}
      />,
    );
    // In the sheet, which stays open across Reset.
    await click(byRole("button", t.filtersSet.replace("{count}", "1")));
    const sheet = byRole("dialog", t.filters);
    const to = byRole("spinbutton", screens.scopeTo, sheet) as HTMLInputElement;
    await typeInto(to, "1.5");
    await settle();
    expect(to.value).toBe("1.5");
    expect(sheet.textContent).toContain(invalid);
    await click(byRole("button", t.reset, sheet));
    expect(
      (byRole("spinbutton", screens.scopeTo, sheet) as HTMLInputElement).value,
    ).toBe("");
    expect(sheet.textContent).not.toContain(invalid);
  });

  it("Reset filters clears a range text that is no value also when that range's value stays the same", async () => {
    const ordered: DashboardDataFilter = {
      id: "at",
      name: "Orders",
      type: "integer",
      mode: "range",
      mappings: [],
      defaultValue: null,
    };
    const spent: DashboardDataFilter = {
      ...ordered,
      id: "spent",
      name: "Spent",
    };
    mounted = await mountI18n(
      <Host
        filters={[ordered, spent]}
        // Orders has a value, so Reset is offered; Spent has none.
        initial={{ at: { kind: "range", from: 2, to: null } }}
      />,
    );
    await click(byRole("button", t.filtersSet.replace("{count}", "1")));
    const sheet = byRole("dialog", t.filters);
    const spentTo = () =>
      byRole(
        "spinbutton",
        screens.scopeTo,
        byRole("group", "Spent", sheet),
      ) as HTMLInputElement;
    await typeInto(spentTo(), "1.5");
    await settle();
    expect(spentTo().value).toBe("1.5");
    expect(sheet.textContent).toContain(invalid);
    // Spent's value stays none: only Orders' value changes.
    await click(byRole("button", t.reset, sheet));
    expect(spentTo().value).toBe("");
    expect(sheet.textContent).not.toContain(invalid);
  });

  it("Reset filters only while a value is set", async () => {
    // Nothing set, or a value equal to the default: no Reset.
    mounted = await mountI18n(
      <Host
        filters={[values("region", "Region")]}
        initial={{ region: null }}
      />,
    );
    expect(queryByRole("button", t.reset)).toBeNull();
    await mounted.unmount();
    document.body.innerHTML = "";
    const seen = vi.fn();
    mounted = await mountI18n(
      <Host
        filters={[values("region", "Region")]}
        initial={{ region: { kind: "values", values: ["EU"] } }}
        seen={seen}
      />,
    );
    const bar = byRole("search", t.label);
    await click(byRole("button", t.reset, bar));
    expect(seen).toHaveBeenLastCalledWith({});
    expect(queryByRole("button", t.reset)).toBeNull();
    expect(byRole("button", "Region: All", bar)).toBeDefined();
  });

  it("the dashboard page reads values from the dashboard, the Studio at the pinned versions", async () => {
    const table = "prepared:00000000-0000-4000-8000-0000000000dd:sales";
    // The dashboard page: the saved filter's values.
    mounted = await mountI18n(
      <Host
        filters={[values("region", "Region")]}
        valuesFrom={{ dashboardId: DASHBOARD }}
      />,
    );
    await click(byRole("button", "Region: All"));
    await settle(200);
    expect(requests.map((request) => request.path)).toContain(
      `/v1/workspaces/${W}/dashboards/${DASHBOARD}/filters/region/values`,
    );
    await mounted.unmount();
    document.body.innerHTML = "";
    requests = [];
    // The Studio: the table at the version the draft pins.
    mounted = await mountI18n(
      <Host
        filters={[values("region", "Region", [{ table, fieldId: "region" }])]}
        valuesFrom={{ versions: { [table]: 3 } }}
      />,
    );
    await click(byRole("button", "Region: All"));
    await settle(200);
    const read = requests.find((request) =>
      request.path.endsWith("/dashboards/tables/values"),
    );
    expect(read?.body).toMatchObject({
      table: { ref: table, version: 3 },
      fieldId: "region",
    });
  });

  it("the preview values reset when the filters change (#56)", async () => {
    const seen = vi.fn();
    mounted = await mountI18n(
      <Host
        filters={[values("region", "Region")]}
        initial={{ region: { kind: "values", values: ["EU"] } }}
        seen={seen}
      />,
    );
    expect(byRole("button", "Region: EU")).toBeDefined();
    expect(seen).not.toHaveBeenCalled();
    await click(byRole("button", "Add a filter"));
    expect(seen).toHaveBeenCalledWith({});
    expect(byRole("button", "Region: All")).toBeDefined();
    expect(byRole("button", "Channel: All")).toBeDefined();
  });
});

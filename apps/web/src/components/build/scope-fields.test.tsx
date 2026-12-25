// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type {
  DashboardDataFilter,
  DashboardFilterValue,
} from "@netrics/domain";

import { mountI18n } from "@/lib/i18n/test-render";
import { screensEn } from "@/messages/screens/en";

import { ScopeFields } from "./scope-fields";

/*
 * A screen's fixed scope as fields (spec "Screens", "Limit what this
 * screen shows"): one Checkbox per shared filter of the dashboard, the
 * values of a ticked values filter in a Combobox the server searches, a
 * range as two Inputs, and a scoped filter the dashboard no longer has
 * listed so it can be unticked.
 */

type Answer = {
  values: unknown[];
  labels?: string[];
  total: number;
  offset: number;
};
const loads: { search: string; offset: number; from?: unknown }[] = [];
vi.mock("@/lib/dashboard-data-api", () => ({
  loadDimensionValues: async (
    _workspaceId: string,
    _mapping: unknown,
    search: string,
    offset: number,
    from?: unknown,
  ): Promise<Answer> => {
    loads.push({ search, offset, from });
    // A model dimension: codes with names, looked up by their text.
    const all = [
      { value: "DE", label: "Germany" },
      { value: "FR", label: "France" },
    ].filter((entry) => search === "" || entry.value.includes(search));
    return {
      values: all.map((entry) => entry.value),
      labels: all.map((entry) => entry.label),
      total: all.length,
      offset,
    };
  },
}));

const t = screensEn.screens.flyout;

const COUNTRY: DashboardDataFilter = {
  id: "country",
  name: "Country",
  type: "string",
  mode: "values",
  mappings: [{ modelId: "m", dimensionId: "country" }],
  defaultValue: null,
};
const DAY: DashboardDataFilter = {
  id: "day",
  name: "Day",
  type: "date",
  mode: "range",
  mappings: [{ table: "orders", fieldId: "day" }],
  defaultValue: null,
};
const AMOUNT: DashboardDataFilter = {
  id: "amount",
  name: "Amount",
  type: "number",
  mode: "range",
  mappings: [{ table: "orders", fieldId: "amount" }],
  defaultValue: null,
};

let current: Record<string, DashboardFilterValue> = {};
function Harness({
  filters,
  initial,
  valuesFrom,
}: {
  filters: DashboardDataFilter[];
  initial: Record<string, DashboardFilterValue>;
  valuesFrom?: { versions: Record<string, number> };
}) {
  const [value, setValue] = useState(initial);
  current = value;
  return (
    <ScopeFields
      workspaceId="w1"
      dashboardId="d1"
      {...(valuesFrom ? { valuesFrom } : {})}
      filters={filters}
      value={value}
      onChange={(next) => {
        current = next;
        setValue(next);
      }}
    />
  );
}

let unmount: (() => Promise<void>) | null = null;
async function mount(
  filters: DashboardDataFilter[],
  initial: Record<string, DashboardFilterValue> = {},
  valuesFrom?: { versions: Record<string, number> },
) {
  ({ unmount } = await mountI18n(
    <Harness
      filters={filters}
      initial={initial}
      {...(valuesFrom ? { valuesFrom } : {})}
    />,
  ));
}
beforeEach(() => {
  loads.length = 0;
  current = {};
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

const settle = (ms = 250) =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
const checkbox = (name: string) =>
  [...document.querySelectorAll<HTMLElement>('[role="checkbox"]')].find((box) =>
    labelOf(box).startsWith(name),
  );
function labelOf(element: HTMLElement): string {
  const ids = element.getAttribute("aria-labelledby");
  if (ids)
    return ids
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ");
  return element.closest("label")?.textContent ?? "";
}
const combobox = () => document.querySelector<HTMLElement>('[role="combobox"]');
const inputs = () => [...document.querySelectorAll<HTMLInputElement>("input")];

describe("ScopeFields", () => {
  it("a ticked values filter shows its Combobox with the chosen labels", async () => {
    await mount([COUNTRY, DAY], {
      country: { kind: "values", values: ["DE", "Atlantis"] },
    });
    await settle();
    expect(checkbox("Country")?.getAttribute("aria-checked")).toBe("true");
    expect(checkbox("Day")?.getAttribute("aria-checked")).toBe("false");
    // The saved values read by their names; one the data does not have
    // reads its own text, quietly marked.
    const trigger = combobox()!;
    expect(trigger.textContent).toContain("Germany");
    expect(trigger.textContent).toContain(
      t.notInData.replace("{label}", "Atlantis"),
    );
    // Day is not ticked: no fields for it.
    expect(inputs().filter((input) => input.type === "date")).toHaveLength(0);

    // Unticking Country drops its values from the scope.
    await act(async () => checkbox("Country")!.click());
    expect(current).toEqual({});
    expect(combobox()).toBeNull();
  });

  it("reads the values from the saved dashboard's filter, or where the caller says (a draft's pinned versions)", async () => {
    await mount([COUNTRY], { country: { kind: "values", values: ["DE"] } });
    await settle();
    expect(loads[0]?.from).toEqual({ dashboardId: "d1", filterId: "country" });
    await unmount?.();
    loads.length = 0;
    await mount(
      [COUNTRY],
      { country: { kind: "values", values: ["DE"] } },
      { versions: { orders: 3 } },
    );
    await settle();
    expect(loads[0]?.from).toEqual({
      versions: { orders: 3 },
      filterId: "country",
    });
  });

  it("a date range uses date inputs, a number range number inputs", async () => {
    await mount([DAY, AMOUNT], {
      day: { kind: "range", from: "2026-01-01", to: null },
    });
    const dates = inputs().filter((input) => input.type === "date");
    expect(dates.map((input) => input.value)).toEqual(["2026-01-01", ""]);
    expect(inputs().filter((input) => input.type === "number")).toHaveLength(0);

    await act(async () => checkbox("Amount")!.click());
    const numbers = inputs().filter((input) => input.type === "number");
    expect(numbers).toHaveLength(2);
    expect(current.amount).toEqual({ kind: "range", from: null, to: null });

    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!;
      set.call(numbers[1]!, "250");
      numbers[1]!.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(current.amount).toEqual({ kind: "range", from: null, to: 250 });
  });

  it("a filter that is gone can be unticked and then leaves the list", async () => {
    await mount([COUNTRY], {
      region: { kind: "values", values: ["North"] },
    });
    const gone = checkbox(t.removedFilter)!;
    expect(gone.getAttribute("aria-checked")).toBe("true");
    expect(document.body.textContent).toContain(t.filterGone);
    await act(async () => gone.click());
    expect(current).toEqual({});
    expect(checkbox(t.removedFilter)).toBeUndefined();
    expect(document.body.textContent).not.toContain(t.filterGone);
    expect(checkbox("Country")).toBeDefined();
  });
});

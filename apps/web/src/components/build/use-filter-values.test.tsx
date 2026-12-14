// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DashboardDataFilter } from "@netrics/domain";

import { WEB_CATALOGS } from "@/lib/i18n/catalogs";
import { I18nProvider } from "@/lib/i18n/client";

import {
  filterValueKey,
  useFilterValues,
  type FilterValues,
} from "./use-filter-values";

/*
 * useFilterValues against a stubbed loader, with fake timers: the 150 ms
 * debounce, pages of 100, and the answers that must be dropped (Review
 * Focus 5: a slow search whose answers arrive out of order).
 */

type Answer = {
  values: unknown[];
  labels?: string[];
  total: number;
  offset: number;
};
type Call = {
  search: string;
  offset: number;
  from: unknown;
  resolve(answer: Answer): void;
  reject(error: Error): void;
};
let calls: Call[] = [];
vi.mock("@/lib/dashboard-data-api", () => ({
  loadDimensionValues: (
    _workspaceId: string,
    _mapping: unknown,
    search: string,
    offset: number,
    from: unknown,
  ) =>
    new Promise<Answer>((resolve, reject) => {
      calls.push({ search, offset, from, resolve, reject });
    }),
}));

const COUNTRY: DashboardDataFilter = {
  id: "country",
  name: "Country",
  type: "string",
  mode: "values",
  mappings: [{ modelId: "m", dimensionId: "country" }],
  defaultValue: null,
};
const AMOUNT: DashboardDataFilter = {
  ...COUNTRY,
  id: "amount",
  type: "integer",
  mappings: [{ table: "orders", fieldId: "amount" }],
};

let result: FilterValues;
let root: Root | null = null;

function Probe(props: { filter: DashboardDataFilter; enabled?: boolean }) {
  result = useFilterValues(
    "w",
    props.filter,
    { dashboardId: "d" },
    { enabled: props.enabled },
  );
  return null;
}

async function mount(filter = COUNTRY, enabled?: boolean) {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root!.render(
      <I18nProvider locale="en" messages={WEB_CATALOGS.en}>
        <Probe filter={filter} enabled={enabled} />
      </I18nProvider>,
    ),
  );
}

/** Time passes inside act, so the debounce fires and effects run. */
async function wait(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}
async function answer(call: Call, value: Answer) {
  await act(async () => {
    call.resolve(value);
    await Promise.resolve();
  });
}
async function typeSearch(text: string) {
  await act(async () => result.setSearch(text));
}
const page = (from: number, count: number, prefix = "v") =>
  Array.from({ length: count }, (_, index) => `${prefix}${from + index}`);

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  calls = [];
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.useRealTimers();
});

describe("useFilterValues", () => {
  it("one request per 150 ms of typing", async () => {
    await mount();
    expect(result.loading).toBe(true);
    await wait(150);
    expect(calls.map((call) => call.search)).toEqual([""]);
    // The dashboard's filter is read through the dashboard (#1007).
    expect(calls[0]!.from).toEqual({ dashboardId: "d", filterId: "country" });
    await typeSearch("g");
    await wait(60);
    await typeSearch("ge");
    await wait(60);
    await typeSearch("ger");
    await wait(149);
    expect(calls).toHaveLength(1);
    await wait(1);
    expect(calls.map((call) => call.search)).toEqual(["", "ger"]);
    expect(calls[1]!.offset).toBe(0);
  });

  it("an answer that arrives after a newer search is dropped", async () => {
    await mount();
    await wait(150);
    await typeSearch("a");
    await wait(150);
    await typeSearch("b");
    await wait(150);
    const [, older, newer] = calls;
    expect([older!.search, newer!.search]).toEqual(["a", "b"]);
    await answer(newer!, { values: ["b1"], total: 1, offset: 0 });
    expect(result.options.map((option) => option.label)).toEqual(["b1"]);
    expect(result.loading).toBe(false);
    // The slow answer to "a" comes last: it does not replace "b"'s.
    await answer(older!, { values: ["a1", "a2"], total: 2, offset: 0 });
    await answer(calls[0]!, { values: ["x"], total: 1, offset: 0 });
    expect(result.options.map((option) => option.label)).toEqual(["b1"]);
    expect(result.total).toBe(1);
    expect(result.search).toBe("b");
  });

  it("loadMore appends offset 100 and hasMore ends at total", async () => {
    await mount();
    await wait(150);
    await answer(calls[0]!, { values: page(0, 100), total: 150, offset: 0 });
    expect(result.options).toHaveLength(100);
    expect(result.total).toBe(150);
    expect(result.hasMore).toBe(true);
    await act(async () => result.loadMore());
    // No debounce for a page.
    expect(calls[1]).toMatchObject({ search: "", offset: 100 });
    expect(result.loading).toBe(true);
    await answer(calls[1]!, { values: page(100, 50), total: 150, offset: 100 });
    expect(result.options).toHaveLength(150);
    expect(result.options[100]).toEqual({
      value: filterValueKey("v100"),
      label: "v100",
    });
    expect(result.hasMore).toBe(false);
    await act(async () => result.loadMore());
    expect(calls).toHaveLength(2);
  });

  it("a page asked for before a new search is dropped when it comes late", async () => {
    await mount();
    await wait(150);
    await answer(calls[0]!, { values: page(0, 100), total: 300, offset: 0 });
    await act(async () => result.loadMore());
    await typeSearch("v1");
    await wait(150);
    await answer(calls[2]!, {
      values: page(0, 100, "v1-"),
      total: 120,
      offset: 0,
    });
    await answer(calls[1]!, {
      values: page(100, 100),
      total: 300,
      offset: 100,
    });
    expect(result.options).toHaveLength(100);
    expect(result.options[0]!.label).toBe("v1-0");
    expect(result.total).toBe(120);
  });

  it("labels of chosen values survive a search that no longer lists them", async () => {
    await mount();
    await wait(150);
    await answer(calls[0]!, {
      values: ["de", "fr"],
      labels: ["Germany", "France"],
      total: 2,
      offset: 0,
    });
    expect(result.options.map((option) => option.label)).toEqual([
      "Germany",
      "France",
    ]);
    await typeSearch("fr");
    await wait(150);
    await answer(calls[1]!, {
      values: ["fr"],
      labels: ["France"],
      total: 1,
      offset: 0,
    });
    expect(result.options.map((option) => option.label)).toEqual(["France"]);
    expect(result.labelOf(filterValueKey("de"))).toBe("Germany");
    // Never seen: the value as it reads.
    expect(result.labelOf(filterValueKey("it"))).toBe("it");
    expect(result.labelOf(filterValueKey(null))).toBe("Unmatched / missing");
  });

  it("a failed read sets error and retry reads again", async () => {
    await mount();
    await wait(150);
    await act(async () => {
      calls[0]!.reject(new Error("offline"));
      await Promise.resolve();
    });
    expect(result.error).toBe("Available values could not be loaded.");
    expect(result.loading).toBe(false);
    await act(async () => result.retry());
    expect(result.error).toBeNull();
    await wait(150);
    expect(calls).toHaveLength(2);
    await answer(calls[1]!, { values: ["de"], total: 1, offset: 0 });
    expect(result.options.map((option) => option.label)).toEqual(["de"]);
  });

  it("a failed page keeps what was shown, and retry asks for that page again", async () => {
    await mount();
    await wait(150);
    await answer(calls[0]!, { values: page(0, 100), total: 150, offset: 0 });
    await act(async () => result.loadMore());
    await act(async () => {
      calls[1]!.reject(new Error("offline"));
      await Promise.resolve();
    });
    expect(result.error).not.toBeNull();
    expect(result.options).toHaveLength(100);
    await act(async () => result.retry());
    expect(calls[2]).toMatchObject({ search: "", offset: 100 });
  });

  it("enabled false reads nothing", async () => {
    await mount(COUNTRY, false);
    await typeSearch("de");
    await wait(1000);
    expect(calls).toHaveLength(0);
    expect(result.loading).toBe(false);
    expect(result.options).toEqual([]);
  });

  it("typed: the entered value as an option, null when it is not one", async () => {
    await mount(AMOUNT);
    expect(result.typed("42")).toEqual({
      value: filterValueKey(42),
      label: "42",
    });
    expect(result.typed("forty-two")).toBeNull();
    expect(result.typed("")).toBeNull();
  });
});

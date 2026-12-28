// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DashboardDataFilter } from "@netrics/domain";

import { ApiError } from "@/lib/api";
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

function Probe(props: {
  filter: DashboardDataFilter;
  enabled?: boolean;
  chosen?: string[];
  typedValues?: boolean;
}) {
  result = useFilterValues(
    "w",
    props.filter,
    { dashboardId: "d" },
    {
      enabled: props.enabled,
      chosen: props.chosen,
      typedValues: props.typedValues,
    },
  );
  return null;
}

let rerender: (chosen: string[]) => Promise<void> = async () => {};

async function mount(
  filter = COUNTRY,
  enabled?: boolean,
  chosen?: string[],
  typedValues?: boolean,
) {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const render = (next?: string[]) =>
    act(async () =>
      root!.render(
        <I18nProvider locale="en" messages={WEB_CATALOGS.en}>
          <Probe
            filter={filter}
            enabled={enabled}
            chosen={next}
            typedValues={typedValues}
          />
        </I18nProvider>,
      ),
    );
  rerender = render;
  await render(chosen);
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
    // No debounce for a page; a page is not a new search: loadingMore.
    expect(calls[1]).toMatchObject({ search: "", offset: 100 });
    expect(result.loadingMore).toBe(true);
    expect(result.loading).toBe(false);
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
    // Never seen nor looked up: the value as it reads, never its JSON.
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
    expect(result.canRetry).toBe(true);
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
    await mount(AMOUNT, undefined, undefined, true);
    expect(result.typed!("42")).toEqual({
      value: filterValueKey(42),
      label: "42",
    });
    expect(result.typed!("forty-two")).toBeNull();
    expect(result.typed!("")).toBeNull();
  });

  it("offers typed values only with typedValues, so createOption and typedValues cannot disagree", async () => {
    await mount(AMOUNT);
    // Nothing to pass as createOption: a typed value is offered only by
    // a field that reads a value not in the data as its own text.
    expect(result.typed).toBeUndefined();
  });

  it("a role that may not read the values: said so, and no retry is offered", async () => {
    await mount(COUNTRY, undefined, undefined, true);
    await wait(150);
    await act(async () => {
      calls[0]!.reject(new ApiError(403, "forbidden"));
      await Promise.resolve();
    });
    expect(result.error).toBe("Your role can’t load these values.");
    expect(result.canRetry).toBe(false);
    await act(async () => result.retry());
    await wait(500);
    expect(calls).toHaveLength(1);
    // A value typed by hand still works.
    expect(result.typed!("Berlin")).toEqual({
      value: filterValueKey("Berlin"),
      label: "Berlin",
    });
  });

  it("saved values are looked up after the first page: their labels, before any search", async () => {
    await mount(COUNTRY, true, [
      filterValueKey("de"),
      filterValueKey("fr"),
      filterValueKey("gone"),
      filterValueKey(null),
    ]);
    // Before anything is known: neutral, never JSON.
    expect(result.labelOf(filterValueKey("de"))).toBe("de");
    await wait(150);
    await answer(calls[0]!, {
      values: ["fr", "it"],
      labels: ["France", "Italy"],
      total: 2,
      offset: 0,
    });
    // fr was on the page; de and gone are looked up by name (null never).
    const lookups = calls.slice(1);
    expect(lookups.map((call) => call.search).sort()).toEqual(["de", "gone"]);
    expect(lookups.every((call) => call.offset === 0)).toBe(true);
    expect(result.labelOf(filterValueKey("de"))).toBe("de");
    const bySearch = (text: string) =>
      lookups.find((call) => call.search === text)!;
    await answer(bySearch("de"), {
      values: ["de", "dk"],
      labels: ["Germany", "Denmark"],
      total: 2,
      offset: 0,
    });
    await answer(bySearch("gone"), { values: [], total: 0, offset: 0 });
    expect(result.labelOf(filterValueKey("de"))).toBe("Germany");
    expect(result.labelOf(filterValueKey("fr"))).toBe("France");
    expect(result.labelOf(filterValueKey("gone"))).toBeNull();
    expect(result.labelOf(filterValueKey(null))).toBe("Unmatched / missing");
  });

  it("a table field's saved value that no longer exists is null; one that does reads as itself", async () => {
    await mount(AMOUNT, true, [filterValueKey(42), filterValueKey(7)]);
    await wait(150);
    await answer(calls[0]!, { values: [1, 2], total: 2, offset: 0 });
    const bySearch = (text: string) =>
      calls.find((call) => call.offset === 0 && call.search === text)!;
    await answer(bySearch("42"), { values: [42, 420], total: 2, offset: 0 });
    await answer(bySearch("7"), { values: [17], total: 1, offset: 0 });
    expect(result.labelOf(filterValueKey(42))).toBe("42");
    expect(result.labelOf(filterValueKey(7))).toBeNull();
  });

  it("enabled false looks nothing up either", async () => {
    await mount(COUNTRY, false, [filterValueKey("de")]);
    await wait(1000);
    expect(calls).toHaveLength(0);
    expect(result.labelOf(filterValueKey("de"))).toBe("de");
  });

  it("a typed value taken in multiple mode reads its own text, not gone, and is marked not in the data", async () => {
    await mount(COUNTRY, true, [], true);
    await wait(150);
    await answer(calls[0]!, { values: ["de"], total: 1, offset: 0 });
    // The user types 4711 and takes it: the scope's keys now hold it.
    const offered = result.typed!("4711")!;
    await rerender([offered.value]);
    const lookup = calls.find((call) => call.search === "4711")!;
    await answer(lookup, { values: [], total: 0, offset: 0 });
    expect(result.labelOf(offered.value)).toBe("4711");
    expect(result.inData(offered.value)).toBe(false);
  });

  it("a filter that takes typed values: after save and reopen a value not in the data reads its own text, marked", async () => {
    await mount(COUNTRY, true, [filterValueKey("Neu")], true);
    expect(result.inData(filterValueKey("Neu"))).toBeNull();
    await wait(150);
    await answer(calls[0]!, { values: ["de"], total: 1, offset: 0 });
    await answer(
      calls.find((call) => call.search === "Neu")!,
      {
        values: ["Neustadt"],
        total: 1,
        offset: 0,
      },
    );
    expect(result.labelOf(filterValueKey("Neu"))).toBe("Neu");
    expect(result.inData(filterValueKey("Neu"))).toBe(false);
  });

  it("a value past the first 100 matches is found: the lookup pages until it is", async () => {
    await mount(AMOUNT, true, [filterValueKey(1)]);
    await wait(150);
    await answer(calls[0]!, { values: [5], total: 1, offset: 0 });
    // 250 values contain "1" and sort before it (-1, -10, …).
    const first = calls.find((call) => call.search === "1")!;
    expect(first.offset).toBe(0);
    await answer(first, {
      values: Array.from({ length: 100 }, (_, index) => -index - 1),
      total: 250,
      offset: 0,
    });
    const second = calls.find(
      (call) => call.search === "1" && call.offset === 100,
    )!;
    await answer(second, {
      values: [1, ...Array.from({ length: 99 }, (_, index) => 100 + index)],
      total: 250,
      offset: 100,
    });
    expect(result.inData(filterValueKey(1))).toBe(true);
    expect(result.labelOf(filterValueKey(1))).toBe("1");
  });

  it("a lookup that reaches its bound without an answer marks nothing", async () => {
    await mount(AMOUNT, true, [filterValueKey(1)]);
    await wait(150);
    await answer(calls[0]!, { values: [5], total: 1, offset: 0 });
    for (let page = 0; page < 10; page++) {
      const call = calls.find(
        (one) => one.search === "1" && one.offset === page * 100,
      );
      if (!call) break;
      await answer(call, {
        values: Array.from(
          { length: 100 },
          (_, index) => -(page * 100 + index) - 2,
        ),
        total: 100_000,
        offset: page * 100,
      });
    }
    const pages = calls.filter((call) => call.search === "1").length;
    expect(pages).toBe(5);
    expect(result.inData(filterValueKey(1))).toBeNull();
    expect(result.labelOf(filterValueKey(1))).toBe("1");
  });

  it("looks up at most 40 saved values; the rest read their own text, unmarked", async () => {
    const chosen = Array.from({ length: 50 }, (_, index) =>
      filterValueKey(`c${index}`),
    );
    await mount(COUNTRY, true, chosen);
    await wait(150);
    await answer(calls[0]!, { values: ["de"], total: 1, offset: 0 });
    // Every lookup answers "not in the data", round after round.
    for (let round = 0; round < 20; round++) {
      const open = calls.filter(
        (call, index) => index > 0 && !(call as { done?: boolean }).done,
      );
      if (open.length === 0) break;
      for (const call of open) {
        (call as { done?: boolean }).done = true;
        await answer(call, { values: [], total: 0, offset: 0 });
      }
    }
    const looked = new Set(calls.slice(1).map((call) => call.search));
    expect(looked.size).toBe(40);
    expect(result.inData(filterValueKey("c0"))).toBe(false);
    expect(result.inData(filterValueKey("c49"))).toBeNull();
    expect(result.labelOf(filterValueKey("c49"))).toBe("c49");
  });

  it("a lookup stops paging when its values change while a page is read", async () => {
    await mount(AMOUNT, true, [filterValueKey(1)]);
    await wait(150);
    await answer(calls[0]!, { values: [5], total: 1, offset: 0 });
    const first = calls.find((call) => call.search === "1")!;
    // The value is no longer chosen before its first page is in.
    await rerender([]);
    await answer(first, {
      values: Array.from({ length: 100 }, (_, index) => -index - 2),
      total: 250,
      offset: 0,
    });
    await wait(500);
    expect(calls.filter((call) => call.search === "1")).toHaveLength(1);
  });

  it("no lookups after a 403: the saved values read their own text, unmarked", async () => {
    await mount(COUNTRY, true, [filterValueKey("de")]);
    await wait(150);
    await act(async () => {
      calls[0]!.reject(new ApiError(403, "forbidden"));
      await Promise.resolve();
    });
    await wait(500);
    expect(calls).toHaveLength(1);
    expect(result.labelOf(filterValueKey("de"))).toBe("de");
    expect(result.inData(filterValueKey("de"))).toBeNull();
  });
});

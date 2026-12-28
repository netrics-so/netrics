// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DashboardWidget, WorkspaceMetric } from "@netrics/contracts";

import { click as press } from "@/test/interact";
import { isAnyLayerOpen } from "@netrics/ui/lib/layer-stack";
import type { CompareWidget } from "@/lib/studio-inspector";
import { allByRole, byRole, queryByRole } from "@/test/roles";

import { widgetTargetId } from "../../shared/studio-targets";
import {
  ID,
  click,
  inspector,
  mountStudio,
  settle,
  stubStudioBrowser,
  testDashboard,
  testLoad,
  chooseOption,
  focusOn,
  mountDraft,
  textWidget,
  type as typeText,
  undoAll,
} from "../test-studio";

/*
 * A data widget's scope name ("All apps", #194) after the effect that
 * wrote it was removed (#1466): the metric's pick shows at once and is
 * one undo step; the name read later goes into that step, only while the
 * widget still shows the picked metric, and never reverts what was edited
 * meanwhile. A failed read is read again on the next pick. A widget made
 * from the add menu or by a type change is named in the action that
 * makes it.
 */

import { CompareDataFields } from "./compare-fields";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/workspaces/w/dashboards/d/studio",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

vi.mock("./use-metric-choices", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-metric-choices")>()),
  useDimensionValues: () => ({
    values: [
      { key: "DE", label: "Germany" },
      { key: "FR", label: "France" },
    ],
    error: null,
    list: { status: "ready", retry: () => undefined },
  }),
}));

const metricOf = (key: string, name: string, dimensions: string[]) =>
  ({
    connectionId: ID(9),
    connectionName: "Shop",
    key,
    name,
    description: "",
    kind: "delta",
    unit: "count",
    granularity: "day",
    dimensions,
    aggregations: ["sum"],
    better: "higher",
    role: "primary",
  }) as WorkspaceMetric;
const sessions = metricOf("sessions", "Sessions", ["territory", "resource"]);
const orders = metricOf("orders", "Orders", ["territory", "resource"]);
const visits = metricOf("visits", "Visits", ["territory"]);

/** The resources reads, by metric, each answered when the test says. */
type Held = {
  metricKey: string;
  answer(count: number): Promise<void>;
  fail(): Promise<void>;
};
let reads: Held[] = [];
/** Each save's body. */
let saves: string[] = [];

beforeEach(() => {
  stubStudioBrowser();
  reads = [];
  saves = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === "PUT") {
        saves.push(String(init.body));
        return new Response("{}", { status: 503 });
      }
      if (url.includes("/metrics/resources")) {
        const { metricKey } = JSON.parse(String(init?.body)) as {
          metricKey: string;
        };
        return new Promise<Response>((resolve) => {
          const settleWith = async (response: Response) => {
            resolve(response);
            await settle(20);
          };
          reads.push({
            metricKey,
            answer: (count) =>
              settleWith(
                Response.json({
                  resources: Array.from({ length: count }, (_, n) => ({
                    id: `app-${n}`,
                    name: `App ${n}`,
                  })),
                  resourceNoun: { singular: "app", plural: "apps" },
                }),
              ),
            fail: () => settleWith(new Response("{}", { status: 500 })),
          });
        });
      }
      return new Response("{}", { status: 503 });
    }),
  );
});

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const metricWidget = (dimensions: Record<string, string> = {}) =>
  ({
    type: "metric",
    id: ID(11),
    x: 0,
    y: 0,
    w: 4,
    h: 3,
    title: null,
    connectionId: ID(9),
    metricKey: "visits",
    aggregation: "sum",
    period: "last_30_days",
    dimensions,
    displayCurrency: null,
    resourceName: null,
    allResourcesName: null,
    options: { showSparkline: true, showChange: false },
  }) as DashboardWidget;

async function open(widgets: DashboardWidget[]) {
  ({ unmount } = await mountStudio(
    testDashboard([{ id: ID(2), widgets }]),
    testLoad({ metrics: [sessions, orders, visits] }),
  ));
  await settle(20);
}
async function select(widgetId: string) {
  await click(document.getElementById(widgetTargetId(widgetId))!);
}
const metricBox = () => byRole("combobox", "Metric", inspector());
async function pickMetric(name: string) {
  await click(metricBox());
  await click(allByRole("option").find((o) => o.textContent?.includes(name))!);
  // A list still open after the choice is closed as a person would.
  if (isAnyLayerOpen())
    await act(async () => {
      document.activeElement?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
  await settle(300);
  expect(isAnyLayerOpen()).toBe(false);
}
/**
 * The label the selected widget is shown with by default (the Title's
 * placeholder): its scope's name follows the metric's ("Orders · All
 * apps"). The server writes its own on Save; the draft's is the canvas's.
 */
const defaultLabel = () =>
  byRole("textbox", /^Title/, inspector()).getAttribute("placeholder");

describe("a metric's pick and its scope's name (#1466)", () => {
  it("shows the pick at once; edits made while the name is read survive; one Undo per action", async () => {
    await open([metricWidget({ territory: "DE" })]);
    await select(ID(11));
    await pickMetric("Orders");
    // Shown at once, while the resources are read.
    expect(metricBox().textContent).toContain("Orders");
    expect(reads.map((read) => read.metricKey)).toEqual(["orders"]);
    // A filter value and a Style switch while it waits.
    const value = byRole("combobox", "Filter 1: value", inspector());
    await click(value);
    await click(byRole("option", "France"));
    await click(byRole("tab", /^Style/, inspector()));
    await click(
      byRole("switch", "Change against the previous period", inspector()),
    );
    await reads[0]!.answer(3);
    // Both edits kept; the name joined the pick's step.
    await click(byRole("tab", /^Data/, inspector()));
    expect(
      byRole("combobox", "Filter 1: value", inspector()).textContent,
    ).toContain("France");
    expect(defaultLabel()).toBe("Orders · All apps");
    await click(byRole("tab", /^Style/, inspector()));
    expect(
      byRole(
        "switch",
        "Change against the previous period",
        inspector(),
      ).getAttribute("aria-checked"),
    ).toBe("true");
    // Three actions, three Undos, the last first: the switch, the filter
    // value, then the pick with its name.
    const bar = document.querySelector<HTMLElement>(
      '[data-testid="studio-bar"]',
    )!;
    await click(byRole("button", "Undo", bar));
    expect(
      byRole(
        "switch",
        "Change against the previous period",
        inspector(),
      ).getAttribute("aria-checked"),
    ).toBe("false");
    await click(byRole("button", "Undo", bar));
    await click(byRole("tab", /^Data/, inspector()));
    expect(
      byRole("combobox", "Filter 1: value", inspector()).textContent,
    ).toContain("Germany");
    expect(defaultLabel()).toBe("Orders · All apps");
    await click(byRole("button", "Undo", bar));
    expect(metricBox().textContent).toContain("Visits");
    expect(defaultLabel()).toBe("Visits");
    expect(await undoAll()).toBe(0);
  });

  it("a second pick while the name is read drops the first pick's name", async () => {
    await open([metricWidget()]);
    await select(ID(11));
    await pickMetric("Orders");
    await pickMetric("Sessions");
    expect(metricBox().textContent).toContain("Sessions");
    expect(reads.map((read) => read.metricKey)).toEqual(["orders", "sessions"]);
    // The first pick's answer comes last but one: nothing of it lands.
    await reads[0]!.answer(3);
    expect(defaultLabel()).toBe("Sessions");
    await reads[1]!.answer(2);
    expect(defaultLabel()).toBe("Sessions · All apps");
    expect(await undoAll()).toBe(2);
  });

  it("a read that failed is read again on the next pick, which gets the name", async () => {
    await open([metricWidget()]);
    await select(ID(11));
    await pickMetric("Orders");
    await reads[0]!.fail();
    expect(defaultLabel()).toBe("Orders");
    // A metric without resources, then the failed one again: read again.
    await pickMetric("Visits");
    await pickMetric("Orders");
    expect(reads.map((read) => read.metricKey)).toEqual(["orders", "orders"]);
    await reads[1]!.answer(2);
    expect(defaultLabel()).toBe("Orders · All apps");
  });

  it("Save waits for a read that does not answer at most a few seconds, then saves without the name", async () => {
    await open([metricWidget()]);
    await select(ID(11));
    await pickMetric("Orders");
    const bar = document.querySelector<HTMLElement>(
      '[data-testid="studio-bar"]',
    )!;
    // While the name is read, Save waits for it.
    await click(byRole("button", "Save", bar));
    expect(saves).toHaveLength(0);
    // Not longer than SCOPE_WAIT_MS: then Save goes on without it.
    await settle(4500);
    await click(byRole("button", "Save", bar));
    expect(saves).toHaveLength(1);
    expect(
      (
        JSON.parse(saves[0]!) as {
          slides: { widgets: { metricKey: string }[] }[];
        }
      ).slides[0]!.widgets[0]!.metricKey,
    ).toBe("orders");
  }, 10_000);
});

describe("a new data widget is named by its scope in the action that makes it (#1466)", () => {
  it("from the add menu: one step, named", async () => {
    await open([]);
    const rail = document.querySelector<HTMLElement>(
      '[data-testid="studio-rail"]',
    )!;
    // Pressed as a key would: the tile's drag starts on a pointer.
    await press(byRole("button", "Add metric", rail));
    expect(reads.map((read) => read.metricKey)).toEqual(["sessions"]);
    await reads[0]!.answer(3);
    expect(queryByRole("combobox", "Metric", inspector())).not.toBeNull();
    expect(defaultLabel()).toBe("Sessions · All apps");
    expect(await undoAll()).toBe(1);
  });

  it("by a type change: one step, named", async () => {
    await open([textWidget(11)]);
    await select(ID(11));
    await click(byRole("combobox", "Type", inspector()));
    await click(byRole("option", /^Metric/));
    await settle(20);
    expect(reads.map((read) => read.metricKey)).toEqual(["sessions"]);
    await reads[0]!.answer(3);
    expect(defaultLabel()).toBe("Sessions · All apps");
    expect(await undoAll()).toBe(1);
  });
});

describe("a new data widget is made at once; its name follows into its step (#1466)", () => {
  const rail = () =>
    document.querySelector<HTMLElement>('[data-testid="studio-rail"]')!;
  const onCanvas = () =>
    document.querySelectorAll('[id^="studio-widget-"]').length;

  it("from the add menu: shown before the read answers; one Undo takes it away with its name", async () => {
    await open([]);
    await press(byRole("button", "Add metric", rail()));
    // Added, selected, unnamed while the read is held.
    expect(onCanvas()).toBe(1);
    expect(queryByRole("combobox", "Metric", inspector())).not.toBeNull();
    expect(defaultLabel()).toBe("Sessions");
    await reads[0]!.answer(3);
    expect(defaultLabel()).toBe("Sessions · All apps");
    expect(await undoAll()).toBe(1);
    expect(queryByRole("combobox", "Metric", inspector())).toBeNull();
  });

  it("two presses while the read is held add two widgets, one step each", async () => {
    await open([]);
    await press(byRole("button", "Add metric", rail()));
    await press(byRole("button", "Add metric", rail()));
    const bar = document.querySelector<HTMLElement>(
      '[data-testid="studio-bar"]',
    )!;
    // Both there at once, before any read answers.
    expect(onCanvas()).toBe(2);
    expect(byRole("button", "Undo", bar).hasAttribute("disabled")).toBe(false);
    for (const read of reads) await read.answer(3);
    expect(await undoAll()).toBe(2);
  });

  it("by a type change: shown at once; a title and a Style edit made while the read is held survive its answer", async () => {
    await open([textWidget(11)]);
    await select(ID(11));
    await click(byRole("combobox", "Type", inspector()));
    await click(byRole("option", /^Metric/));
    await settle(20);
    // The new type shows while its resources are read.
    expect(byRole("combobox", "Type", inspector()).textContent).toContain(
      "Metric",
    );
    const title = byRole("textbox", /^Title/, inspector());
    await focusOn(title);
    await typeText(title, "Shop");
    await click(byRole("tab", /^Style/, inspector()));
    await click(byRole("switch", "Sparkline", inspector()));
    await reads[0]!.answer(3);
    expect(
      (byRole("textbox", /^Title/, inspector()) as HTMLInputElement).value,
    ).toBe("Shop");
    expect(
      byRole("switch", "Sparkline", inspector()).getAttribute("aria-checked"),
    ).toBe("false");
    expect(defaultLabel()).toBe("Sessions · All apps");
    // The change (with its name), the title, the switch.
    expect(await undoAll()).toBe(3);
  });
});

describe("one Undo per action in the compare editor (#1466)", () => {
  const compare = {
    type: "compare",
    id: ID(11),
    x: 0,
    y: 0,
    w: 4,
    h: 3,
    title: null,
    connectionId: ID(9),
    metricKey: "visits",
    aggregation: "sum",
    period: "last_7_days",
    dimensions: {},
    displayCurrency: null,
    resourceName: null,
    allResourcesName: null,
    denominator: {
      connectionId: ID(9),
      metricKey: "visits",
      aggregation: "sum",
      dimensions: {},
      resourceName: null,
      allResourcesName: null,
    },
    options: { format: "percent", ratioLabel: null, showChange: true },
  } as unknown as DashboardWidget;

  it("the bottom's metric (its scope's name joining it), the top's metric, the format and the ratio label typed are four steps", async () => {
    await open([compare]);
    await select(ID(11));
    const side = (name: string) => byRole("group", name, inspector());
    await chooseOption(byRole("combobox", "Metric", side("Bottom")), /^Orders/);
    expect(reads.map((read) => read.metricKey)).toEqual(["orders"]);
    await chooseOption(byRole("combobox", "Metric", side("Top")), /^Sessions/);
    // The bottom's name comes after the top's pick: it joins its own pick.
    await reads[0]!.answer(3);
    await reads[1]?.answer(3);
    expect(defaultLabel()).toBe("Sessions · All apps");
    await click(byRole("radio", "Ratio", inspector()));
    const label = byRole("textbox", /^Ratio label/, inspector());
    await focusOn(label);
    await typeText(label, "p");
    await typeText(label, "per");
    expect(await undoAll()).toBe(4);
  });

  it("the bottom's name, read after its pick, is written to the bottom", async () => {
    const draft = await mountDraft(
      testDashboard([{ id: ID(2), widgets: [compare] }]),
      (state, dispatch) => (
        <CompareDataFields
          widget={state.draft.slides[0]!.widgets[0] as CompareWidget}
          metrics={[sessions, orders, visits]}
          workspaceId={ID(3)}
          dispatch={dispatch}
        />
      ),
    );
    unmount = draft.unmount;
    await chooseOption(
      byRole("combobox", "Metric", byRole("group", "Bottom")),
      /^Orders/,
    );
    await reads[0]!.answer(3);
    const widget = draft.state().draft.slides[0]!.widgets[0] as CompareWidget;
    expect(widget.denominator).toMatchObject({
      metricKey: "orders",
      allResourcesName: "All apps",
    });
    expect(widget.allResourcesName).toBeNull();
    expect(draft.steps()).toBe(1);
  });
});

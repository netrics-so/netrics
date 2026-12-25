// @vitest-environment jsdom
import type {
  Dashboard,
  DashboardWidget,
  WorkspaceMetric,
} from "@netrics/contracts";
import { act, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { mountI18n, renderI18n } from "@/lib/i18n/test-render";
import { initialStudioState } from "@/lib/studio-document";
import type { GaugeWidget } from "@/lib/studio-gauge";
import { studioEn } from "@/messages/studio/en";
import { workspaceEn } from "@/messages/workspace/en";

import { AssignTvs } from "../assign-tvs";
import { GoalFields } from "../goal-fields";
import { DashboardSettingsPanel } from "../inspector";
import { AddWidget } from "../rail/add-widget";
import { WidgetPanel } from "../widget-panel";
import {
  StudioProvider,
  type StudioCatalog,
  type StudioContextValue,
} from "./studio-context";

/*
 * The Studio with each degradable list failed (spec "States", Review
 * Focus 5): the editor renders, and the control that needs the list
 * shows its load error with "Try again" (which reads it again: the
 * catalog's retry, use-studio-catalogs.test.tsx), never an empty control
 * that looks loaded, and the stored value stays visible.
 */

const t = studioEn.studio.states;
const retryText = workspaceEn.workspace.routeStates.retry;
const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const noop = () => undefined;

function failed<T>(loadError: string): StudioCatalog<T> {
  return { value: null, loadError, retry: vi.fn() };
}

/** The Studio's context with every degradable list failed. */
function degraded(): StudioContextValue {
  return {
    workspaceId: ID(3),
    dashboardId: ID(4),
    locale: "en",
    timeZone: "UTC",
    can: { manageDevices: true, createGoals: true, publishData: true },
    dispatch: noop,
    trackEdit: <T,>(work: Promise<T>) => work,
    catalogs: {
      metrics: [],
      connections: {},
      themes: { builtins: [], custom: [] },
      images: [],
      models: { models: [], error: false, retry: noop },
      tables: { tables: [], error: false, retry: noop },
      productApps: { apps: {}, known: null },
      storeUpdate: null,
      projects: failed(t.projectsFailed),
      devices: failed(t.devicesFailed),
      currency: failed(t.currencyFailed),
      goals: failed(t.goalsFailed),
    },
  } as unknown as StudioContextValue;
}

function inStudio(value: StudioContextValue, ui: ReactNode) {
  return <StudioProvider value={value}>{ui}</StudioProvider>;
}

/** A document with one empty slide, in a project. */
function document(projectId: string | null) {
  const dashboard = {
    id: ID(4),
    name: "Sales",
    projectId,
    version: 1,
    archivedAt: null,
    settings: {
      defaultSlideSeconds: 20,
      themeKey: "signal",
      themeId: null,
      accentColor: null,
      showHeader: true,
      primaryFormat: "16x9",
    },
    slides: [{ id: ID(5), name: null, seconds: null, widgets: [] }],
  } as unknown as Dashboard;
  return initialStudioState(dashboard, "en").draft;
}

const proceeds = {
  connectionId: ID(9),
  connectionName: "App Store",
  key: "proceeds",
  name: "Proceeds",
  description: "",
  kind: "counter",
  unit: "currency_minor",
  granularity: "day",
  dimensions: ["resource", "currency"],
  aggregations: ["sum"],
  better: "higher",
  role: "primary",
} as WorkspaceMetric;

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  globalThis.document.body.innerHTML = "";
});

describe("the editor renders and the control shows its load error", () => {
  it("projects: the Project field shows only the current project, and Try again reads the list again", async () => {
    const value = degraded();
    ({ unmount } = await mountI18n(
      inStudio(
        value,
        <DashboardSettingsPanel
          document={document(ID(7))}
          themes={{ builtins: [], custom: [] }}
          baseTokens={{} as never}
          projects={null}
          images={[]}
          themesHref="/themes"
          dispatch={noop}
        />,
      ),
    ));
    const select =
      globalThis.document.querySelector<HTMLSelectElement>(
        "#dashboard-project",
      )!;
    expect(select.disabled).toBe(true);
    expect(select.value).toBe(ID(7));
    expect([...select.options].map((option) => option.text)).toContain(
      t.currentProject,
    );
    const error = globalThis.document.querySelector('[role="status"]');
    expect(error?.textContent).toContain(t.projectsFailed);
    const retry = [...globalThis.document.querySelectorAll("button")].find(
      (button) => button.textContent === retryText,
    );
    await act(async () => retry?.click());
    expect(value.catalogs.projects.retry).toHaveBeenCalledOnce();
  });

  it("projects that were read: no load error, every project offered", () => {
    const value = degraded();
    value.catalogs.projects = { value: [], loadError: null, retry: noop };
    const html = renderI18n(
      inStudio(
        value,
        <DashboardSettingsPanel
          document={document(null)}
          themes={{ builtins: [], custom: [] }}
          baseTokens={{} as never}
          projects={[{ id: ID(8), name: "Shop", archivedAt: null }]}
          images={[]}
          themesHref="/themes"
          dispatch={noop}
        />,
      ),
    );
    expect(html).toContain(">Shop</option>");
    expect(html).not.toContain(t.projectsFailed);
  });

  it("devices: Show on screens opens and says the screens could not be loaded", () => {
    const html = renderI18n(
      inStudio(
        degraded(),
        <AssignTvs
          open
          workspaceId={ID(3)}
          dashboardId={ID(4)}
          dashboardName="Sales"
          devices={null}
          dashboardNames={new Map()}
          unsaved={false}
          onClose={noop}
          onAssigned={noop}
        />,
      ),
    );
    expect(html).toContain(t.devicesFailed);
    expect(html).toContain(`>${retryText}</button>`);
    // Nothing to apply while the screens are unknown.
    expect(html).toMatch(/<button type="submit" class="primary" disabled="">/);
  });

  it("currency: the Currency field offers the workspace's and exact currencies only, with the load error", () => {
    const widget = {
      type: "metric",
      id: ID(11),
      x: 0,
      y: 0,
      w: 4,
      h: 3,
      title: null,
      connectionId: ID(9),
      metricKey: "proceeds",
      aggregation: "sum",
      period: "last_30_days",
      dimensions: {},
      displayCurrency: null,
      resourceName: null,
      allResourcesName: "All apps",
      options: { showSparkline: true, showChange: false },
    } as DashboardWidget;
    const html = renderI18n(
      inStudio(
        degraded(),
        <WidgetPanel
          widget={widget}
          workspaceId={ID(3)}
          metrics={[proceeds]}
          images={[]}
          timeZone="UTC"
          currency={{ displayCurrency: "EUR", convertible: [] }}
          dispatch={noop}
        />,
      ),
    );
    expect(html).toContain('<label for="widget-currency">Currency</label>');
    expect(html).not.toContain("Converted to");
    expect(html).toContain(t.currencyFailed);
  });

  it("currency: a widget converted into a currency keeps it while the conversion list cannot be read, and gets the full list back with Try again", async () => {
    // The widget's currencies load (USD and JPY); the conversion options
    // do not. Stored: converted into USD.
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              currencies: [
                { currency: "USD", total: 120000 },
                { currency: "JPY", total: 9000 },
              ],
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          ),
      ),
    );
    const converted = {
      type: "metric",
      id: ID(12),
      x: 0,
      y: 0,
      w: 4,
      h: 3,
      title: null,
      connectionId: ID(9),
      metricKey: "proceeds",
      aggregation: "sum",
      period: "last_30_days",
      dimensions: {},
      displayCurrency: "USD",
      resourceName: null,
      allResourcesName: "All apps",
      options: { showSparkline: true, showChange: false },
    } as DashboardWidget;
    const dispatch = vi.fn();
    const failedValue = degraded();
    const panel = (value: StudioContextValue, convertible: string[]) =>
      inStudio(
        value,
        <WidgetPanel
          widget={converted}
          workspaceId={ID(3)}
          metrics={[proceeds]}
          images={[]}
          timeZone="UTC"
          currency={{ displayCurrency: "EUR", convertible }}
          dispatch={dispatch}
        />,
      );
    ({ unmount } = await mountI18n(panel(failedValue, [])));
    const select = () =>
      globalThis.document.querySelector<HTMLSelectElement>("#widget-currency")!;
    const options = () =>
      [...select().options].map((option) => [option.value, option.text]);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    // The currencies are in: the exact ones are offered.
    expect(options()).toContainEqual([
      "only:JPY",
      expect.stringContaining("JPY"),
    ]);
    expect(select().value).toBe("convert:USD");
    expect(options()).toEqual([
      ["", "Workspace: converted to EUR (≈)"],
      ["convert:USD", "Converted to USD"],
      ["only:USD", expect.stringContaining("USD")],
      ["only:JPY", expect.stringContaining("JPY")],
    ]);
    expect(globalThis.document.body.textContent).toContain(t.currencyFailed);
    // Opening it writes nothing about the currency.
    for (const [action] of dispatch.mock.calls)
      expect(JSON.stringify(action)).not.toMatch(/displayCurrency|currency/);

    // Try again read the list: every conversion, the same selection.
    const readValue = degraded();
    readValue.catalogs.currency = {
      value: { displayCurrency: "EUR", convertible: ["EUR", "USD"] },
      loadError: null,
      retry: noop,
    };
    await unmount!();
    ({ unmount } = await mountI18n(panel(readValue, ["EUR", "USD"])));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(select().value).toBe("convert:USD");
    expect(options().map(([value]) => value)).toEqual([
      "",
      "convert:EUR",
      "convert:USD",
      "only:USD",
      "only:JPY",
    ]);
    expect(globalThis.document.body.textContent).not.toContain(
      t.currencyFailed,
    );
    vi.unstubAllGlobals();
  });

  it("goals: the Goal field keeps the bound goal's name and says the goals could not be loaded", () => {
    const gauge = {
      type: "gauge",
      id: ID(21),
      x: 0,
      y: 0,
      w: 4,
      h: 3,
      title: null,
      goalId: ID(30),
      goalName: "Monthly downloads",
      options: {},
    } as unknown as GaugeWidget;
    const html = renderI18n(
      inStudio(
        degraded(),
        <GoalFields
          widget={gauge}
          workspaceId={ID(3)}
          goals={[]}
          metrics={[]}
          canCreateGoals
          dispatch={noop}
        />,
      ),
    );
    expect(html).toContain(
      `<option value="${ID(30)}" selected="">Monthly downloads</option>`,
    );
    expect(html).toContain(t.goalsFailed);
  });

  it('goals: failed goals are not "no goals yet", in the Goal field and in the add menu', () => {
    const words = studioEn.studio;
    const gauge = {
      type: "gauge",
      id: ID(22),
      x: 0,
      y: 0,
      w: 4,
      h: 3,
      title: null,
      goalId: ID(31),
      goalName: "Signups",
      options: {},
    } as unknown as GaugeWidget;
    const field = renderI18n(
      inStudio(
        degraded(),
        <GoalFields
          widget={gauge}
          workspaceId={ID(3)}
          goals={[]}
          metrics={[]}
          canCreateGoals
          dispatch={noop}
        />,
      ),
    );
    expect(field).toContain(t.goalsFailed);
    expect(field).not.toContain(words.widgetPanel.noGoals);
    const draft = document(null);
    const menu = renderI18n(
      inStudio(
        degraded(),
        <AddWidget
          document={draft}
          slide={draft.slides[0]!}
          metrics={[]}
          imageIds={[]}
          goals={[]}
          dispatch={noop}
        />,
      ),
    );
    // The goal tile's own reason is its description.
    const parsed = new DOMParser().parseFromString(menu, "text/html");
    const goal = parsed.querySelector('button[aria-label="Add goal"]')!;
    const reason = goal.getAttribute("aria-describedby")!;
    expect(parsed.getElementById(reason)?.textContent).toBe(t.goalsFailed);
    expect(menu).not.toContain(words.newWidget.noGoals);
  });

  it("outside the Studio a control shows no load error", () => {
    const html = renderI18n(
      <AssignTvs
        open
        workspaceId={ID(3)}
        dashboardId={ID(4)}
        dashboardName="Sales"
        devices={null}
        dashboardNames={new Map()}
        unsaved={false}
        onClose={noop}
        onAssigned={noop}
      />,
    );
    expect(html).not.toContain(t.devicesFailed);
  });
});

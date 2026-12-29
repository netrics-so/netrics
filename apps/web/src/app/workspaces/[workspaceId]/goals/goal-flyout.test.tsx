// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Goal, WorkspaceMetric } from "@netrics/contracts";
import { DEFAULT_RESOURCE_NOUN } from "@netrics/domain";

import { ApiError } from "@/lib/api";
import { mountI18n } from "@/lib/i18n/test-render";
import { commonEn } from "@/messages/common/en";
import { typeInto } from "@/test/interact";
import { goalsEn } from "@/messages/goals/en";
import { studioEn } from "@/messages/studio/en";
import { resourceFieldLabel } from "@/lib/tile-resource";

import { GoalFlyout } from "./goal-flyout";

vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
}));
// The flyout's lists come from the metric routes; here, fixed answers,
// or (`lists.failed`) every read failed, each with its retry.
const lists = vi.hoisted(() => ({ failed: false, retries: [] as string[] }));
vi.mock(
  "@/components/studio-editor/inspector/fields/use-metric-choices",
  () => {
    const list = (name: string) =>
      lists.failed
        ? {
            status: "failed" as const,
            error: "The server did not answer.",
            retry: () => lists.retries.push(name),
          }
        : { status: "ready" as const, retry: () => {} };
    const error = () => (lists.failed ? "The server did not answer." : null);
    return {
      useResources: () => ({
        resources: null,
        noun: null,
        error: error(),
        list: list("resources"),
      }),
      useCurrencies: () => ({
        totals: lists.failed ? null : [{ currency: "EUR", total: 123_400 }],
        error: error(),
        list: list("currencies"),
      }),
      useDimensionValues: () => ({
        values: lists.failed ? null : [{ key: "DE", label: "Germany" }],
        error: error(),
        list: list("values"),
      }),
    };
  },
);

const updateGoal = vi.fn();
const createGoal = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  updateGoal: (...args: unknown[]) => updateGoal(...args) as unknown,
  createGoal: (...args: unknown[]) => createGoal(...args) as unknown,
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
  lists.failed = false;
  lists.retries.length = 0;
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
      onDelete={async () => false}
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

  it("an unchanged goal: Save is disabled with the reason and sends nothing", async () => {
    updateGoal.mockReset();
    await open(goal);
    const save = buttons(t.save)[0]!;
    expect(
      save.getAttribute("aria-disabled") ??
        String((save as HTMLButtonElement).disabled),
    ).toBe("true");
    const reasons = (save.getAttribute("aria-describedby") ?? "")
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ");
    expect(reasons).toContain(commonEn.common.nothingToSave);
    await act(async () =>
      flyout().querySelector<HTMLFormElement>("form")!.requestSubmit(),
    );
    expect(updateGoal).not.toHaveBeenCalled();
  });

  it("a failed save is told at the top of the form and takes the focus", async () => {
    updateGoal.mockReset();
    updateGoal.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await open(goal);
    const name = control(t.name) as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!;
      setter.call(name, "Revenue DE 2");
      name.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      flyout().querySelector<HTMLFormElement>("form")!.requestSubmit();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    const alert = flyout().querySelector<HTMLElement>('[role="alert"]')!;
    expect(alert).not.toBeNull();
    expect(document.activeElement).toBe(alert);
    expect(alert.compareDocumentPosition(name)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(name.value).toBe("Revenue DE 2");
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

describe("GoalFlyout: a save conflict belongs to its draft (#1207)", () => {
  const other: Goal = {
    ...goal,
    id: "00000000-0000-4000-8000-000000000011",
    name: "Revenue AT",
    dimensions: { country: "AT" },
    version: 7,
  };
  const CONFLICT = "Someone else saved this meanwhile";
  const conflictBanner = () =>
    [...document.querySelectorAll('[role="alert"]')].find((element) =>
      element.textContent?.includes(CONFLICT),
    ) ?? null;

  it("conflict on X, discard, then Y: no Banner and Save sends Y's own save; then New goal: no Banner", async () => {
    let show: (target: Goal | "new" | null) => void = () => {};
    function Host() {
      const [target, setTarget] = useState<Goal | "new" | null>(goal);
      show = setTarget;
      return (
        <GoalFlyout
          workspaceId={WORKSPACE}
          goal={target}
          metrics={METRICS}
          currency={{ displayCurrency: "EUR", convertible: ["EUR", "USD"] }}
          can={{ edit: true, remove: true }}
          onOpenChange={(next) => {
            if (!next) setTarget(null);
          }}
          onSaved={() => setTarget(null)}
          onDelete={async () => false}
        />
      );
    }
    updateGoal.mockReset();
    updateGoal.mockRejectedValueOnce(new ApiError(409, "version_conflict"));
    ({ unmount } = await mountI18n(<Host />));
    await new Promise((resolve) => setTimeout(resolve, 20));
    await typeInto(control("Name")!, "Revenue DE (mine)");
    await click(buttons(t.save)[0]!);
    expect(conflictBanner()).not.toBeNull();

    // Cancel → Discard: the flyout closes, the draft is gone.
    await click(buttons("Cancel")[0]!);
    const discard = [
      ...document.querySelectorAll<HTMLElement>('[role="alertdialog"] button'),
    ].find((button) => button.textContent === commonEn.common.discard)!;
    await click(discard);
    expect(flyout()).toBeNull();

    // Goal Y: no Banner, and its own save is sent.
    await act(async () => show(other));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(conflictBanner()).toBeNull();
    updateGoal.mockResolvedValueOnce({ goal: { ...other, version: 8 } });
    await typeInto(control("Name")!, "Revenue AT (2)");
    await click(buttons(t.save)[0]!);
    expect(updateGoal).toHaveBeenCalledTimes(2);
    expect(updateGoal.mock.calls[1]![1]).toBe(other.id);
    expect(updateGoal.mock.calls[1]![2]).toMatchObject({
      version: 7,
      name: "Revenue AT (2)",
    });

    // New goal: no Banner either.
    await act(async () => show("new"));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(conflictBanner()).toBeNull();
  });
});

/*
 * The filter rows are one ordered list (as the Studio's metric filters):
 * a row keeps its place and the focus
 * when its dimension changes; Add focuses the new row, Remove the next
 * row, else the previous, else "Add filter".
 */
describe("GoalFlyout: the filter rows keep their place and the focus", () => {
  const visits = {
    ...signups,
    key: "shop.visits",
    name: "Visits",
    unit: "visits",
    dimensions: ["country", "device", "os"],
  } as unknown as WorkspaceMetric;
  const visitsGoal: Goal = {
    ...goal,
    name: "Visits",
    metricKey: "shop.visits",
    dimensions: {},
    displayCurrency: null,
    target: 100,
  };

  async function openOn(dimensions: Record<string, string>) {
    ({ unmount } = await mountI18n(
      <GoalFlyout
        workspaceId={WORKSPACE}
        goal={{ ...visitsGoal, dimensions }}
        metrics={[visits]}
        currency={{ displayCurrency: "EUR", convertible: ["EUR", "USD"] }}
        can={{ edit: true, remove: true }}
        onOpenChange={() => {}}
        onSaved={() => {}}
        onDelete={async () => false}
      />,
    ));
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  const dimension = (n: number) => control(`Filter ${n}: dimension`);
  const add = () => buttons(t.addFilter)[0]!;
  /** Opens a Select and chooses the option named `name`. */
  async function choose(trigger: HTMLElement, name: string) {
    await click(trigger);
    const option = [
      ...document.querySelectorAll<HTMLElement>('[role="option"]'),
    ].find((entry) => entry.textContent === name);
    if (!option) throw new Error(`no option ${name}`);
    await click(option);
  }

  it("the rows are a list: a screen reader says how many and which", async () => {
    await openOn({ country: "DE", device: "ios" });
    const lists = flyout().querySelectorAll('ul[role="list"]');
    expect(lists).toHaveLength(1);
    const items = lists[0]!.querySelectorAll(":scope > li");
    expect(items).toHaveLength(2);
    expect(items[1]!.contains(dimension(2))).toBe(true);
  });

  it("Add filter puts the focus on the new row's dimension", async () => {
    await openOn({});
    await click(add());
    expect(document.activeElement).toBe(dimension(1));
    await click(add());
    expect(document.activeElement).toBe(dimension(2));
  });

  it("changing a row's dimension keeps the row, its number and the focus", async () => {
    await openOn({ country: "DE" });
    await choose(dimension(1)!, "Device");
    expect(dimension(1)?.textContent).toContain("Device");
    expect(document.activeElement).toBe(dimension(1));
    expect(dimension(2)).toBeNull();
  });

  it("Remove moves the focus to the next row, else the previous one, else Add filter", async () => {
    await openOn({ country: "DE", device: "ios" });
    await click(add());
    const remove = (n: number) =>
      flyout().querySelector<HTMLElement>(
        `[aria-label="${t.removeFilter.replace("{number}", String(n))}"]`,
      )!;
    await click(remove(1));
    expect(dimension(1)?.textContent).toContain("Device");
    expect(document.activeElement).toBe(dimension(1));
    await click(remove(2));
    expect(document.activeElement).toBe(dimension(1));
    await click(remove(1));
    expect(dimension(1)).toBeNull();
    expect(document.activeElement).toBe(add());
  });
});

/*
 * The Studio passes its pending edits' tracker: a goal being created or
 * saved holds its Save and its leave
 * guard until the answer is in.
 */
describe("GoalFlyout: trackSave", () => {
  it("with trackSave the save is tracked from start to settle", async () => {
    let answer: (value: { goal: Goal }) => void = () => {};
    createGoal.mockReset();
    createGoal.mockReturnValueOnce(
      new Promise<{ goal: Goal }>((resolve) => (answer = resolve)),
    );
    const events: string[] = [];
    const trackSave = <T,>(work: Promise<T>): Promise<T> => {
      events.push("start");
      return work.then((value) => {
        events.push("settled");
        return value;
      });
    };
    const onSaved = vi.fn(() => events.push("saved"));
    ({ unmount } = await mountI18n(
      <GoalFlyout
        workspaceId={WORKSPACE}
        goal="new"
        metrics={METRICS}
        currency={{ displayCurrency: "EUR", convertible: ["EUR", "USD"] }}
        can={{ edit: true, remove: false }}
        trackSave={trackSave}
        onOpenChange={() => {}}
        onSaved={onSaved}
      />,
    ));
    await new Promise((resolve) => setTimeout(resolve, 20));
    await typeInto(control(t.name)!, "Signups");
    await typeInto(control(t.target)!, "50");
    await click(buttons(t.create)[0]!);
    expect(createGoal).toHaveBeenCalledTimes(1);
    expect(events).toEqual(["start"]);
    await act(async () => {
      answer({ goal: { ...goal, name: "Signups" } });
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(events).toEqual(["start", "settled", "saved"]);
  });

  it("without onDelete a goal's flyout offers no Delete", async () => {
    ({ unmount } = await mountI18n(
      <GoalFlyout
        workspaceId={WORKSPACE}
        goal={goal}
        metrics={METRICS}
        currency={{ displayCurrency: "EUR", convertible: ["EUR", "USD"] }}
        can={{ edit: true, remove: false }}
        onOpenChange={() => {}}
        onSaved={() => {}}
      />,
    ));
    expect(buttons(t.save)).toHaveLength(1);
    expect(buttons(t.delete)).toHaveLength(0);
  });
});

/*
 * The opener gets the focus back when the opener
 * was never focused (Safari and Firefox on macOS do not focus a clicked
 * button); a filter row waiting for a value goes with its metric; a
 * failed save settles its tracking.
 */
describe("GoalFlyout: the opener, a waiting row, a failed save", () => {
  it("returnFocusTo: Cancel gives the focus to the opener, though it was not focused when it opened", async () => {
    const opener = { current: null as HTMLButtonElement | null };
    function Host() {
      const [target, setTarget] = useState<Goal | "new" | null>(null);
      return (
        <>
          <button
            type="button"
            ref={(element) => {
              opener.current = element;
            }}
            onClick={() => setTarget("new")}
          >
            Open
          </button>
          <GoalFlyout
            workspaceId={WORKSPACE}
            goal={target}
            metrics={METRICS}
            currency={{ displayCurrency: "EUR", convertible: ["EUR", "USD"] }}
            can={{ edit: true, remove: false }}
            returnFocusTo={opener}
            onOpenChange={(next) => {
              if (!next) setTarget(null);
            }}
            onSaved={() => setTarget(null)}
          />
        </>
      );
    }
    ({ unmount } = await mountI18n(<Host />));
    // A click that does not focus the button (the Safari case).
    await click(opener.current!);
    expect(document.activeElement).not.toBe(opener.current);
    await click(buttons("Cancel")[0]!);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 400));
    });
    expect(document.querySelector('[data-testid="goal-flyout"]')).toBeNull();
    expect(document.activeElement).toBe(opener.current);
  });

  it("a filter row waiting for a value goes when the metric changes", async () => {
    const visits = {
      ...signups,
      key: "shop.visits",
      name: "Visits",
      unit: "visits",
      dimensions: ["country", "device"],
    } as unknown as WorkspaceMetric;
    ({ unmount } = await mountI18n(
      <GoalFlyout
        workspaceId={WORKSPACE}
        goal="new"
        metrics={[signups, visits]}
        currency={{ displayCurrency: "EUR", convertible: ["EUR", "USD"] }}
        can={{ edit: true, remove: false }}
        onOpenChange={() => {}}
        onSaved={() => {}}
      />,
    ));
    await new Promise((resolve) => setTimeout(resolve, 20));
    await click(buttons(t.addFilter)[0]!);
    expect(control("Filter 1: dimension")).not.toBeNull();
    await click(control(t.metric)!);
    await click(
      [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
        (option) => option.textContent?.includes("Visits"),
      )!,
    );
    expect(control(t.metric)?.textContent).toContain("Visits");
    expect(control("Filter 1: dimension")).toBeNull();
  });

  it("a failed save settles its tracking and the flyout stays with the failure", async () => {
    createGoal.mockReset();
    createGoal.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const events: string[] = [];
    const trackSave = <T,>(work: Promise<T>): Promise<T> => {
      events.push("start");
      return work.then(
        (value) => {
          events.push("settled");
          return value;
        },
        (cause: unknown) => {
          events.push("settled");
          throw cause;
        },
      );
    };
    const onSaved = vi.fn();
    ({ unmount } = await mountI18n(
      <GoalFlyout
        workspaceId={WORKSPACE}
        goal="new"
        metrics={METRICS}
        currency={{ displayCurrency: "EUR", convertible: ["EUR", "USD"] }}
        can={{ edit: true, remove: false }}
        trackSave={trackSave}
        onOpenChange={() => {}}
        onSaved={onSaved}
      />,
    ));
    await new Promise((resolve) => setTimeout(resolve, 20));
    await typeInto(control(t.name)!, "Signups");
    await typeInto(control(t.target)!, "50");
    await click(buttons(t.create)[0]!);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(events).toEqual(["start", "settled"]);
    expect(onSaved).not.toHaveBeenCalled();
    expect(flyout().querySelector('[role="alert"]')).not.toBeNull();
  });

  it("a list that failed to load says so at its control and offers its retry", async () => {
    lists.failed = true;
    await open(goal);
    const described = (element: HTMLElement) =>
      (element.getAttribute("aria-describedby") ?? "")
        .split(" ")
        .map((id) => document.getElementById(id)?.textContent ?? "")
        .join(" ");
    const lists_ = studioEn.studio.lists;
    const retryOf = (name: string) => lists_.retry.replace("{list}", name);
    const cases = [
      {
        label: resourceFieldLabel(DEFAULT_RESOURCE_NOUN),
        list: "resources",
        failed: lists_.resources.failed.replace(
          "{plural}",
          DEFAULT_RESOURCE_NOUN.plural,
        ),
        retry: retryOf(DEFAULT_RESOURCE_NOUN.plural),
      },
      {
        label: t.currency,
        list: "currencies",
        failed: t.currencyFailed,
        retry: retryOf(lists_.currencies.name),
      },
      {
        label: "Filter 1: value",
        list: "values",
        failed: lists_.values.failed,
        retry: retryOf(lists_.values.name),
      },
    ];
    for (const { label, list, failed, retry } of cases) {
      const trigger = control(label)!;
      expect(trigger, label).not.toBeNull();
      // Said at the control, the API's reason after it.
      expect(described(trigger)).toContain(
        `${failed} The server did not answer.`,
      );
      // Its popup offers the retry, which reads the list again.
      await click(trigger);
      const button = [
        ...document.querySelectorAll<HTMLElement>("button, [role='option']"),
      ].find((element) => element.textContent === retry);
      expect(button, label).toBeDefined();
      await click(button!);
      expect(lists.retries).toContain(list);
      await act(async () => {
        document.activeElement?.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
        );
        await new Promise((resolve) => setTimeout(resolve, 20));
      });
    }
  });
});

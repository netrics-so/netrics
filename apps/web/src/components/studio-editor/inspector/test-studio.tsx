import { act, useReducer, type ReactNode } from "react";
import { expect, vi } from "vitest";

import type { Dashboard, DashboardWidget } from "@netrics/contracts";

import { mountI18n } from "@/lib/i18n/test-render";
import {
  createStudioReducer,
  initialStudioState,
  type StudioAction,
  type StudioState,
} from "@/lib/studio-document";
import type { Locale } from "@netrics/domain";
import { isAnyLayerOpen } from "@netrics/ui/lib/layer-stack";

import { StudioEditor } from "../studio-editor";
import { type StudioLoad } from "../context/studio-load";

/*
 * For the inspector's tests (web UI redesign, stage 5): the real
 * Studio mounted in jsdom on a dashboard of the test's making, and the
 * page found by role and name, as a person finds it. Each test file mocks
 * `next/navigation` itself (vi.mock is hoisted per file) and calls
 * `stubStudioBrowser()` in its beforeEach.
 */

export const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

type TestSlide = Partial<Dashboard["slides"][number]> & { id: string };

/** A saved dashboard with these slides (16:9, the dark theme, 20 s). */
export function testDashboard(
  slides: TestSlide[],
  extra: Partial<Dashboard> = {},
): Dashboard {
  return {
    id: ID(4),
    name: "Sales",
    projectId: null,
    version: 1,
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-01T00:00:00.000Z",
    archivedAt: null,
    settings: {
      showHeader: true,
      autoAdvance: true,
      defaultSlideSeconds: 20,
      transition: "fade",
      themeBuiltin: "netrics_dark",
      themeId: null,
      accentColor: null,
      logoImageId: null,
    },
    primaryFormat: "16x9",
    slides: slides.map((slide, position) => ({
      position,
      name: null,
      durationSeconds: null,
      enabled: true,
      background: null,
      logoImageId: null,
      scope: {},
      widgets: [],
      layouts: [],
      formatWarnings: [],
      ...slide,
    })),
    tiles: [],
    ...extra,
  } as Dashboard;
}

/** What the page read: nothing failed, nothing in the lists. */
export function testLoad(extra: Partial<StudioLoad> = {}): StudioLoad {
  return {
    workspaceId: ID(3),
    timeZone: "UTC",
    activeProjectId: null,
    can: { manageDevices: true, createGoals: true, publishData: true },
    metrics: [],
    connections: {},
    themes: { builtins: [], custom: [] },
    images: [],
    displayCurrency: "EUR",
    degradable: {
      projects: [],
      devices: [],
      convertible: [],
      goals: [],
    },
    storeUpdate: null,
    dashboardNames: {},
    ...extra,
  } as StudioLoad;
}

/** A text widget at `x`, `y`, 4 × 2. */
export function textWidget(
  n: number,
  place: Partial<DashboardWidget> = {},
): DashboardWidget {
  return {
    type: "text",
    id: ID(n),
    x: 0,
    y: 0,
    w: 4,
    h: 2,
    title: null,
    text: "Hello",
    options: { size: "body", align: "start" },
    ...place,
  } as DashboardWidget;
}

/**
 * The browser as the Studio meets it in jsdom: the editor's own reads
 * find nothing, a 1,280 px laptop, a ResizeObserver that never fires.
 */
export function stubStudioBrowser() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("{}", { status: 503 })),
  );
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: Number(/min-width: (\d+)px/.exec(query)?.[1] ?? 0) <= 1280,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }));
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
}

/** Mounts the Studio on `dashboard`; unmount it after the test. */
export function mountStudio(
  dashboard: Dashboard,
  load: StudioLoad = testLoad(),
  locale: Locale = "en",
) {
  return mountI18n(<StudioEditor dashboard={dashboard} load={load} />, locale);
}

/** Lets effects, timers and transitions run. */
export async function settle(ms = 0) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

/** An element's accessible name, as far as these tests need it. */
export function nameOf(element: Element): string {
  const label = element.getAttribute("aria-label");
  if (label) return label.trim();
  const by = element.getAttribute("aria-labelledby");
  if (by)
    return by
      .split(/\s+/)
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ")
      .trim();
  if (element.id) {
    const owner = document.querySelector(`label[for="${element.id}"]`);
    if (owner) return owner.textContent?.trim() ?? "";
  }
  return element.textContent?.replace(/\s+/g, " ").trim() ?? "";
}

const IMPLICIT: Record<string, string> = {
  a: "link",
  button: "button",
  li: "listitem",
  ol: "list",
  ul: "list",
  h2: "heading",
  h3: "heading",
  textarea: "textbox",
};

/** The role of an element, explicit or implicit (the few these tests use). */
function roleOf(element: Element): string | null {
  const own = element.getAttribute("role");
  if (own) return own;
  const tag = element.tagName.toLowerCase();
  if (tag === "input") {
    const type = (element as HTMLInputElement).type;
    return type === "checkbox"
      ? "checkbox"
      : type === "range"
        ? "slider"
        : type === "file"
          ? null
          : "textbox";
  }
  return IMPLICIT[tag] ?? null;
}

/** Whether an element is hidden from the page (itself or an ancestor). */
function hidden(element: Element): boolean {
  for (let at: Element | null = element; at; at = at.parentElement) {
    if (at.hasAttribute("hidden") || at.getAttribute("aria-hidden") === "true")
      return true;
  }
  return false;
}

/** Every visible element of `role` named `name` (exactly) inside `root`. */
export function allByRole(
  role: string,
  name?: string | RegExp,
  root: ParentNode = document,
): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>("*")].filter((element) => {
    if (roleOf(element) !== role || hidden(element)) return false;
    if (name === undefined) return true;
    const own = nameOf(element);
    return typeof name === "string" ? own === name : name.test(own);
  });
}

/** The one visible element of `role` named `name`; throws when not one. */
export function byRole(
  role: string,
  name?: string | RegExp,
  root: ParentNode = document,
): HTMLElement {
  const found = allByRole(role, name, root);
  if (found.length !== 1)
    throw new Error(
      `${found.length} elements of role ${role} named ${String(name)}`,
    );
  return found[0]!;
}

/** The inspector region. */
export function inspector(): HTMLElement {
  return document.querySelector<HTMLElement>(
    '[data-testid="studio-inspector"]',
  )!;
}

/**
 * A click as a person makes it (pointer events, the focus moving to what
 * was pressed, then click), settled.
 */
export async function click(element: Element) {
  await act(async () => {
    (element as HTMLElement).focus?.();
    element.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, button: 0 }),
    );
    element.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    element.dispatchEvent(
      new PointerEvent("pointerup", { bubbles: true, button: 0 }),
    );
    element.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    (element as HTMLElement).click();
  });
  await settle();
}

/** Types `value` into a text field (React reads the native setter). */
export async function type(element: HTMLElement, value: string) {
  const input = element as HTMLInputElement;
  Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(input) as object,
    "value",
  )!.set!.call(input, value);
  await act(async () => {
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await settle();
}

/*
 * For the "N actions, N Undos" tests (#1466, Review Focus 2): how many
 * undo steps a person's actions in an editor made. In the mounted Studio
 * the bar's Undo is pressed until it is disabled (nothing left to undo);
 * for an editor's fields mounted on their own, the real reducer holds
 * the draft (`mountDraft`) and its history is read.
 */

/** Presses the bar's Undo until nothing is left; how many presses. */
export async function undoAll(): Promise<number> {
  const bar = document.querySelector<HTMLElement>(
    '[data-testid="studio-bar"]',
  )!;
  let presses = 0;
  for (;;) {
    const undo = byRole("button", "Undo", bar);
    if (
      undo.getAttribute("aria-disabled") === "true" ||
      undo.hasAttribute("disabled")
    )
      return presses;
    await click(undo);
    presses += 1;
    if (presses > 50) throw new Error("Undo never ran out");
  }
}

/** Gives `element` the focus (a person entering the field). */
export async function focusOn(element: HTMLElement): Promise<void> {
  await act(async () => element.focus());
}

/**
 * Fields mounted on their own over the real reducer: `render` draws them
 * from the state, with its dispatch, and redraws after each action.
 */
export async function mountDraft(
  dashboard: Dashboard,
  render: (
    state: StudioState,
    dispatch: (action: StudioAction) => void,
  ) => ReactNode,
  locale: "en" | "de" = "en",
) {
  let next = 5000;
  const reducer = createStudioReducer(
    () => `00000000-0000-4000-8000-${String(next++).padStart(12, "0")}`,
  );
  const start = initialStudioState(dashboard, locale);
  let latest = start;
  let send: (action: StudioAction) => void = () => undefined;
  function Draft() {
    const [state, dispatch] = useReducer(reducer, start);
    latest = state;
    send = dispatch;
    return render(state, dispatch);
  }
  const mounted = await mountI18n(<Draft />, locale);
  return {
    state: () => latest,
    dispatch: (action: StudioAction) => act(async () => send(action)),
    /**
     * The undo steps made since mounting: each Undo takes one back, and
     * after exactly that many the draft is the one it started from.
     */
    steps(): number {
      let state = latest;
      const steps = state.past.length;
      for (let n = 0; n < steps; n += 1) {
        state = reducer(state, { type: "undo" });
        if (n < steps - 1) expect(state.draft).not.toEqual(start.draft);
      }
      expect(state.draft).toEqual(start.draft);
      return steps;
    },
    unmount: mounted.unmount,
  };
}

/**
 * Opens a list (a Select or Combobox) and chooses its option named
 * `name` (a string matches the option's trimmed text exactly); the list
 * is closed afterwards, as a person leaves it, so the next one opens.
 */
export async function chooseOption(
  control: HTMLElement,
  name: string | RegExp,
): Promise<void> {
  await click(control);
  const option = allByRole("option").find((entry) => {
    const text = entry.textContent?.trim() ?? "";
    return typeof name === "string" ? text === name : name.test(text);
  });
  if (!option)
    throw new Error(
      `no option ${String(name)}: ${allByRole("option")
        .map((entry) => entry.textContent?.trim())
        .join(", ")}`,
    );
  await click(option);
  if (isAnyLayerOpen())
    await act(async () => {
      document.activeElement?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
  await settle(300);
}

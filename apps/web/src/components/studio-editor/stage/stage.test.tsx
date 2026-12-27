// @vitest-environment jsdom
import type { Dashboard, DashboardWidget } from "@netrics/contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { studioEn } from "@/messages/studio/en";

import { StudioEditor } from "../studio-editor";
import { type StudioLoad } from "../context/studio-load";
import {
  click,
  keyboardFocus,
  press,
  settle,
  tooltipText,
  waitFor,
} from "../rail/test-dom";

/*
 * The stage in the Studio (web UI redesign, stage 5, Task 11; spec "The
 * stage", call 30): Escape deselects while the focus is in the stage
 * only, the page stepper steps a preview's pages, another slide starts
 * its formats on their first page (`formatViewReducer`, #77), and the
 * empty slide's Add widget opens the rail's add list. The whole editor,
 * at a 1,280 px laptop.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/workspaces/w/dashboards/d/studio",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

const t = studioEn.studio;
const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

/** Sixteen 3 × 2 text cards: 16:9 is full, portrait needs pages. */
const cards: DashboardWidget[] = Array.from({ length: 16 }, (_, index) => ({
  type: "text",
  id: ID(100 + index),
  x: (index % 4) * 3,
  y: Math.floor(index / 4) * 2,
  w: 3,
  h: 2,
  title: `Card ${index}`,
  text: "Hello",
  options: { size: "body", align: "start" },
}));

const slide = (n: number, name: string, widgets: DashboardWidget[]) => ({
  id: ID(n),
  position: n - 10,
  name,
  durationSeconds: null,
  enabled: true,
  background: null,
  logoImageId: null,
  scope: {},
  widgets,
  layouts: [] as Dashboard["slides"][number]["layouts"],
  formatWarnings: [],
});

const dashboard = (
  slides: ReturnType<typeof slide>[],
  name = "Sales",
): Dashboard =>
  ({
    id: ID(4),
    name,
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
    slides,
    tiles: [],
  }) as Dashboard;

const load: StudioLoad = {
  workspaceId: ID(3),
  timeZone: "UTC",
  activeProjectId: null,
  can: { manageDevices: true, createGoals: true, publishData: true },
  metrics: [],
  connections: {},
  themes: { builtins: [], custom: [] },
  images: [],
  displayCurrency: "EUR",
  degradable: { projects: [], devices: [], convertible: [], goals: [] },
  storeUpdate: null,
};

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("{}", { status: 503 })),
  );
  // The frame's layout by the window (StageFrame): a 1,280 px laptop.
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
});

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function open(slides: ReturnType<typeof slide>[], name?: string) {
  ({ unmount } = await mountI18n(
    <StudioEditor dashboard={dashboard(slides, name)} load={load} />,
  ));
  await settle(20);
}

const region = (id: string) =>
  document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
const overlay = () =>
  region("studio-stage").querySelector<HTMLElement>(
    `[role="group"][aria-label="${t.canvas.label}"]`,
  )!;
const widgetButton = (n: number) =>
  overlay().querySelector<HTMLButtonElement>(
    `button[data-widget-id="${ID(n)}"]`,
  )!;
const selected = () =>
  overlay().querySelector<HTMLElement>("button[data-selected]")?.dataset
    .widgetId ?? null;
/** A tab by the start of its name (its text but what `aria-hidden` hides). */
const tab = (start: string) =>
  [
    ...region("studio-stage").querySelectorAll<HTMLElement>('[role="tab"]'),
  ].find((element) => {
    const copy = element.cloneNode(true) as Element;
    for (const hidden of copy.querySelectorAll('[aria-hidden="true"]'))
      hidden.remove();
    return (copy.textContent ?? "")
      .replace(/\s+/g, " ")
      .trim()
      .startsWith(start);
  })!;
const buttonIn = (root: ParentNode, name: string) =>
  [...root.querySelectorAll<HTMLElement>("button")].find(
    (button) =>
      button.getAttribute("aria-label") === name || button.textContent === name,
  )!;
/** The text field the inspector labels `label`. */
function inspectorField(label: string): HTMLInputElement {
  const inspector = region("studio-inspector");
  const own = [...inspector.querySelectorAll("label")].find(
    (element) => element.textContent?.trim() === label,
  )!;
  return (own.control ??
    document.getElementById(own.htmlFor)) as HTMLInputElement;
}

async function select(n: number) {
  await click(widgetButton(n));
  expect(selected()).toBe(ID(n));
}

describe("the stage", () => {
  it("Escape deselects from the canvas and from a widget, not from the inspector's Title field, the rail or the bar", async () => {
    await open([slide(10, "Alpha", cards.slice(0, 2)), slide(11, "Beta", [])]);

    // From a widget: back to the slide, the focus on the canvas.
    await select(100);
    await keyboardFocus(widgetButton(100));
    await press("Escape");
    expect(selected()).toBeNull();
    expect(document.activeElement).toBe(overlay());

    // From the canvas itself (the overlay group has the focus).
    await select(101);
    await keyboardFocus(overlay());
    await press("Escape");
    expect(selected()).toBeNull();

    // From the stage's own controls: a format tab.
    await select(101);
    await keyboardFocus(tab("TV 16:9"));
    await press("Escape");
    expect(selected()).toBeNull();

    // From a clipboard button with its tooltip open: the first Escape
    // closes the tooltip only, the next one goes back to the slide.
    await select(101);
    const copy = buttonIn(region("studio-stage"), t.stage.copy);
    await keyboardFocus(copy);
    await waitFor(() => tooltipText() !== null);
    await press("Escape");
    await waitFor(() => tooltipText() === null);
    expect(selected()).toBe(ID(101));
    await press("Escape");
    expect(selected()).toBeNull();

    // From the inspector's Title field: the field's own, nothing else.
    await select(100);
    const title = inspectorField(t.widgetPanel.title);
    await keyboardFocus(title);
    await press("Escape");
    expect(selected()).toBe(ID(100));

    // From the rail and the bar: their own.
    const rail = region("studio-rail").querySelector<HTMLElement>("button")!;
    await keyboardFocus(rail);
    await press("Escape");
    expect(selected()).toBe(ID(100));
    const bar = region("studio-bar").querySelector<HTMLElement>("button")!;
    await keyboardFocus(bar);
    await press("Escape");
    expect(selected()).toBe(ID(100));
  });

  it("the page stepper steps the format's pages", async () => {
    await open([slide(10, "Alpha", cards)]);
    const stage = region("studio-stage");
    // The primary format has one page: no stepper.
    expect(buttonIn(stage, t.stage.nextPage)).toBeUndefined();
    await click(tab("Portrait 9:16"));
    const next = buttonIn(stage, t.stage.nextPage);
    const previous = buttonIn(stage, t.stage.previousPage);
    const shown = () => /Page \d+ of \d+/.exec(stage.textContent ?? "")?.[0];
    const pages = Number(/of (\d+)/.exec(shown()!)?.[1]);
    expect(pages).toBeGreaterThan(1);
    expect(shown()).toBe(`Page 1 of ${pages}`);
    expect(previous.getAttribute("aria-disabled")).toBe("true");
    await click(next);
    expect(shown()).toBe(`Page 2 of ${pages}`);
    expect(previous.hasAttribute("aria-disabled")).toBe(false);
    await click(previous);
    expect(shown()).toBe(`Page 1 of ${pages}`);
    for (let step = 1; step < pages; step += 1) await click(next);
    expect(shown()).toBe(`Page ${pages} of ${pages}`);
    // The last page: Next stays, disabled with its reason, and keeps focus.
    expect(next.isConnected).toBe(true);
    expect(next.getAttribute("aria-disabled")).toBe("true");
  });

  it("selecting another slide starts its formats on their first page", async () => {
    await open([slide(10, "Alpha", cards), slide(11, "Beta", cards)]);
    const stage = region("studio-stage");
    await click(tab("Portrait 9:16"));
    await click(buttonIn(stage, t.stage.nextPage));
    expect(stage.textContent).toMatch(/Page 2 of \d+/);
    const beta = [
      ...region("studio-rail").querySelectorAll<HTMLElement>("button"),
    ].find((button) =>
      button.getAttribute("aria-label")?.startsWith("2 of 2: Beta"),
    )!;
    await click(beta);
    await waitFor(() => /Page 1 of \d+/.test(stage.textContent ?? ""));
    // Still on the format chosen.
    expect(tab("Portrait 9:16").getAttribute("aria-selected")).toBe("true");
  });

  describe("an empty slide: the empty state's Add widget opens the rail's add list", () => {
    /** The window's width the frame reads (matchMedia). */
    const atWidth = (px: number) =>
      vi.stubGlobal("matchMedia", (query: string) => ({
        matches: Number(/min-width: (\d+)px/.exec(query)?.[1] ?? 0) <= px,
        media: query,
        addEventListener() {},
        removeEventListener() {},
      }));
    const addInEmptyState = () =>
      buttonIn(
        overlay().querySelector<HTMLElement>('[data-slot="canvas-empty"]')!,
        t.stage.addWidget,
      );
    const popover = () =>
      document.querySelector(
        `[role="dialog"][aria-label="${t.addMenu.group}"]`,
      );
    const palette = () =>
      region("studio-rail").querySelector<HTMLElement>(
        `[role="group"][aria-label="${t.addMenu.group}"]`,
      )!;
    const firstTile = () =>
      palette().querySelector<HTMLElement>("button:not([aria-disabled])")!;
    const details = () => palette().closest("details")!;

    it("the compact rail (1,280 px): its popover opens", async () => {
      atWidth(1280);
      await open([slide(10, "Empty", [])]);
      expect(popover()).toBeNull();
      await click(addInEmptyState());
      await waitFor(() => popover() !== null);
    });

    it("the wide rail (1,920 px): the focus goes to the first tile that can be added", async () => {
      atWidth(1920);
      await open([slide(10, "Empty", [])]);
      await click(addInEmptyState());
      await waitFor(() => document.activeElement === firstTile());
      expect(popover()).toBeNull();
    });

    it("the rail collapsed: it opens, then the focus goes to the first tile", async () => {
      atWidth(1920);
      await open([slide(10, "Empty", [])]);
      await click(buttonIn(region("studio-bar"), t.bar.hideSlides));
      const rail = () =>
        region("studio-rail").closest<HTMLElement>("[data-collapsed]");
      expect(rail()).not.toBeNull();
      await click(addInEmptyState());
      await waitFor(() => rail() === null);
      await waitFor(() => document.activeElement === firstTile());
    });

    it("the wide rail with its add list closed: the list opens, then the focus goes to the first tile", async () => {
      atWidth(1920);
      await open([slide(10, "Empty", [])]);
      const summary = details().querySelector("summary")!;
      await click(summary);
      expect(details().open).toBe(false);
      await click(addInEmptyState());
      await waitFor(() => details().open);
      await waitFor(() => document.activeElement === firstTile());
    });
  });
});

describe("previews in the stage (Task 12)", () => {
  /** The picture's panel: the tab panel the format tabs control. */
  const panel = () =>
    region("studio-stage").querySelector<HTMLElement>('[role="tabpanel"]')!;
  const blockersList = () =>
    [
      ...region("studio-stage").querySelectorAll<HTMLElement>('[role="group"]'),
    ].find((group) =>
      group.textContent?.startsWith(
        t.formats.makePrimaryBlocked.replace("{ratio}", "9:16"),
      ),
    ) ?? null;

  it("many blocked slides: the list scrolls with the picture, so the device keeps the stage's room", async () => {
    // Fifteen full slides: each continues on a second page in 9:16.
    await open(
      Array.from({ length: 15 }, (_, index) =>
        slide(10 + index, `Slide ${index + 1}`, cards),
      ),
    );
    await click(tab("Portrait 9:16"));
    const list = blockersList()!;
    expect(list).not.toBeNull();
    expect(list.querySelectorAll("li")).toHaveLength(15);
    // Inside the panel's scroller, after the device's room: the room is
    // the panel's whole height, whatever the list holds.
    const device = panel().querySelector("figure")!;
    expect(panel().contains(list)).toBe(true);
    expect(
      device.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(device.parentElement!.className).toContain("h-full");
  });

  it("a warning's item opens the primary format with the widget selected", async () => {
    // A text too long for its card in 9:16 (one column wide there).
    const long = {
      ...(cards[0] as Extract<DashboardWidget, { type: "text" }>),
      id: ID(150),
      x: 0,
      y: 0,
      w: 2,
      h: 1,
      text: "word ".repeat(400),
    };
    await open([slide(10, "Alpha", [long])]);
    await click(tab("Portrait 9:16"));
    const list = [
      ...panel().querySelectorAll<HTMLElement>('[role="group"]'),
    ].find((group) =>
      group.textContent?.startsWith(
        t.formats.warningsTitle.replace("{ratio}", "9:16"),
      ),
    )!;
    const link = list.querySelector<HTMLAnchorElement>("a")!;
    expect(link.getAttribute("href")).toBe(`#studio-widget-${ID(150)}`);
    await click(link);
    await waitFor(
      () => tab("TV 16:9").getAttribute("aria-selected") === "true",
    );
    expect(selected()).toBe(ID(150));
  });
});

describe("another slide's warning in a custom format (Task 12, review N1)", () => {
  const panel = () =>
    region("studio-stage").querySelector<HTMLElement>('[role="tabpanel"]')!;
  /** A text too long for a 2 × 1 card in 9:16: a "text cut" warning. */
  const long = (n: number) => ({
    ...(cards[0] as Extract<DashboardWidget, { type: "text" }>),
    id: ID(n),
    x: 0,
    y: 0,
    w: 2,
    h: 1,
    text: "word ".repeat(400),
  });
  /** 9:16 arranged by hand, every widget placed by the layout's rules. */
  const byHand = { format: "9x16" as const, pages: 1, placements: [] };
  const warningLink = (slideName: string) =>
    [...panel().querySelectorAll<HTMLAnchorElement>("a[href]")].find((anchor) =>
      anchor.textContent?.startsWith(`${slideName}:`),
    )!;

  it("that slide laid out automatically here: the widget in the primary format", async () => {
    await open([
      { ...slide(10, "Alpha", [cards[0]!]), layouts: [byHand] },
      slide(11, "Beta", [long(150)]),
    ]);
    await click(tab("Portrait 9:16"));
    expect(panel().textContent).toContain(
      t.formats.customHead.replace("{ratio}", "9:16"),
    );
    await click(warningLink("Beta"));
    await waitFor(
      () => tab("TV 16:9").getAttribute("aria-selected") === "true",
    );
    expect(selected()).toBe(ID(150));
    await waitFor(() => document.activeElement === widgetButton(150));
  });

  it("that slide arranged by hand here: its custom format, on the widget's page", async () => {
    const onPageTwo = {
      format: "9x16" as const,
      pages: 2,
      placements: [
        {
          widgetId: ID(101),
          page: 0,
          x: 0,
          y: 0,
          w: 3,
          h: 2,
          hidden: false,
          autoPlaced: false,
        },
        {
          widgetId: ID(151),
          page: 1,
          x: 0,
          y: 0,
          w: 2,
          h: 1,
          hidden: false,
          autoPlaced: false,
        },
      ],
    };
    await open([
      { ...slide(10, "Alpha", [cards[0]!]), layouts: [byHand] },
      { ...slide(11, "Beta", [cards[1]!, long(151)]), layouts: [onPageTwo] },
    ]);
    await click(tab("Portrait 9:16"));
    await click(warningLink("Beta"));
    // Still 9:16, arranged by hand, now Beta's, on page 2 of 2.
    await waitFor(() =>
      [...panel().querySelectorAll('[role="tab"]')].some(
        (page) =>
          page.getAttribute("aria-selected") === "true" &&
          page.textContent === "Page 2 of 2",
      ),
    );
    expect(tab("Portrait 9:16").getAttribute("aria-selected")).toBe("true");
    expect(selected()).toBe(ID(151));
    await waitFor(() => document.activeElement === widgetButton(151));
  });
});

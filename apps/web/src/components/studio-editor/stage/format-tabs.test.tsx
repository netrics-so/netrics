// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import {
  tabKeyTarget,
  targetStatuses,
  type PreviewTarget,
  type TargetStatus,
} from "@/lib/studio-formats";
import { studioEn } from "@/messages/studio/en";

import { keyboardFocus, press, settle } from "../rail/test-dom";
import { renderHook } from "../test-hook";
import { FormatTabs, useTargetName } from "./format-tabs";

// The stage head's format tabs (web UI redesign, stage 5, Task 11; spec
// "Stage head"; ADR 0017 section 10, #283; from format-switcher.test.tsx
// and the FormatSwitcher cases of format-preview.test.tsx): the names
// from the one catalog (#1220), the order, each tab's marks and name,
// the keys and the "All formats" toggle, on roles.

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const plain = targetStatuses({
  primaryFormat: "16x9",
  slides: [],
  warnings: [],
});

/** 9:16 with two warnings and two screens; 3:4 by hand with two to review. */
const marked = targetStatuses({
  primaryFormat: "16x9",
  slides: [{ layouts: [{ format: "3x4", pages: 1, placements: [] }] }],
  warnings: [
    ...(["text_cut", "header_name_cut"] as const).map((code) => ({
      format: "9x16" as const,
      code,
      severity: "attention" as const,
      widgetId: null,
      pages: null,
      rows: null,
    })),
    ...[1, 2].map((n) => ({
      format: "3x4" as const,
      code: "widget_to_review" as const,
      severity: "attention" as const,
      widgetId: ID(n),
      pages: null,
      rows: null,
    })),
  ],
  screens: new Map([["9x16", 2]]),
});

let view: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await view?.unmount();
  view = null;
  document.body.innerHTML = "";
});

const tabs = () => [...document.querySelectorAll<HTMLElement>('[role="tab"]')];
/** A tab's name: its text (it has no aria-label), as a browser reads it. */
const nameOf = (tab: Element) =>
  (tab.textContent ?? "").replace(/\s+/g, " ").trim();
const tabNamed = (start: string) =>
  tabs().find((tab) => nameOf(tab).startsWith(start))!;
const allFormats = () =>
  [...document.querySelectorAll<HTMLElement>("button")].find(
    (button) => button.textContent === studioEn.studio.stage.allFormats,
  )!;

async function mount(
  statuses: readonly TargetStatus[],
  {
    selected = statuses[0]!.target,
    overview = false,
    locale = "en",
    onSelect = () => undefined,
    onOverview = () => undefined,
  }: {
    selected?: PreviewTarget;
    overview?: boolean;
    locale?: "en" | "de";
    onSelect?: (target: PreviewTarget) => void;
    onOverview?: (on: boolean) => void;
  } = {},
) {
  view = await mountI18n(
    <FormatTabs
      statuses={statuses}
      selected={selected}
      overview={overview}
      panelId="stage"
      onSelect={onSelect}
      onOverview={onOverview}
    />,
    locale,
  );
}

describe("format names", () => {
  it('3:4 is named "Tablet"', async () => {
    const en = await renderHook(useTargetName, undefined);
    view = en;
    expect(plain.map((status) => en.current()(status.target))).toEqual([
      { name: "TV", ratio: "16:9" },
      { name: "Portrait", ratio: "9:16" },
      { name: "Ultra-wide", ratio: "21:9" },
      { name: "Classic", ratio: "4:3" },
      { name: "Tablet", ratio: "3:4" },
      { name: "Phone", ratio: "Scroll view" },
    ]);
    await en.unmount();
    const de = await renderHook(useTargetName, undefined, { locale: "de" });
    view = de;
    expect(de.current()("3x4")).toEqual({ name: "Tablet", ratio: "3:4" });
    expect(de.current()("scroll")).toEqual({
      name: "Smartphone",
      ratio: "Scroll-Ansicht",
    });
  });
});

describe("the format tabs", () => {
  it("the primary is first and Phone last", async () => {
    const portrait = targetStatuses({
      primaryFormat: "9x16",
      slides: [],
      warnings: [],
    });
    await mount(portrait);
    expect(
      document.querySelector('[role="tablist"]')?.getAttribute("aria-label"),
    ).toBe("Screen formats");
    expect(tabs().map(nameOf)).toEqual([
      "Portrait 9:16, Primary",
      "TV 16:9, Auto",
      "Ultra-wide 21:9, Auto",
      "Classic 4:3, Auto",
      "Tablet 3:4, Auto",
      "Phone, Scroll view",
    ]);
    expect(tabs().map((tab) => tab.getAttribute("aria-selected"))).toEqual([
      "true",
      "false",
      "false",
      "false",
      "false",
      "false",
    ]);
    // Each controls the picture; the picture is labelled by it.
    expect(tabs()[0]!.id).toBe("stage-tab-9x16");
    expect(tabs()[0]!.getAttribute("aria-controls")).toBe("stage");
    // No aria-label: what a tab shows is how its name begins.
    expect(tabs().some((tab) => tab.hasAttribute("aria-label"))).toBe(false);
  });

  it('"2 to review" is a count with words in the name', async () => {
    await mount(marked);
    const tablet = tabNamed("Tablet 3:4");
    expect(nameOf(tablet)).toBe("Tablet 3:4, Custom, to review: 2");
    expect(
      tablet.querySelector('[data-slot="tabs-trigger-count"]')?.textContent,
    ).toBe("2");
    // Readability warnings are the tab's problem mark, and words.
    const portrait = tabNamed("Portrait 9:16");
    expect(nameOf(portrait)).toMatch(/, needs attention$/);
    expect(
      portrait.querySelector('[data-slot="tabs-trigger-problem"]'),
    ).not.toBeNull();
    expect(
      tablet.querySelector('[data-slot="tabs-trigger-problem"]'),
    ).toBeNull();
  });

  it("a screens marker names its screens", async () => {
    await mount(marked);
    const portrait = tabNamed("Portrait 9:16");
    expect(nameOf(portrait)).toBe(
      "Portrait 9:16, Auto, 2 screens use this format, needs attention",
    );
    // What shows: a screen icon and the figure.
    const marker = portrait.querySelector<HTMLElement>(
      '[data-slot="format-screens"]',
    )!;
    expect(marker.querySelector("svg")).not.toBeNull();
    expect(
      [...marker.childNodes]
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent)
        .join(""),
    ).toBe("2");
    expect(
      tabNamed("TV 16:9").querySelector('[data-slot="format-screens"]'),
    ).toBeNull();
  });

  it("names each tab in German", async () => {
    await mount(marked, { locale: "de" });
    expect(tabs().map(nameOf)).toEqual([
      "TV 16:9, Primär",
      "Hochformat 9:16, Automatisch, 2 Bildschirme nutzen dieses Format, braucht Aufmerksamkeit",
      "Ultrabreit 21:9, Automatisch",
      "Klassisch 4:3, Automatisch",
      "Tablet 3:4, Angepasst, zu prüfen: 2",
      "Smartphone, Scroll-Ansicht",
    ]);
    expect(document.body.textContent).toContain("Alle Formate");
  });

  it("the arrows, Home and End select and focus the tab they lead to", async () => {
    const selected: PreviewTarget[] = [];
    await mount(plain, { onSelect: (target) => selected.push(target) });
    tabs()[0]!.focus();
    await press("ArrowLeft");
    expect(selected).toEqual(["scroll"]);
    expect(document.activeElement).toBe(tabs()[5]);
    // The selection is the caller's (still 16:9 here): Home leads to it.
    await press("Home");
    expect(document.activeElement).toBe(tabs()[0]);
    expect(selected).toEqual(["scroll"]);
    await press("End");
    expect(selected).toEqual(["scroll", "scroll"]);
    expect(document.activeElement).toBe(tabs()[5]);
    await press("ArrowRight");
    expect(document.activeElement).toBe(tabs()[0]);
    await press("ArrowRight");
    expect(selected).toEqual(["scroll", "scroll", "9x16"]);
    await press("Tab");
    expect(selected).toHaveLength(3);
  });

  it("below 1,020 px all formats is its icon, so the head keeps one row", async () => {
    await mount(plain, { overview: true });
    const icon = [...document.querySelectorAll<HTMLElement>("button")].find(
      (button) =>
        button.getAttribute("aria-label") === studioEn.studio.stage.allFormats,
    )!;
    expect(icon.getAttribute("aria-pressed")).toBe("true");
    // Each form shows on one side of the breakpoint only.
    expect(icon.closest("span")!.className).toContain("narrow:hidden");
    expect(allFormats().closest("span")!.className).toContain(
      "max-narrow:hidden",
    );
    // The tabs take the rest of the row, never a row of their own.
    const tabsRoot = document.querySelector('[data-slot="tabs"]')!;
    expect(tabsRoot.className).not.toContain("basis-full");
  });

  it("all formats: a pressed toggle, and no tab selected", async () => {
    const toggled: boolean[] = [];
    await mount(plain, {
      overview: true,
      onOverview: (on) => toggled.push(on),
    });
    expect(allFormats().getAttribute("aria-pressed")).toBe("true");
    expect(
      tabs().filter((tab) => tab.getAttribute("aria-selected") === "true"),
    ).toHaveLength(0);
    allFormats().click();
    await settle();
    expect(toggled).toEqual([false]);
  });

  it("all formats stays on while the focus moves through the tabs; a press opens a format", async () => {
    // Tab into the tabs from before them, Shift+Tab back from "All
    // formats": the focus lands on a tab and selects nothing.
    const selected: PreviewTarget[] = [];
    await mount(plain, {
      overview: true,
      onSelect: (target) => selected.push(target),
    });
    const roving = tabs().find((tab) => tab.tabIndex === 0)!;
    await keyboardFocus(roving);
    await keyboardFocus(allFormats());
    await keyboardFocus(roving);
    expect(selected).toEqual([]);
    // The arrows only move the focus while all formats show.
    await press("ArrowRight");
    expect(document.activeElement).not.toBe(roving);
    expect(selected).toEqual([]);
    // Enter and Space press the focused tab (a native button: a click;
    // the browser journey presses the keys).
    (document.activeElement as HTMLElement).click();
    await settle();
    expect(selected).toEqual(["9x16"]);
  });
});

describe("the page tabs' keys (the preview's)", () => {
  it("move with the arrows, wrapping, and Home and End", () => {
    expect(tabKeyTarget("ArrowRight", 0, 6)).toBe(1);
    expect(tabKeyTarget("ArrowDown", 5, 6)).toBe(0);
    expect(tabKeyTarget("ArrowLeft", 0, 6)).toBe(5);
    expect(tabKeyTarget("ArrowUp", 3, 6)).toBe(2);
    expect(tabKeyTarget("Home", 3, 6)).toBe(0);
    expect(tabKeyTarget("End", 1, 6)).toBe(5);
    expect(tabKeyTarget("Enter", 1, 6)).toBeNull();
  });
});

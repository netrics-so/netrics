// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DashboardWidget } from "@netrics/contracts";
import { BUILTIN_THEMES, type FormatWarningItem } from "@netrics/domain";

import { mountI18n } from "@/lib/i18n/test-render";
import type { StudioDocument } from "@/lib/studio-document";
import { initialFormatView, targetStatuses } from "@/lib/studio-formats";
import type { StudioEnv } from "@/lib/studio-widgets";

import { click, stubLayout } from "../rail/test-dom";
import { FormatOverview } from "./format-overview";

// "All formats" (ADR 0017 section 10; web UI redesign, stage 5, Task 12;
// spec "The picture", view 4): one card per target in a CardGrid, each a
// button that opens it, named with its state and marks.

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const card: DashboardWidget = {
  type: "text",
  id: ID(100),
  x: 0,
  y: 0,
  w: 3,
  h: 2,
  title: null,
  text: "Hello",
  options: { size: "body", align: "start" },
};

const document_: StudioDocument = {
  name: "Overview",
  projectId: null,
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
  slides: [
    {
      id: ID(1),
      name: "Sales",
      durationSeconds: null,
      enabled: true,
      background: null,
      logoImageId: null,
      scope: {},
      widgets: [card],
    },
  ],
};

const env: StudioEnv = {
  workspaceId: ID(3),
  timeZone: "Europe/Berlin",
  fontScale: 1,
  showHeader: true,
  metrics: new Map(),
  connections: {},
  images: new Map(),
};

const warnings: FormatWarningItem[] = [
  {
    format: "21x9",
    code: "text_cut",
    severity: "attention",
    widgetId: ID(100),
    pages: null,
    rows: null,
  },
  {
    format: "4x3",
    code: "widget_to_review",
    severity: "attention",
    widgetId: ID(100),
    pages: null,
    rows: null,
  },
];

const statuses = targetStatuses({
  primaryFormat: "16x9",
  slides: [{ layouts: [{ format: "4x3", pages: 1, placements: [] }] }],
  warnings,
  screens: new Map([["9x16", 2]]),
});

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => stubLayout());
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

async function mount(locale: "en" | "de" = "en") {
  const open = vi.fn();
  ({ unmount } = await mountI18n(
    <FormatOverview
      context={{
        document: document_,
        primaryFormat: "16x9",
        layouts: new Map(),
        tokens: BUILTIN_THEMES.netrics_dark.tokens,
        env,
      }}
      view={{ ...initialFormatView("16x9"), overview: true }}
      statuses={statuses}
      slideId={ID(1)}
      panelId="stage"
      onOpen={open}
    />,
    locale,
  ));
  return open;
}

describe("FormatOverview", () => {
  it("one card per target, each a button that opens it, with its state and marks in the name", async () => {
    const open = await mount();
    const list = document.querySelector('ul[aria-label="All formats"]')!;
    expect(list).not.toBeNull();
    const cards = [...list.querySelectorAll(":scope > li")];
    expect(cards).toHaveLength(6);
    // One control per card: its button.
    for (const entry of cards)
      expect(entry.querySelectorAll("button, a, [tabindex]")).toHaveLength(1);
    const buttons = cards.map((entry) => entry.querySelector("button")!);
    expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual([
      "TV 16:9, Primary",
      "Portrait 9:16, Auto, 2 screens use this format",
      "Ultra-wide 21:9, Auto, needs attention",
      "Classic 4:3, Custom, 1 to review",
      "Tablet 3:4, Auto",
      "Phone, Scroll view",
    ]);
    // Each visible title begins its name.
    for (const button of buttons)
      expect(button.getAttribute("aria-label")).toMatch(
        new RegExp(
          `^${button.textContent!.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`,
        ),
      );
    await click(buttons[1]!);
    expect(open).toHaveBeenCalledWith("9x16");
    await click(buttons[5]!);
    expect(open).toHaveBeenLastCalledWith("scroll");
    // Each shows its device's screen, a picture only.
    expect(list.querySelectorAll(".device-screen")).toHaveLength(6);
    expect(list.querySelector('[data-device="tv-portrait"]')).not.toBeNull();
    // The pictures are out of the tab order and hidden from assistive
    // technology: the card's button names them.
    for (const figure of list.querySelectorAll("figure")) {
      expect(figure.closest("[inert]")).not.toBeNull();
      expect(figure.closest('[aria-hidden="true"]')).not.toBeNull();
    }
  });

  it("speaks German", async () => {
    await mount("de");
    const list = document.querySelector('ul[aria-label="Alle Formate"]')!;
    expect(
      [...list.querySelectorAll("button")].map((button) =>
        button.getAttribute("aria-label"),
      )[1],
    ).toMatch(/^Hochformat 9:16, Automatisch, 2 /);
  });
});

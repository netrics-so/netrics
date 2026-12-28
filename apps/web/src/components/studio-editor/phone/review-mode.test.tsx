// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { commonEn } from "@/messages/common/en";
import { studioDe } from "@/messages/studio/de";
import { studioEn } from "@/messages/studio/en";

import {
  ID,
  allByRole,
  byRole,
  click,
  inspector,
  mountStudio,
  settle,
  stubStudioBrowser,
  testDashboard,
  textWidget,
  type,
} from "../inspector/test-studio";
import { mountI18n } from "@/lib/i18n/test-render";
import { setIncoming, useIncoming } from "../context/use-pointer-store";
import { slideDurationId } from "../inspector/slide-tab";

/*
 * The phone's review mode (spec "Phone, below 720 px: review mode"; web
 * UI redesign, stage 5): only a slide's settings and its
 * widgets' titles can change; nothing adds, removes, reorders or lays
 * out. Crossing into review mode and back (a phone turned, a window made
 * lower than 540 px) keeps the draft, the history and the unfinished
 * texts (Review Focus 1).
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/workspaces/w/dashboards/d/studio",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

const t = studioEn.studio;
const common = commonEn.common;

/**
 * A window whose size the test sets: `matchMedia` answers min-width and
 * min-height queries by it and tells its listeners when it changes.
 */
function stubWindow(width: number, height: number) {
  const size = { width, height };
  const lists = new Set<{ query: string; listeners: Set<() => void> }>();
  const matches = (query: string) =>
    [...query.matchAll(/min-(width|height): (\d+)px/g)].every(
      ([, side, px]) => size[side as "width" | "height"] >= Number(px),
    );
  vi.stubGlobal("matchMedia", (query: string) => {
    const list = { query, listeners: new Set<() => void>() };
    lists.add(list);
    return {
      get matches() {
        return matches(query);
      },
      media: query,
      addEventListener: (_: string, listener: () => void) =>
        list.listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) =>
        list.listeners.delete(listener),
    };
  });
  return async (nextWidth: number, nextHeight: number) => {
    size.width = nextWidth;
    size.height = nextHeight;
    await act(async () => {
      for (const list of lists)
        for (const listener of list.listeners) listener();
    });
    await settle();
  };
}

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  stubStudioBrowser();
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

/** The first slide's Duration field (the ids are per slide). */
const DURATION = `#${slideDurationId(ID(5))}`;

const board = () =>
  testDashboard([
    {
      id: ID(5),
      name: "Sales",
      widgets: [textWidget(10), textWidget(11, { x: 6 })],
    },
    { id: ID(6), name: "Team" },
  ]);

/** The page's note, or null. */
function note(): Element | null {
  return (
    [...document.querySelectorAll("p, div, span")].find(
      (element) => element.textContent === t.review.note,
    ) ?? null
  );
}

describe("review mode", () => {
  it("only slide settings and widget titles are editable; no add, remove, reorder or layout control is in the page", async () => {
    stubWindow(375, 812);
    ({ unmount } = await mountStudio(board()));
    await settle();
    expect(note()).not.toBeNull();
    // The frame is not there: no rail, no canvas, no inspector.
    expect(document.querySelector('[data-testid="studio-rail"]')).toBeNull();
    expect(document.querySelector('[data-testid="studio-stage"]')).toBeNull();
    expect(inspector()).toBeNull();
    expect(allByRole("group", t.canvas.label)).toHaveLength(0);
    for (const name of [
      t.rail.add,
      t.addMenu.add,
      t.inspector.deleteWidget,
      t.rail.menu.replace("{title}", "Sales"),
      t.inspector.slideMenu,
    ])
      expect(allByRole("button", name)).toHaveLength(0);

    // Two slide rows, each with its Edit button; the slide sheet holds the
    // Slide tab's fields and one title per widget, nothing of layout.
    const rows = byRole("list", t.review.slides);
    expect(allByRole("listitem", undefined, rows)).toHaveLength(2);
    await click(byRole("button", "Edit slide 1"));
    const sheet = byRole("dialog", "Slide 1");
    expect(byRole("textbox", t.slideTab.name, sheet)).toBeTruthy();
    expect(sheet.querySelector(DURATION)).not.toBeNull();
    const titles = byRole("group", t.review.widgetTitles, sheet);
    expect(allByRole("textbox", undefined, titles)).toHaveLength(2);
    for (const edge of ["column", "row", "width", "height"])
      expect(
        sheet.querySelector(`[id^="inspector-layout-${edge}-"]`),
      ).toBeNull();
    expect(allByRole("combobox", t.widgetPanel.type, sheet)).toHaveLength(0);
    expect(allByRole("button", t.inspector.deleteWidget, sheet)).toHaveLength(
      0,
    );
  });

  it("the switch to review mode and back keeps the draft, the history and the unfinished-text registry", async () => {
    const resize = stubWindow(1280, 800);
    ({ unmount } = await mountStudio(board()));
    await settle();
    expect(note()).toBeNull();
    // On the laptop: a new slide name (the draft, one step of history)
    // and a duration that is no number (held as unfinished).
    const name = byRole("textbox", t.slideTab.name, inspector());
    await type(name, "Revenue");
    const duration = inspector().querySelector<HTMLInputElement>(DURATION)!;
    await type(duration, "4x");
    expect(duration.value).toBe("4x");

    // A window lower than 540 px: review mode, the same draft.
    await resize(1280, 500);
    expect(note()).not.toBeNull();
    expect(inspector()).toBeNull();
    const chip = byRole("toolbar", t.bar.label);
    expect(chip.textContent).toContain(t.bar.unsaved);
    expect(
      allByRole("listitem", undefined, byRole("list", t.review.slides))[0]!
        .textContent,
    ).toContain("Revenue");
    await click(byRole("button", "Edit slide 1"));
    const sheet = byRole("dialog", "Slide 1");
    expect(sheet.querySelector<HTMLInputElement>(DURATION)!.value).toBe("4x");
    await click(byRole("button", common.done, sheet));

    // Back on the laptop: the editor with the draft, Undo and the text.
    await resize(1280, 800);
    expect(note()).toBeNull();
    expect(
      (byRole("textbox", t.slideTab.name, inspector()) as HTMLInputElement)
        .value,
    ).toBe("Revenue");
    expect(inspector().querySelector<HTMLInputElement>(DURATION)!.value).toBe(
      "4x",
    );
    const undo = byRole("button", t.editor.undo);
    expect(undo.hasAttribute("disabled")).toBe(false);
    await click(undo);
    expect(
      (byRole("textbox", t.slideTab.name, inspector()) as HTMLInputElement)
        .value,
    ).toBe("Sales");
  });
  it("a palette drag cut off by the switch into review mode leaves no outline for the editor shown again", async () => {
    const resize = stubWindow(1280, 800);
    ({ unmount } = await mountStudio(board()));
    await settle();
    // What the canvas's outline reads of the store, in its own tree.
    let outline: unknown = "unread";
    function Reader() {
      outline = useIncoming((incoming) => incoming);
      return null;
    }
    const reader = await mountI18n(<Reader />);
    // A widget dragged from the rail over the canvas, its pointer still down.
    await act(async () => {
      setIncoming({
        placement: { x: 0, y: 0, w: 4, h: 2 },
        blocked: false,
        label: "Column 1",
      });
    });
    expect(outline).not.toBeNull();
    // The window turns low: review mode takes the rail and its drag away.
    await resize(1280, 500);
    expect(note()).not.toBeNull();
    expect(outline).toBeNull();
    await reader.unmount();
  });

  it("the focus does not vanish at the switch: the same field in the new tree, else its heading", async () => {
    const resize = stubWindow(1280, 800);
    ({ unmount } = await mountStudio(board()));
    await settle();
    // A field of the editor's inspector has the focus; the window turns
    // narrow: review mode has no such field, its heading takes the focus.
    const name = byRole("textbox", t.slideTab.name, inspector());
    name.focus();
    await resize(375, 812);
    expect(note()).not.toBeNull();
    const heading = document.querySelector("h1");
    expect(document.activeElement).toBe(heading);
    expect(heading?.closest('[data-slot="studio-review"]')).not.toBeNull();

    // The slide sheet open, its duration focused; the window widens: the
    // inspector's duration field (the same id) takes the focus.
    await click(byRole("button", "Edit slide 1"));
    const sheet = byRole("dialog", "Slide 1");
    sheet.querySelector<HTMLInputElement>(DURATION)!.focus();
    await resize(1280, 800);
    expect(note()).toBeNull();
    const duration = inspector().querySelector(DURATION);
    expect(duration).not.toBeNull();
    expect(document.activeElement).toBe(duration);
  });

  it("a window made low while a field has the focus keeps the editor until the focus leaves; narrow is at once", async () => {
    const resize = stubWindow(1280, 800);
    ({ unmount } = await mountStudio(board()));
    await settle();
    const name = byRole("textbox", t.slideTab.name, inspector());
    name.focus();
    await resize(1280, 500);
    // Typing goes on in the editor.
    expect(note()).toBeNull();
    expect(document.activeElement).toBe(name);
    // The focus leaves the field: now review mode.
    await act(async () => name.blur());
    await settle(10);
    expect(note()).not.toBeNull();
    // Back to a tall window, then narrow while typing: at once.
    await resize(1280, 800);
    const again = byRole("textbox", t.slideTab.name, inspector());
    again.focus();
    await resize(375, 812);
    expect(note()).not.toBeNull();
  });
  it("a field the focus left for a blank spot is not given the focus back at a later switch", async () => {
    const resize = stubWindow(1280, 800);
    ({ unmount } = await mountStudio(board()));
    await settle();
    const name = byRole("textbox", t.slideTab.name, inspector());
    name.focus();
    // A press on nothing: the field still in the page loses the focus.
    await act(async () => name.blur());
    await settle(10);
    expect(document.activeElement).toBe(document.body);
    await resize(375, 812);
    expect(note()).not.toBeNull();
    expect(document.activeElement).toBe(document.body);
  });

  describe("its slide rows", () => {
    /** The row buttons of the list, in order (not the Edit buttons). */
    const rows = (list: string) =>
      allByRole("listitem", undefined, byRole("list", list)).map((item) =>
        item.querySelector("button")!,
      );
    const reviewBoard = () =>
      testDashboard([
        { id: ID(5), name: "Sales", widgets: [textWidget(10)] },
        { id: ID(6), name: "Team", enabled: false, durationSeconds: 30 },
      ]);

    it("each row is named by the words it shows, in their order, then its place (en)", async () => {
      stubWindow(375, 812);
      ({ unmount } = await mountStudio(reviewBoard()));
      await settle();
      const [first, second] = rows(t.review.slides);
      expect(first!.getAttribute("aria-label")).toBe(
        "1 Sales, 20 s, slide 1 of 2",
      );
      expect(second!.getAttribute("aria-label")).toBe(
        "2 Team, 30 s, Hidden, slide 2 of 2",
      );
      // The visible words, in the same order, open the name (WCAG 2.5.3).
      for (const row of [first!, second!]) {
        const shown = [...row.querySelectorAll("span")]
          .filter((span) => span.children.length === 0)
          .map((span) => span.textContent!.trim())
          .filter(Boolean)
          .join(" ");
        expect(shown).not.toBe("");
        const name = row.getAttribute("aria-label")!.replaceAll(",", "");
        expect(name.slice(0, shown.length)).toBe(shown);
      }
    });

    it("each row is named by the words it shows, in their order, then its place (de)", async () => {
      stubWindow(375, 812);
      ({ unmount } = await mountStudio(reviewBoard(), undefined, "de"));
      await settle();
      const [first, second] = rows(studioDe.studio.review.slides);
      expect(first!.getAttribute("aria-label")).toBe(
        "1 Sales, 20 s, Folie 1 von 2",
      );
      expect(second!.getAttribute("aria-label")).toBe(
        "2 Team, 30 s, Ausgeblendet, Folie 2 von 2",
      );
    });

    it("only the selected slide's row is current, and pressing another row selects it", async () => {
      stubWindow(375, 812);
      ({ unmount } = await mountStudio(reviewBoard()));
      await settle();
      let [first, second] = rows(t.review.slides);
      expect(first!.getAttribute("aria-current")).toBe("true");
      expect(second!.hasAttribute("aria-current")).toBe(false);
      await click(second!);
      [first, second] = rows(t.review.slides);
      expect(second!.getAttribute("aria-current")).toBe("true");
      expect(first!.hasAttribute("aria-current")).toBe(false);
    });

    it("a row is a native button (Enter and Space press it), and its Edit button follows it, outside it, in the tab order", async () => {
      stubWindow(375, 812);
      ({ unmount } = await mountStudio(reviewBoard()));
      await settle();
      const items = allByRole(
        "listitem",
        undefined,
        byRole("list", t.review.slides),
      );
      const order = items.flatMap((item) =>
        [...item.querySelectorAll("button")].map(
          (button) =>
            button.getAttribute("aria-label") ?? button.textContent ?? "",
        ),
      );
      expect(order).toEqual([
        "1 Sales, 20 s, slide 1 of 2",
        "Edit slide 1",
        "2 Team, 30 s, Hidden, slide 2 of 2",
        "Edit slide 2",
      ]);
      for (const item of items) {
        const [row, edit] = [...item.querySelectorAll("button")];
        expect(row!.getAttribute("type")).toBe("button");
        expect(row!.tabIndex).toBe(0);
        expect(row!.contains(edit!)).toBe(false);
        expect(edit!.tabIndex).toBe(0);
      }
    });
  });
});

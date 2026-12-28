// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DashboardWidget } from "@netrics/contracts";

import { autoAsCustom, toSlideLayout } from "@/lib/studio-layouts";
import { studioEn } from "@/messages/studio/en";

import { slideTargetId, widgetTargetId } from "../shared/studio-targets";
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
} from "./test-studio";

/*
 * A problem's link makes its target visible before the list focuses it:
 * a collapsed inspector or rail shows
 * again, and a preview gives way to the primary format's canvas. In the
 * real Studio at a 1,280 px laptop.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/workspaces/w/dashboards/d/studio",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

const t = studioEn.studio;

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => stubStudioBrowser());
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const region = (slot: string) =>
  document.querySelector<HTMLElement>(`[data-slot="${slot}"]`)!;
const bar = () =>
  document.querySelector<HTMLElement>('[data-testid="studio-bar"]')!;

async function open(widgets: DashboardWidget[]) {
  ({ unmount } = await mountStudio(
    testDashboard([{ id: ID(2), widgets }, { id: ID(3) }]),
  ));
  await click(document.getElementById(widgetTargetId(widgets[0]!.id))!);
}

/** Save from the bar; the banner lists what holds it. */
async function save() {
  await click(byRole("button", t.bar.keys.save, bar()));
  await settle(20);
}

/** The banner's link whose text starts with `start`. */
function link(start: string): HTMLAnchorElement {
  const found = [...document.querySelectorAll<HTMLAnchorElement>("a")].find(
    (entry) => entry.textContent?.startsWith(start),
  );
  if (!found) throw new Error(`no link "${start}"`);
  return found;
}

describe("a problem's link shows its target", () => {
  it("a widget's problem from a preview: the primary format's canvas, the widget focused", async () => {
    // Two widgets on the same cells: "… overlaps another widget."
    await open([textWidget(11), textWidget(12)]);
    await type(byRole("textbox", t.widgetPanel.title, inspector()), "Sales");
    const portrait = allByRole("tab").find((entry) =>
      entry.textContent?.includes("9:16"),
    )!;
    await click(portrait);
    expect(document.getElementById(widgetTargetId(ID(11)))).toBeNull();
    await save();
    await click(link("Slide 1: Sales (text) overlaps"));
    await settle(50);
    expect(document.activeElement).toBe(
      document.getElementById(widgetTargetId(ID(11))),
    );
  });

  it("an unfinished field in a collapsed inspector: the inspector shows, the field focused", async () => {
    await open([textWidget(11)]);
    await click(byRole("tab", t.inspector.layout, inspector()));
    await type(byRole("spinbutton", t.inspector.column, inspector()), "");
    await click(byRole("button", t.bar.hideInspector, bar()));
    expect(region("stage-frame-inspector").dataset.collapsed).toBe("true");
    await save();
    await click(link("Finish or clear"));
    await settle(50);
    expect(region("stage-frame-inspector").dataset.collapsed).toBeUndefined();
    expect(document.activeElement).toBe(
      byRole("spinbutton", t.inspector.column, inspector()),
    );
  });

  it("a slide's problem with the rail collapsed: the rail shows, the slide's row focused", async () => {
    await open([textWidget(11)]);
    // The slide's settings: its Duration takes "3", out of range.
    // A plain click (the row's drag handle needs pointer capture).
    await act(async () =>
      document.getElementById(slideTargetId(ID(2)))!.click(),
    );
    await settle(20);
    await type(byRole("spinbutton", t.slideTab.duration, inspector()), "3");
    await click(byRole("button", t.bar.hideSlides, bar()));
    expect(region("stage-frame-rail").dataset.collapsed).toBe("true");
    await save();
    await click(link("Slide 1: the duration"));
    await settle(50);
    expect(region("stage-frame-rail").dataset.collapsed).toBeUndefined();
    expect(document.activeElement).toBe(
      document.getElementById(slideTargetId(ID(2))),
    );
  });

  it("Make primary's blocker with the rail collapsed: the rail shows, the slide's row focused", async () => {
    const widgets = [textWidget(11), textWidget(12, { x: 6 })];
    // A custom 9:16 layout, so its canvas can be edited.
    ({ unmount } = await mountStudio(
      testDashboard([
        {
          id: ID(2),
          widgets,
          layouts: [
            toSlideLayout("9x16", autoAsCustom({ widgets }, "16x9", "9x16")),
          ],
        },
        { id: ID(3) },
      ]),
    ));
    const portrait = allByRole("tab").find((entry) =>
      entry.textContent?.includes("9:16"),
    )!;
    await click(portrait);
    // Hidden in 9:16: the slide keeps 9:16 from being the primary format.
    const widget = document.getElementById(widgetTargetId(ID(11)))!;
    widget.focus();
    await act(async () => {
      widget.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Backspace",
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    await settle(20);
    await click(byRole("button", t.bar.hideSlides, bar()));
    expect(region("stage-frame-rail").dataset.collapsed).toBe("true");
    await click(link("Slide 1 hides widgets"));
    await settle(50);
    expect(region("stage-frame-rail").dataset.collapsed).toBeUndefined();
    expect(document.activeElement).toBe(
      document.getElementById(slideTargetId(ID(2))),
    );
  });
});

/** The inspector's tab whose text starts with `start` (a mark may follow). */
function inspectorTab(start: string): HTMLElement {
  const found = allByRole("tab", undefined, inspector()).find((entry) =>
    entry.textContent?.startsWith(start),
  );
  if (!found) throw new Error(`no tab "${start}"`);
  return found;
}

/** The banner's first link whose text holds `part`. */
function linkWith(part: string): HTMLAnchorElement {
  const found = [...document.querySelectorAll<HTMLAnchorElement>("a")].find(
    (entry) => entry.textContent?.includes(part),
  );
  if (!found) throw new Error(`no link with "${part}"`);
  return found;
}

describe("a link finds its own field and tab", () => {
  it("two widgets each holding a Column text: each item leads to its own widget's field", async () => {
    await open([textWidget(11), textWidget(12, { x: 6 })]);
    await click(byRole("tab", t.inspector.layout, inspector()));
    await type(byRole("spinbutton", t.inspector.column, inspector()), "2x");
    await click(document.getElementById(widgetTargetId(ID(12)))!);
    await type(byRole("spinbutton", t.inspector.column, inspector()), "3x");
    // Back on the slide: neither field is on the page.
    await click(document.getElementById(widgetTargetId(ID(11)))!);
    await save();
    const items = () =>
      [...document.querySelectorAll<HTMLAnchorElement>("a")].filter((entry) =>
        entry.textContent?.startsWith("Finish or clear"),
      );
    expect(items()).toHaveLength(2);
    await click(items()[1]!);
    await settle(50);
    expect((document.activeElement as HTMLInputElement).value).toBe("3x");
    await click(items()[0]!);
    await settle(50);
    expect((document.activeElement as HTMLInputElement).value).toBe("2x");
  });

  it("two slides each holding a Duration text: each item leads to its own slide's field", async () => {
    ({ unmount } = await mountStudio(
      testDashboard([{ id: ID(2) }, { id: ID(3) }]),
    ));
    const showSlide = async (id: string) => {
      await act(async () =>
        document.getElementById(slideTargetId(id))!.click(),
      );
      await settle(20);
    };
    await showSlide(ID(2));
    await type(byRole("spinbutton", t.slideTab.duration, inspector()), "1,");
    await showSlide(ID(3));
    await type(byRole("spinbutton", t.slideTab.duration, inspector()), "2,");
    await save();
    const items = () =>
      [...document.querySelectorAll<HTMLAnchorElement>("a")].filter((entry) =>
        entry.textContent?.startsWith("Finish or clear"),
      );
    expect(items()).toHaveLength(2);
    await click(items()[0]!);
    await settle(50);
    expect((document.activeElement as HTMLInputElement).value).toBe("1,");
    await click(items()[1]!);
    await settle(50);
    expect((document.activeElement as HTMLInputElement).value).toBe("2,");
  });

  it("a widget's layout problem leads to its Layout tab, which is the one marked", async () => {
    // Two widgets on the same cells: "… overlaps another widget."
    await open([textWidget(11), textWidget(12)]);
    // A text widget's first tab is its Content.
    const tab = inspectorTab;
    expect(tab(t.inspector.content).getAttribute("aria-selected")).toBe("true");
    expect(tab(t.inspector.layout).textContent).toContain(
      t.inspector.tabProblem,
    );
    expect(tab(t.inspector.content).textContent).not.toContain(
      t.inspector.tabProblem,
    );
    await save();
    await click(linkWith("overlaps another widget"));
    await settle(50);
    expect(tab(t.inspector.layout).getAttribute("aria-selected")).toBe("true");
  });

  it("a widget's content problem still leads to its Data tab", async () => {
    await open([textWidget(11, { text: "" } as Partial<DashboardWidget>)]);
    await click(byRole("tab", t.inspector.layout, inspector()));
    await save();
    await click(linkWith(t.document.problems.textEmpty));
    await settle(50);
    expect(
      inspectorTab(t.inspector.content).getAttribute("aria-selected"),
    ).toBe("true");
  });
});

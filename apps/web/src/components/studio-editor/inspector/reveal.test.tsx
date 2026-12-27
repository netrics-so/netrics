// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DashboardWidget } from "@netrics/contracts";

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
 * A problem's link makes its target visible before the list focuses it
 * (final review of stage 5, A-I3): a collapsed inspector or rail shows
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

describe("a problem's link shows its target (A-I3)", () => {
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
});

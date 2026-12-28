// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { commonEn } from "@/messages/common/en";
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
import { layoutFieldId } from "@/lib/studio-layout-edges";

/*
 * Save is never blocked on a phone without a way out (web UI redesign,
 * stage 5): a text held in a field review mode
 * does not have (here a widget's Layout field) is named with where it is
 * and that a larger screen finishes it, and "Discard this text" drops
 * just that text; Save then goes through with the other edits.
 */

const api = vi.hoisted(() => ({ saveDashboard: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  ...api,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/workspaces/w/dashboards/d/studio",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

const t = studioEn.studio;
const common = commonEn.common;

/** A window the test resizes (min-width and min-height queries). */
function stubWindow(width: number, height: number) {
  const size = { width, height };
  const listeners = new Set<() => void>();
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return [...query.matchAll(/min-(width|height): (\d+)px/g)].every(
        ([, side, px]) => size[side as "width" | "height"] >= Number(px),
      );
    },
    media: query,
    addEventListener: (_: string, listener: () => void) =>
      listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) =>
      listeners.delete(listener),
  }));
  return async (nextWidth: number, nextHeight: number) => {
    size.width = nextWidth;
    size.height = nextHeight;
    await act(async () => {
      for (const listener of [...listeners]) listener();
    });
    await settle();
  };
}

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  stubStudioBrowser();
  api.saveDashboard.mockReset();
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("a held text review mode cannot reach", () => {
  it("is named with where it is; Discard this text drops it and Save goes through with the other edits", async () => {
    const board = testDashboard([
      { id: ID(5), name: "Sales", widgets: [textWidget(10)] },
    ]);
    api.saveDashboard.mockImplementation(async () => ({
      dashboard: { ...board, version: 2 },
    }));
    const resize = stubWindow(1280, 800);
    ({ unmount } = await mountStudio(board));
    await settle();
    // On the laptop: a new slide name, then a Column that is no number
    // in the selected widget's Layout tab (held, not in the draft).
    await type(byRole("textbox", t.slideTab.name, inspector()), "Revenue");
    await click(byRole("button", /^Text, column 1, row 1/));
    await click(byRole("tab", t.inspector.layout, inspector()));
    const column = inspector().querySelector<HTMLInputElement>(
      `#${layoutFieldId("column", ID(10))}`,
    )!;
    await type(column, "2x");
    (document.activeElement as HTMLElement | null)?.blur();

    // On a phone: Save is refused, the item says what and where.
    await resize(375, 812);
    const bar = byRole("toolbar", t.bar.label);
    await click(byRole("button", common.save, bar));
    expect(api.saveDashboard).not.toHaveBeenCalled();
    const said = t.review.heldWidget
      .replace("{label}", t.inspector.column)
      .replace("{widget}", "Text");
    const item = [...document.querySelectorAll("li")].find((li) =>
      li.textContent?.includes(said),
    );
    expect(item).toBeDefined();

    // Discard this text: only that text goes; Save goes through with the
    // slide's new name.
    // One list: the item is in the refusal's group with the other items,
    // its button named by what it discards.
    expect(item!.closest('[role="group"]')).not.toBeNull();
    const name = t.review.discardTextName.replace(
      "{subject}",
      t.review.heldSubjectWidget
        .replace("{label}", t.inspector.column)
        .replace("{widget}", "Text"),
    );
    await click(byRole("button", name, item));
    expect(allByRole("button", name)).toHaveLength(0);
    await click(byRole("button", common.save, bar));
    expect(api.saveDashboard).toHaveBeenCalledOnce();
    const sent = api.saveDashboard.mock.calls[0]![2] as {
      slides: { name: string | null; widgets: { x: number }[] }[];
    };
    expect(sent.slides[0]!.name).toBe("Revenue");
    expect(sent.slides[0]!.widgets[0]!.x).toBe(0);
  });
});

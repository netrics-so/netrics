// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GuardedFlyout } from "@/components/guarded-flyout";
import { studioEn } from "@/messages/studio/en";

import {
  ID,
  allByRole,
  click,
  inspector,
  mountStudio,
  settle,
  stubStudioBrowser,
  testDashboard,
  type,
} from "../inspector/test-studio";

/*
 * The switch into review mode never unmounts a guarded layer that holds
 * typed work without its discard question (web UI redesign, stage 5, Task
 * 20, fix round 2): while a dirty flyout opened from the editor is open,
 * the editor stays, the typed text with it; once the flyout is clean or
 * closed, the window decides again. The slide inspector's image fields
 * stand in for such a layer here (a goal flyout, say): each opens a
 * guarded flyout with a text field that is dirty once typed in.
 */

vi.mock("../inspector/image-field", () => ({
  ImageField: ({ label }: { label: string }) => {
    const [text, setText] = useState("");
    const [open, setOpen] = useState(true);
    return (
      <GuardedFlyout
        open={open}
        onOpenChange={setOpen}
        title={label}
        closeLabel="Close"
        footer={
          <button type="button" onClick={() => setOpen(false)}>
            {`Done ${label}`}
          </button>
        }
        dirty={text !== ""}
        onDiscardRequest={() => setOpen(false)}
      >
        <input
          aria-label={`Typed in ${label}`}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </GuardedFlyout>
    );
  },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/workspaces/w/dashboards/d/studio",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

const t = studioEn.studio;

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
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

/** Review mode's note, or null. */
const note = () =>
  [...document.querySelectorAll("span")].find(
    (element) => element.textContent === t.review.note,
  ) ?? null;

describe("a guarded layer with typed work at the switch", () => {
  it("holds the editor while it is dirty; the switch comes once it is closed", async () => {
    const resize = stubWindow(1280, 800);
    ({ unmount } = await mountStudio(
      testDashboard([{ id: ID(5), name: "Sales" }]),
    ));
    await settle();
    expect(inspector()).not.toBeNull();
    const background = t.slideTab.background;
    // Both image fields' layers are open; the one on top (Logo's) hides
    // the other from assistive technology: found by its label here.
    const typed = () =>
      document.querySelector<HTMLInputElement>(
        `input[aria-label="Typed in ${background}"]`,
      )!;
    await type(typed(), "half a goal");

    // Narrow: the editor and the typed text stay; nothing was asked.
    await resize(375, 812);
    expect(note()).toBeNull();
    expect(inspector()).not.toBeNull();
    expect(typed().value).toBe("half a goal");
    expect(allByRole("alertdialog")).toHaveLength(0);

    // The layer closed (its own Done): now review mode.
    await click(
      [...document.querySelectorAll("button")].find(
        (button) => button.textContent === `Done ${background}`,
      )!,
    );
    await settle(50);
    expect(note()).not.toBeNull();
    // The focus went where the switch puts it: the new tree's heading
    // (Task 20 m2; Task 17 fix round 3).
    const heading = document.activeElement as HTMLElement;
    expect(heading.tagName).toBe("H1");
    expect(heading.textContent).toContain("Sales");
  });

  it("clean again while its field still has the focus (cleared to retype): no switch until the focus leaves the field (Task 17 fix round 3)", async () => {
    const resize = stubWindow(1280, 800);
    ({ unmount } = await mountStudio(
      testDashboard([{ id: ID(5), name: "Sales" }]),
    ));
    await settle();
    const background = t.slideTab.background;
    const typed = () =>
      document.querySelector<HTMLInputElement>(
        `input[aria-label="Typed in ${background}"]`,
      );
    typed()!.focus();
    await type(typed()!, "half a goal");
    await resize(375, 812);
    expect(note()).toBeNull();
    // Cleared to type it again: the layer is clean, but the person is
    // still in its field: the editor, the layer and the focus stay.
    await type(typed()!, "");
    await settle(50);
    expect(note()).toBeNull();
    expect(typed()).not.toBeNull();
    expect(document.activeElement).toBe(typed());
    // The focus leaves the field: now review mode.
    await act(async () => {
      typed()!.blur();
    });
    await settle(50);
    expect(note()).not.toBeNull();
  });
});

// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Notice } from "@/lib/notify/notice-queue";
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
} from "./test-studio";

/*
 * The slide inspector's head (spec "The slide inspector"; web UI
 * redesign, stage 5, Task 13): "Slide 2", "2 of 3 · 20 s", and its menu:
 * Duplicate, Move up, Move down, Delete (never on the last slide, never
 * asked: the notice offers Undo).
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/workspaces/w/dashboards/d/studio",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

const notices = vi.hoisted(() => [] as Notice[]);
vi.mock("@/lib/notify/notify-provider", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/notify/notify-provider")>()),
  useNotify: () => (notice: Notice) => {
    notices.push(notice);
    return { dismiss() {}, update() {} };
  },
}));

const t = studioEn.studio.inspector;
const rail = studioEn.studio.rail;

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  notices.length = 0;
  stubStudioBrowser();
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

/** The head: the panel's title and its description. */
function head() {
  const group = inspector().querySelector('[role="group"]')!;
  return {
    title: document.getElementById(group.getAttribute("aria-labelledby")!)
      ?.textContent,
    description: document.getElementById(
      group.getAttribute("aria-describedby")!,
    )?.textContent,
  };
}

async function openMenu() {
  // A menu just closed by its item finishes closing first.
  await settle(50);
  // A plain click: a menu trigger opens on press, so the click's own
  // pointer press would open and its release choose.
  const trigger = byRole("button", t.slideMenu, inspector());
  await act(async () => trigger.click());
  await settle();
  return byRole("menu");
}

/** The rail's slides in order, by their names. */
const order = () =>
  allByRole("button", /^\d of \d: /).map(
    (row) => /: ([^,]+),/.exec(row.getAttribute("aria-label")!)?.[1],
  );

describe("the slide inspector", () => {
  it("the menu's Move up and Move down move the slide and are disabled at the ends", async () => {
    ({ unmount } = await mountStudio(
      testDashboard([
        { id: ID(2), name: "First" },
        { id: ID(3), name: "Second" },
        { id: ID(5), name: "Third" },
      ]),
    ));
    expect(head()).toEqual({ title: "Slide 1", description: "1 of 3 · 20 s" });
    let menu = await openMenu();
    const up = byRole("menuitem", t.moveUp, menu);
    expect(up.getAttribute("aria-disabled")).toBe("true");
    // It says why.
    expect(
      document.getElementById(up.getAttribute("aria-describedby")!)
        ?.textContent,
    ).toBe(t.firstSlide);
    await click(up);
    expect(order()).toEqual(["First", "Second", "Third"]);
    menu = byRole("menu");
    await click(byRole("menuitem", t.moveDown, menu));
    expect(order()).toEqual(["Second", "First", "Third"]);
    expect(head()).toEqual({ title: "Slide 2", description: "2 of 3 · 20 s" });
    menu = await openMenu();
    await click(byRole("menuitem", t.moveDown, menu));
    expect(order()).toEqual(["Second", "Third", "First"]);
    menu = await openMenu();
    const down = byRole("menuitem", t.moveDown, menu);
    expect(down.getAttribute("aria-disabled")).toBe("true");
    expect(
      document.getElementById(down.getAttribute("aria-describedby")!)
        ?.textContent,
    ).toBe(t.lastSlide);
    await click(byRole("menuitem", t.moveUp, menu));
    expect(order()).toEqual(["Second", "First", "Third"]);
  });

  it("Delete is disabled with its reason on the last slide", async () => {
    ({ unmount } = await mountStudio(
      testDashboard([
        { id: ID(2), name: "First" },
        { id: ID(3), name: "Second" },
      ]),
    ));
    let menu = await openMenu();
    // Two slides: Delete removes the first at once, with Undo.
    await click(byRole("menuitem", rail.delete, menu));
    expect(order()).toEqual(["Second"]);
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
    expect(notices.map((notice) => notice.title)).toEqual([t.slideDeleted]);
    expect(notices[0]!.action?.label).toBe(studioEn.studio.session.undo);
    // The last slide stays: Delete says why.
    menu = await openMenu();
    const remove = byRole("menuitem", rail.delete, menu);
    expect(remove.getAttribute("aria-disabled")).toBe("true");
    expect(
      document.getElementById(remove.getAttribute("aria-describedby")!)
        ?.textContent,
    ).toBe(rail.keepOne);
    await click(remove);
    expect(order()).toEqual(["Second"]);
  });
});

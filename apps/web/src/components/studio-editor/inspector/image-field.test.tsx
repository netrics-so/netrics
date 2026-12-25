// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { WorkspaceImage } from "@netrics/contracts";

import { studioEn } from "@/messages/studio/en";

import {
  ID,
  allByRole,
  byRole,
  click,
  inspector,
  mountStudio,
  stubStudioBrowser,
  testDashboard,
  testLoad,
} from "./test-studio";

/*
 * An image setting (spec "Layers", "Choose image"; web UI redesign, stage
 * 5, Task 13; Review Focus 5): a stored id the library no longer holds is
 * shown as unavailable, never blank and never silently replaced, and can
 * be removed; the library's tiles say which one is chosen and which are
 * in use.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/workspaces/w/dashboards/d/studio",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

const t = studioEn.studio.images;
const slideTab = studioEn.studio.slideTab;

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => stubStudioBrowser());
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const LOGO = {
  id: ID(50),
  name: "Logo.png",
  contentType: "image/png",
  width: 64,
  height: 64,
  bytes: 100,
  createdAt: "2026-10-01T00:00:00.000Z",
} as WorkspaceImage;

describe("an image field", () => {
  it("an image id missing from the library shows as unavailable with Remove", async () => {
    ({ unmount } = await mountStudio(
      testDashboard([
        // Deleted from the library elsewhere: the slide still names it.
        { id: ID(2), background: { imageId: ID(77), dim: 40 } },
      ]),
      testLoad({ images: [LOGO] }),
    ));
    const background = byRole("group", slideTab.background, inspector());
    expect(background.textContent).toContain(t.unavailable);
    expect(background.textContent).toContain(t.unavailableHelp);
    // Still stored: its dim is still offered.
    expect(allByRole("slider", undefined, inspector())).toHaveLength(1);
    await click(byRole("button", t.remove, background));
    const after = byRole("group", slideTab.background, inspector());
    expect(after.textContent).toContain(t.none);
    expect(after.textContent).not.toContain(t.unavailable);
    expect(allByRole("slider", undefined, inspector())).toHaveLength(0);
  });

  it("the flyout marks the chosen tile and refuses to delete one in use", async () => {
    ({ unmount } = await mountStudio(
      testDashboard([{ id: ID(2), background: { imageId: LOGO.id, dim: 40 } }]),
      testLoad({ images: [LOGO] }),
    ));
    const background = byRole("group", slideTab.background, inspector());
    await click(byRole("button", t.change, background));
    const flyout = byRole("dialog", t.chooseTitle);
    expect(
      byRole("button", "Use Logo.png", flyout).getAttribute("aria-pressed"),
    ).toBe("true");
    const remove = byRole("button", "Delete image Logo.png", flyout);
    expect(remove.getAttribute("aria-disabled")).toBe("true");
    expect(
      document.getElementById(
        remove.getAttribute("aria-describedby")!.split(" ").at(-1)!,
      )?.textContent,
    ).toContain(t.usedOnDashboard);
  });
});

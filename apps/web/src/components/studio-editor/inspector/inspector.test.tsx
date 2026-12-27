// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DashboardWidget, WorkspaceImage } from "@netrics/contracts";

import type { Notice } from "@/lib/notify/notice-queue";
import { commonEn } from "@/messages/common/en";
import { studioEn } from "@/messages/studio/en";

import { deferred } from "../test-hook";
import { widgetTargetId } from "../shared/studio-targets";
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
  testLoad,
  textWidget,
  type,
} from "./test-studio";

/*
 * The inspector region (spec "The inspector"; web UI redesign, stage 5,
 * Task 13), in the real Studio: it switches on the selection, keeps a
 * widget's tab within its family, and drops a late answer for a widget
 * that was deleted and restored meanwhile (Review Focus 3).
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

const uploads = vi.hoisted(() => ({
  next: null as null | Promise<{ image: unknown }>,
}));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  uploadImage: () => uploads.next,
  listResourceIcons: () => Promise.resolve({ resources: [] }),
}));

const t = studioEn.studio.inspector;
/** The inspector's open tab. */
const openTab = () =>
  inspector().querySelector<HTMLElement>(
    '[role="tabpanel"]:not([hidden]):not([data-hidden])',
  )!;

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

const image = (n: number, name: string) =>
  ({
    id: ID(n),
    name,
    contentType: "image/png",
    width: 64,
    height: 64,
    bytes: 100,
    createdAt: "2026-10-01T00:00:00.000Z",
  }) as WorkspaceImage;
const LOGO = image(50, "Logo.png");
const PHOTO = image(51, "Photo.png");

const imageWidget = {
  type: "image",
  id: ID(11),
  x: 0,
  y: 0,
  w: 3,
  h: 3,
  title: null,
  imageId: LOGO.id,
  options: { fit: "contain", align: "center" },
} as DashboardWidget;

const select = (id: string) =>
  click(document.getElementById(widgetTargetId(id))!);
const selected = (name: RegExp) =>
  allByRole("tab", undefined, inspector())
    .find((tab) => name.test(tab.textContent ?? ""))
    ?.getAttribute("aria-selected");

describe("the inspector region", () => {
  it("shows the slide inspector with nothing selected and the widget inspector for a widget", async () => {
    ({ unmount } = await mountStudio(
      testDashboard([{ id: ID(2), widgets: [textWidget(11)] }]),
    ));
    const slideTabs = byRole("tablist", t.slideTabsLabel, inspector());
    expect(
      allByRole("tab", undefined, slideTabs).map((tab) => tab.textContent),
    ).toEqual([t.slide, t.filters, t.dashboard]);
    await select(ID(11));
    expect(allByRole("tablist", t.slideTabsLabel, inspector())).toHaveLength(0);
    expect(
      allByRole(
        "tab",
        undefined,
        byRole("tablist", t.tabsLabel, inspector()),
      ).map((tab) => tab.textContent),
    ).toEqual([t.content, t.style, t.layout]);
  });

  it("keeps the tab for a widget of the same family and resets it for another", async () => {
    ({ unmount } = await mountStudio(
      testDashboard([
        {
          id: ID(2),
          widgets: [
            textWidget(11),
            textWidget(12, { y: 2 }),
            { ...imageWidget, id: ID(13), x: 6 } as DashboardWidget,
          ],
        },
      ]),
      testLoad({ images: [LOGO] }),
    ));
    await select(ID(11));
    await click(byRole("tab", t.layout, inspector()));
    await select(ID(12));
    expect(selected(/^Layout/)).toBe("true");
    await select(ID(13));
    expect(selected(/^Content/)).toBe("true");
    expect(selected(/^Layout/)).toBe("false");
  });

  it("a widget deleted while its upload runs, then restored by Undo: the upload is not applied and pending.count returns to 0", async () => {
    const answer = deferred<{ image: unknown }>();
    uploads.next = answer.promise;
    ({ unmount } = await mountStudio(
      testDashboard([{ id: ID(2), widgets: [imageWidget] }]),
      testLoad({ images: [LOGO, PHOTO] }),
    ));
    const bar = document.querySelector('[data-testid="studio-bar"]')!;
    const checking = () =>
      bar.textContent?.includes(studioEn.studio.bar.checking) ?? false;
    await select(ID(11));
    // The Image field's Choose image uploads a file (Task 17).
    await click(byRole("tab", /^Content/, inspector()));
    const field = byRole(
      "group",
      studioEn.studio.fields.image.image,
      openTab(),
    );
    await click(byRole("button", studioEn.studio.images.change, field));
    const file = document.querySelector<HTMLInputElement>(
      '[role="dialog"] input[type="file"]',
    )!;
    Object.defineProperty(file, "files", {
      configurable: true,
      value: [new File(["x"], "photo.png", { type: "image/png" })],
    });
    await act(async () => {
      file.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await settle();
    expect(checking()).toBe(true);
    // Deleted while it runs (the inspector is behind the flyout: pressed
    // as it is, the race this stands for), then restored by the notice's
    // Undo.
    const remove = [
      ...inspector().querySelectorAll<HTMLButtonElement>("button"),
    ].find((button) => button.textContent?.trim() === t.deleteWidget)!;
    await click(remove);
    expect(document.getElementById(widgetTargetId(ID(11)))).toBeNull();
    await act(async () => notices[0]!.action!.onAction());
    await settle();
    expect(document.getElementById(widgetTargetId(ID(11)))).not.toBeNull();
    // Save no longer waits for it…
    expect(checking()).toBe(false);
    // …and its answer is not applied to the restored widget.
    await act(async () => answer.resolve({ image: PHOTO }));
    await settle();
    await select(ID(11));
    await click(byRole("tab", /^Content/, inspector()));
    expect(
      byRole("group", studioEn.studio.fields.image.image, openTab())
        .textContent,
    ).toContain("Logo.png");
    expect(checking()).toBe(false);
  });

  it("a banner link to a tab after selecting a widget of another family shows that tab and focuses its field (fix round 1)", async () => {
    ({ unmount } = await mountStudio(
      testDashboard([
        {
          id: ID(2),
          widgets: [
            textWidget(11),
            {
              type: "clock",
              id: ID(12),
              x: 6,
              y: 0,
              w: 2,
              h: 1,
              title: null,
              options: {
                timeZone: null,
                hour12: false,
                showDate: false,
                dateStyle: "short",
                showZone: false,
              },
            } as DashboardWidget,
          ],
        },
      ]),
    ));
    await select(ID(11));
    await click(byRole("tab", t.layout, inspector()));
    await type(byRole("spinbutton", t.column, inspector()), "0");
    // Another family: its first tab shows, and the Studio's tab follows.
    await select(ID(12));
    expect(selected(/^Content/)).toBe("true");
    const bar = document.querySelector<HTMLElement>(
      '[data-testid="studio-bar"]',
    )!;
    await click(byRole("button", commonEn.common.save, bar));
    const item = byRole(
      "link",
      studioEn.studio.session.unfinished.replace("{label}", t.column),
    );
    await click(item);
    await settle(20);
    expect(selected(/^Layout/)).toBe("true");
    expect(document.activeElement).toBe(
      byRole("spinbutton", t.column, inspector()),
    );
  });
});

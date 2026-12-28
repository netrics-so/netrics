// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { WorkspaceImage } from "@netrics/contracts";

import { ApiError } from "@/lib/api";
import type { Notice } from "@/lib/notify/notice-queue";
import { apiErrorsEn } from "@/messages/api-errors/en";
import { commonEn } from "@/messages/common/en";
import { studioEn } from "@/messages/studio/en";

import { answerDialog } from "../test-hook";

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
} from "./test-studio";

/*
 * An image setting (spec "Layers", "Choose image"; web UI redesign, stage
 * 5; Review Focus 5): a stored id the library no longer holds is shown as
 * unavailable, never blank and never silently replaced, and can be
 * removed (with Undo); the library's tiles say which one is chosen and
 * which are in use or could come back with Undo.
 */

const api = vi.hoisted(() => ({ uploadImage: vi.fn(), deleteImage: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  uploadImage: api.uploadImage,
  deleteImage: api.deleteImage,
  listResourceIcons: () => Promise.resolve({ resources: [] }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/workspaces/w/dashboards/d/studio",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

const notices = vi.hoisted(() => [] as Notice[]);
// One function, as the app's provider gives one.
const notify = vi.hoisted(() => (notice: Notice) => {
  notices.push(notice);
  return { dismiss() {}, update() {} };
});
vi.mock("@/lib/notify/notify-provider", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/notify/notify-provider")>()),
  useNotify: () => notify,
}));

const t = studioEn.studio.images;
const slideTab = studioEn.studio.slideTab;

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
      byRole("button", "Logo.png", flyout).getAttribute("aria-pressed"),
    ).toBe("true");
    const remove = byRole("button", "Delete image Logo.png", flyout);
    expect(remove.getAttribute("aria-disabled")).toBe("true");
    expect(
      document.getElementById(
        remove.getAttribute("aria-describedby")!.split(" ").at(-1)!,
      )?.textContent,
    ).toContain(t.usedOnDashboard);
  });

  it("a failed upload says why in Choose image and keeps it open", async () => {
    api.uploadImage.mockRejectedValue(new ApiError(400, "image_invalid"));
    ({ unmount } = await mountStudio(
      testDashboard([{ id: ID(2) }]),
      testLoad({ images: [LOGO] }),
    ));
    const background = byRole("group", slideTab.background, inspector());
    await click(byRole("button", t.change, background));
    const flyout = byRole("dialog", t.chooseTitle);
    const input = flyout.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, "files", {
      configurable: true,
      value: [new File(["x"], "photo.png", { type: "image/png" })],
    });
    await act(async () => {
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await settle(20);
    // Still open, the refusal in the drop field.
    expect(byRole("dialog", t.chooseTitle).textContent).toContain(
      apiErrorsEn.apiErrors.image_invalid,
    );
  });

  it("a deleted tile hands the focus to the tile now at its place, the last one to the drop field", async () => {
    api.deleteImage.mockResolvedValue(undefined);
    const image = (n: number, name: string) =>
      ({ ...LOGO, id: ID(n), name }) as WorkspaceImage;
    ({ unmount } = await mountStudio(
      testDashboard([{ id: ID(2) }]),
      testLoad({ images: [image(60, "A.png"), image(61, "B.png")] }),
    ));
    await click(
      byRole(
        "button",
        t.change,
        byRole("group", slideTab.background, inspector()),
      ),
    );
    const flyout = () => byRole("dialog", t.chooseTitle);
    await click(byRole("button", "Delete image A.png", flyout()));
    await answerDialog(commonEn.common.delete);
    await settle(20);
    expect(allByRole("button", "A.png", flyout())).toHaveLength(0);
    expect(document.activeElement).toBe(byRole("button", "B.png", flyout()));
    await click(byRole("button", "Delete image B.png", flyout()));
    await answerDialog(commonEn.common.delete);
    await settle(20);
    // The drop field's own button, not the page (the element itself: its
    // text is in the body too).
    const drop = allByRole("button", undefined, flyout()).find((button) =>
      button.textContent?.includes(t.chooseFile),
    );
    expect(drop).toBeDefined();
    expect(document.activeElement).toBe(drop);
  });

  it("after a failed upload, a file too large or of another type shows its own refusal, not the server's earlier message", async () => {
    api.uploadImage.mockRejectedValue(new ApiError(400, "image_invalid"));
    ({ unmount } = await mountStudio(
      testDashboard([{ id: ID(2) }]),
      testLoad({ images: [LOGO] }),
    ));
    await click(
      byRole(
        "button",
        t.change,
        byRole("group", slideTab.background, inspector()),
      ),
    );
    const flyout = () => byRole("dialog", t.chooseTitle);
    const choose = async (file: File) => {
      const input =
        flyout().querySelector<HTMLInputElement>('input[type="file"]')!;
      Object.defineProperty(input, "files", {
        configurable: true,
        value: [file],
      });
      await act(async () => {
        input.dispatchEvent(new Event("change", { bubbles: true }));
      });
      await settle(20);
    };
    const server = apiErrorsEn.apiErrors.image_invalid;
    await choose(new File(["x"], "photo.png", { type: "image/png" }));
    expect(flyout().textContent).toContain(server);
    // Too large: refused before it is sent, with its own words.
    const large = new File(["x"], "large.png", { type: "image/png" });
    Object.defineProperty(large, "size", { value: 2 * 1024 * 1024 });
    await choose(large);
    expect(api.uploadImage).toHaveBeenCalledOnce();
    expect(flyout().textContent).toContain(t.tooLarge);
    expect(flyout().textContent).not.toContain(server);
    // The server's message again, then another type: its own words too.
    await choose(new File(["x"], "photo.png", { type: "image/png" }));
    expect(flyout().textContent).toContain(server);
    await choose(new File(["x"], "notes.txt", { type: "text/plain" }));
    expect(flyout().textContent).toContain(t.wrongType);
    expect(flyout().textContent).not.toContain(server);
  });

  it("Remove notifies with Undo, which brings the image back", async () => {
    ({ unmount } = await mountStudio(
      testDashboard([{ id: ID(2), background: { imageId: LOGO.id, dim: 40 } }]),
      testLoad({ images: [LOGO] }),
    ));
    const background = () => byRole("group", slideTab.background, inspector());
    expect(background().textContent).toContain("Logo.png");
    await click(byRole("button", t.remove, background()));
    expect(background().textContent).toContain(t.none);
    expect(notices.map((notice) => notice.title)).toEqual([
      t.removed.replace("{label}", slideTab.background),
    ]);
    expect(notices[0]!.action?.label).toBe(studioEn.studio.session.undo);
    await act(async () => notices[0]!.action!.onAction());
    await settle();
    expect(background().textContent).toContain("Logo.png");
  });

  it("an image Undo can bring back cannot be deleted from the library, and says why", async () => {
    ({ unmount } = await mountStudio(
      testDashboard([{ id: ID(2), background: { imageId: LOGO.id, dim: 40 } }]),
      testLoad({ images: [LOGO] }),
    ));
    const background = () => byRole("group", slideTab.background, inspector());
    await click(byRole("button", t.remove, background()));
    // The draft no longer uses it, but Undo would bring it back.
    await click(byRole("button", t.change, background()));
    const flyout = byRole("dialog", t.chooseTitle);
    const remove = byRole("button", "Delete image Logo.png", flyout);
    expect(remove.getAttribute("aria-disabled")).toBe("true");
    expect(
      document.getElementById(
        remove.getAttribute("aria-describedby")!.split(" ").at(-1)!,
      )?.textContent,
    ).toContain(t.undoCanRestore);
    await click(remove);
    expect(api.deleteImage).not.toHaveBeenCalled();
  });
});

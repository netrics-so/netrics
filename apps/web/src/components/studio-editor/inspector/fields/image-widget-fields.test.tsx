// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DashboardWidget } from "@netrics/contracts";

import type { StudioLoad } from "../../context/studio-load";
import { allByRole, byRole } from "@/test/roles";

import { ID, click, stubStudioBrowser, undoAll } from "../test-studio";
import { openOn, tabPanel } from "./family-test-harness";

/*
 * An image widget's fields (spec "Per type"; web UI redesign, stage 5,
 * in the real Studio, by role and name.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/workspaces/w/dashboards/d/studio",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => stubStudioBrowser());
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const image = (imageId: string) =>
  ({
    type: "image",
    id: ID(11),
    x: 0,
    y: 0,
    w: 2,
    h: 2,
    title: null,
    imageId,
    options: { fit: "cover", align: "start" },
  }) as unknown as DashboardWidget;

const load = {
  images: [
    {
      id: ID(50),
      name: "wurfel.png",
      contentType: "image/png",
      width: 512,
      height: 512,
      byteSize: 1000,
      createdAt: "2026-10-01T00:00:00.000Z",
    },
  ],
} as unknown as Partial<StudioLoad>;

describe("an image widget's Content tab", () => {
  it("the Image with its name and size, Change and no Remove", async () => {
    unmount = await openOn(image(ID(50)), "Content", load);
    const field = byRole("group", "Image", tabPanel());
    expect(field.textContent).toContain("wurfel.png");
    expect(allByRole("button", /^Change/, field)).toHaveLength(1);
    expect(allByRole("button", /^Remove/, field)).toHaveLength(0);
  });

  it("an image gone from the library shows as unavailable, still without Remove", async () => {
    unmount = await openOn(image(ID(59)), "Content", load);
    const field = byRole("group", "Image", tabPanel());
    expect(field.textContent).toContain("Image not available");
    expect(allByRole("button", /^Remove/, field)).toHaveLength(0);
  });
});

describe("an image widget's Style tab", () => {
  it("Fit (Whole image / Fill) and Align as icons", async () => {
    unmount = await openOn(image(ID(50)), "Style", load);
    const fit = byRole("radiogroup", "Fit", tabPanel());
    expect(byRole("radio", "Fill", fit).getAttribute("aria-checked")).toBe(
      "true",
    );
    const align = byRole("radiogroup", "Align", tabPanel());
    expect(byRole("radio", "Left", align).getAttribute("aria-checked")).toBe(
      "true",
    );
    await click(byRole("radio", "Whole image", fit));
    expect(document.body.textContent).toContain("Unsaved changes");
  });
});

describe("one Undo per action in the image editor (#1466)", () => {
  it("Fit and Align need two Undos", async () => {
    unmount = await openOn(image(ID(50)), "Style", load);
    await click(byRole("radio", "Whole image", byRole("radiogroup", "Fit")));
    await click(byRole("radio", "Right", byRole("radiogroup", "Align")));
    expect(await undoAll()).toBe(2);
  });
});

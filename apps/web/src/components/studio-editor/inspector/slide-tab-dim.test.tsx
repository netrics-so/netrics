// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { WorkspaceImage } from "@netrics/contracts";

import {
  ID,
  byRole,
  inspector,
  mountStudio,
  stubStudioBrowser,
  testDashboard,
  testLoad,
  undoAll,
} from "./test-studio";
import { click as pressOnly } from "@/test/interact";

/*
 * The Slide tab's dim slider while it is dragged (#1466): every value on
 * the way joins one undo step, and letting go ends it. A drag needs a
 * layout jsdom does not have, so the package's Slider is replaced by one
 * that reports a drag as the package does: values on the way
 * (`onValueChange`), then the one let go at (`onValueCommitted`).
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/workspaces/w/dashboards/d/studio",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

vi.mock("@netrics/ui/components/slider", () => ({
  Slider: ({
    label,
    onValueChange,
    onValueCommitted,
  }: {
    label: string;
    onValueChange: (value: number) => void;
    onValueCommitted?: (value: number) => void;
  }) => (
    <div role="group" aria-label={label}>
      <button type="button" onClick={() => onValueChange(45)}>
        Drag to 45
      </button>
      <button type="button" onClick={() => onValueChange(60)}>
        Drag to 60
      </button>
      <button type="button" onClick={() => onValueCommitted?.(60)}>
        Let go
      </button>
    </div>
  ),
}));

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => stubStudioBrowser());
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const PHOTO = {
  id: ID(51),
  name: "Office.jpg",
  contentType: "image/jpeg",
  width: 1920,
  height: 1080,
  bytes: 1000,
  createdAt: "2026-10-01T00:00:00.000Z",
} as WorkspaceImage;

describe("the dim slider while dragged (#1466)", () => {
  it("one drag is one step; the next drag is another", async () => {
    ({ unmount } = await mountStudio(
      testDashboard([
        { id: ID(2), background: { imageId: PHOTO.id, dim: 40 } },
      ]),
      testLoad({ images: [PHOTO] }),
    ));
    const dim = () => byRole("group", "Dim", inspector());
    // The buttons stand for the thumb: pressed without moving the
    // focus, as a drag keeps it on the thumb.
    const press = (name: string) => pressOnly(byRole("button", name, dim()));
    await press("Drag to 45");
    await press("Drag to 60");
    await press("Let go");
    await press("Drag to 45");
    await press("Let go");
    expect(await undoAll()).toBe(2);
  });
});

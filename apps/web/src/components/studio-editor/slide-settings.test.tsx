// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import { BACKGROUND_DIM, SLIDE_SECONDS } from "@netrics/domain";

import { mountI18n } from "@/lib/i18n/test-render";
import type { StudioAction, StudioSlide } from "@/lib/studio-document";

import { SlideSettings } from "./slide-settings";
import { byLabel, setValue } from "./test-hook";

// The selected slide's settings (web UI redesign, stage 5, Task 3): what
// of them is logic, pinned before the Slide tab is rebuilt: the duration's
// bounds and rounding, the background's dim.

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const slide = (extra: Partial<StudioSlide> = {}): StudioSlide => ({
  id: ID(2),
  name: "Sales",
  durationSeconds: 45,
  enabled: true,
  background: null,
  logoImageId: null,
  scope: {},
  widgets: [],
  ...extra,
});
const image = {
  id: ID(50),
  name: "Office",
  url: "/office.png",
  width: 1920,
  height: 1080,
};

let view: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await view?.unmount();
  view = null;
});

async function mount(selected: StudioSlide) {
  const actions: StudioAction[] = [];
  view = await mountI18n(
    <SlideSettings
      slides={[selected, { ...slide(), id: ID(3) }]}
      selectedSlideId={selected.id}
      defaultSeconds={20}
      images={[image]}
      dispatch={(action) => actions.push(action)}
      confirmDelete={null}
      onConfirmDelete={() => undefined}
    />,
  );
  return actions;
}

const patchOf = (action: StudioAction | undefined) =>
  (action as { patch: Partial<StudioSlide> }).patch;

describe("slide settings", () => {
  it("bounds the duration and rounds it; empty is the dashboard's default", async () => {
    const actions = await mount(slide());
    const duration = byLabel("Duration (seconds)");
    expect(duration.min).toBe(String(SLIDE_SECONDS.min));
    expect(duration.max).toBe(String(SLIDE_SECONDS.max));
    expect(duration.placeholder).toBe("20 (dashboard default)");
    await setValue(duration, "12.6");
    expect(patchOf(actions.at(-1))).toEqual({ durationSeconds: 13 });
    await setValue(duration, "");
    expect(patchOf(actions.at(-1))).toEqual({ durationSeconds: null });
  });

  it("a background starts at the default dim, which the slider sets", async () => {
    const actions = await mount(slide());
    await setValue(byLabel<HTMLSelectElement>("Background image"), image.id);
    expect(patchOf(actions.at(-1))).toEqual({
      background: { imageId: image.id, dim: BACKGROUND_DIM.default },
    });
    await view!.unmount();
    const again = await mount(
      slide({ background: { imageId: image.id, dim: 40 } }),
    );
    const dim = byLabel("Dim the background: 40 %");
    expect([dim.min, dim.max, dim.step]).toEqual([
      String(BACKGROUND_DIM.min),
      String(BACKGROUND_DIM.max),
      "5",
    ]);
    await setValue(dim, "65");
    expect(patchOf(again.at(-1))).toEqual({
      background: { imageId: image.id, dim: 65 },
    });
    // No background: its dim goes with it.
    await setValue(byLabel<HTMLSelectElement>("Background image"), "");
    expect(patchOf(again.at(-1))).toEqual({ background: null });
  });
});

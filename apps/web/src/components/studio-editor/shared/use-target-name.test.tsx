// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import { targetStatuses } from "@/lib/studio-formats";

import { renderHook } from "../test-hook";
import { useTargetName } from "./use-target-name";

// A format's name and ratio, from the one catalog New dashboard's format
// cards read too (#1220): the stage's tabs, the overview, the rail and
// review mode name formats by it.

const plain = targetStatuses({
  primaryFormat: "16x9",
  slides: [],
  warnings: [],
});

let view: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await view?.unmount();
  view = null;
});

describe("format names", () => {
  it('3:4 is named "Tablet"', async () => {
    const en = await renderHook(useTargetName, undefined);
    view = en;
    expect(plain.map((status) => en.current()(status.target))).toEqual([
      { name: "TV", ratio: "16:9" },
      { name: "Portrait", ratio: "9:16" },
      { name: "Ultra-wide", ratio: "21:9" },
      { name: "Classic", ratio: "4:3" },
      { name: "Tablet", ratio: "3:4" },
      { name: "Phone", ratio: "Scroll view" },
    ]);
    await en.unmount();
    const de = await renderHook(useTargetName, undefined, { locale: "de" });
    view = de;
    expect(de.current()("3x4")).toEqual({ name: "Tablet", ratio: "3:4" });
    expect(de.current()("scroll")).toEqual({
      name: "Smartphone",
      ratio: "Scroll-Ansicht",
    });
  });
});

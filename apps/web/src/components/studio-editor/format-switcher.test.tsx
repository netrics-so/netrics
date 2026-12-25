// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import {
  tabKeyTarget,
  targetStatuses,
  type PreviewTarget,
} from "@/lib/studio-formats";

import { FormatSwitcher, useTargetName } from "./format-switcher";
import { renderHook } from "./test-hook";

// The format tabs above the canvas (ADR 0017 section 10, #283; web UI
// redesign, stage 5, Task 3): each format's name and ratio in both
// languages, and the tablist's keys.

const statuses = targetStatuses({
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
  it('3:4 is named "Tablet", as New dashboard names it (#1220)', async () => {
    const en = await renderHook(useTargetName, undefined);
    view = en;
    expect(statuses.map((status) => en.current()(status.target))).toEqual([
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
    expect(de.current()("3x4").name).toBe("Tablet");
    expect(de.current()("scroll")).toEqual({
      name: "Telefon",
      ratio: "Scroll-Ansicht",
    });
    expect(de.current()("9x16").ratio).toBe("9:16");
  });
});

describe("the format tabs", () => {
  it("move with the arrows, wrapping, and Home and End", () => {
    expect(tabKeyTarget("ArrowRight", 0, 6)).toBe(1);
    expect(tabKeyTarget("ArrowDown", 5, 6)).toBe(0);
    expect(tabKeyTarget("ArrowLeft", 0, 6)).toBe(5);
    expect(tabKeyTarget("ArrowUp", 3, 6)).toBe(2);
    expect(tabKeyTarget("Home", 3, 6)).toBe(0);
    expect(tabKeyTarget("End", 1, 6)).toBe(5);
    expect(tabKeyTarget("Enter", 1, 6)).toBeNull();
  });

  it("select and focus the tab the key leads to", async () => {
    const selected: PreviewTarget[] = [];
    view = await mountI18n(
      <FormatSwitcher
        statuses={statuses}
        selected="16x9"
        overview={false}
        panelId="stage"
        onSelect={(target) => selected.push(target)}
        onOverview={() => undefined}
      />,
    );
    const tabs = [...document.querySelectorAll<HTMLElement>('[role="tab"]')];
    expect(tabs.map((tab) => tab.getAttribute("aria-selected"))).toEqual([
      "true",
      "false",
      "false",
      "false",
      "false",
      "false",
    ]);
    const press = (key: string) =>
      act(async () => {
        tabs[0]!.dispatchEvent(
          new KeyboardEvent("keydown", { key, bubbles: true }),
        );
      });
    await press("ArrowLeft");
    expect(selected).toEqual(["scroll"]);
    expect(document.activeElement).toBe(tabs[5]);
    await press("End");
    await press("ArrowRight");
    // The selected tab is still the first: the next one is 9:16.
    expect(selected).toEqual(["scroll", "scroll", "9x16"]);
    await press("Tab");
    expect(selected).toHaveLength(3);
  });
});

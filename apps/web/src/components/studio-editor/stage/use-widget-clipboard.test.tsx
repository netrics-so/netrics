// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { DashboardWidget } from "@netrics/contracts";

import type { StudioAction } from "@/lib/studio-document";

import { useStudioShortcuts } from "../session/use-studio-shortcuts";
import { renderHook } from "../test-hook";
import { useWidgetClipboard } from "./use-widget-clipboard";

// The Studio's widget clipboard (web UI redesign, stage 5, Task 3): Cmd or
// Ctrl+C, V and D on the selected widget, only where the editor allows it
// (the primary format), leaving text fields and selected page text to the
// browser, and pasting only what was copied. Since Task 8 the keys reach
// it through the Studio's shortcuts (one document listener), as here.

const widget: DashboardWidget = {
  type: "text",
  id: "w1",
  x: 0,
  y: 0,
  w: 4,
  h: 2,
  title: "Notes",
  text: "Hello",
  options: { size: "body", align: "start" },
};

type Input = { selected: DashboardWidget | null; enabled: boolean };
const actions: StudioAction[] = [];
const noop = () => {};
function hookOf({ selected, enabled }: Input) {
  const clipboard = useWidgetClipboard(
    selected,
    (action) => actions.push(action),
    enabled,
  );
  useStudioShortcuts(
    { save: noop, undo: noop, redo: noop, ...clipboard },
    { playing: false },
  );
  return clipboard;
}

let view: Awaited<ReturnType<typeof mount>> | null = null;
async function mount(input: Input) {
  const hook = await renderHook(hookOf, input);
  view = hook;
  return hook;
}
beforeEach(() => {
  actions.length = 0;
});
afterEach(async () => {
  await view?.unmount();
  view = null;
  window.getSelection()?.removeAllRanges();
  document.body.replaceChildren();
});

/** Presses Cmd+`key` on `target` (the page by default); whether it was taken. */
async function press(key: string, target: EventTarget = document.body) {
  const event = new KeyboardEvent("keydown", {
    key,
    metaKey: true,
    bubbles: true,
    cancelable: true,
  });
  await act(async () => {
    target.dispatchEvent(event);
  });
  return event.defaultPrevented;
}
const types = () => actions.map((action) => action.type);

describe("useWidgetClipboard", () => {
  it("copies the selected widget and says so; pastes it; duplicates it", async () => {
    await mount({ selected: widget, enabled: true });
    expect(await press("c")).toBe(true);
    expect(actions).toEqual([
      { type: "announce", text: "Notes (text) copied." },
    ]);
    expect(view!.current().clipboard).toBe(widget);
    expect(await press("v")).toBe(true);
    expect(actions.at(-1)).toEqual({ type: "pasteWidget", widget });
    expect(await press("d")).toBe(true);
    expect(actions.at(-1)).toEqual({ type: "duplicateWidget", widgetId: "w1" });
  });

  it("does nothing while the editor turns it off (another format, Play)", async () => {
    await mount({ selected: widget, enabled: false });
    for (const key of ["c", "v", "d"]) expect(await press(key)).toBe(false);
    expect(actions).toEqual([]);
  });

  it("pastes nothing before something was copied, and leaves the key to the page", async () => {
    await mount({ selected: widget, enabled: true });
    expect(await press("v")).toBe(false);
    expect(actions).toEqual([]);
  });

  it("copies and duplicates nothing without a selected widget", async () => {
    await mount({ selected: null, enabled: true });
    expect(await press("c")).toBe(false);
    expect(await press("d")).toBe(false);
    expect(actions).toEqual([]);
  });

  it("leaves Cmd+C in a text field to the field", async () => {
    await mount({ selected: widget, enabled: true });
    const input = document.createElement("input");
    document.body.append(input);
    expect(await press("c", input)).toBe(false);
    expect(await press("d", input)).toBe(false);
    expect(actions).toEqual([]);
  });

  it("leaves Cmd+C with page text selected to the browser", async () => {
    await mount({ selected: widget, enabled: true });
    const text = document.createElement("p");
    text.textContent = "Some page text";
    document.body.append(text);
    const range = document.createRange();
    range.selectNodeContents(text);
    window.getSelection()!.addRange(range);
    expect(await press("c")).toBe(false);
    expect(actions).toEqual([]);
    // Duplicate is still the widget's.
    expect(await press("d")).toBe(true);
    expect(types()).toEqual(["duplicateWidget"]);
  });
});

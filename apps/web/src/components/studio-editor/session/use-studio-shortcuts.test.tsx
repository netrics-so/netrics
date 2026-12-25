// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { layers } from "@netrics/ui/lib/layer-stack";

import { renderHook } from "../test-hook";
import {
  useStudioShortcuts,
  type StudioShortcutHandlers,
} from "./use-studio-shortcuts";

// The Studio's modifier shortcuts on one document listener (web UI
// redesign, stage 5, Task 8; #848): nothing behind an open layer or while
// Play runs, text fields keep their own undo and clipboard, Save works
// from a field, no key without a modifier, `event.key` decides.

const calls: string[] = [];
const handlers: StudioShortcutHandlers = {
  save: () => void calls.push("save"),
  undo: () => void calls.push("undo"),
  redo: () => void calls.push("redo"),
  copy: () => void calls.push("copy"),
  paste: () => void calls.push("paste"),
  duplicate: () => void calls.push("duplicate"),
};

let view: { unmount(): Promise<void> } | null = null;
async function mount(playing = false) {
  calls.length = 0;
  const hook = await renderHook(
    (props: { playing: boolean }) => useStudioShortcuts(handlers, props),
    { playing },
  );
  view = hook;
  return hook;
}
afterEach(async () => {
  await view?.unmount();
  view = null;
  document.body.replaceChildren();
});

type Press = { shift?: boolean; ctrl?: boolean; meta?: boolean; code?: string };

/** Presses `key` on `target` (the page by default); whether it was taken. */
async function press(
  key: string,
  target: EventTarget = document.body,
  { shift = false, ctrl = false, meta = !ctrl, code }: Press = {},
) {
  const event = new KeyboardEvent("keydown", {
    key,
    ...(code ? { code } : {}),
    metaKey: meta,
    ctrlKey: ctrl,
    shiftKey: shift,
    bubbles: true,
    cancelable: true,
  });
  await act(async () => {
    target.dispatchEvent(event);
  });
  return event.defaultPrevented;
}

describe("useStudioShortcuts", () => {
  it("saves, undoes, redoes and runs the clipboard keys", async () => {
    await mount();
    expect(await press("s")).toBe(true);
    expect(await press("z")).toBe(true);
    expect(await press("z", document.body, { shift: true })).toBe(true);
    expect(await press("y", document.body, { ctrl: true })).toBe(true);
    for (const key of ["c", "v", "d"]) await press(key);
    expect(calls).toEqual([
      "save",
      "undo",
      "redo",
      "redo",
      "copy",
      "paste",
      "duplicate",
    ]);
  });

  it("nothing fires while a layer is open", async () => {
    await mount();
    const layer = layers.open();
    try {
      for (const key of ["s", "z", "y", "c", "v", "d"])
        expect(await press(key)).toBe(false);
      expect(calls).toEqual([]);
    } finally {
      layers.close(layer);
    }
    expect(await press("s")).toBe(true);
    expect(calls).toEqual(["save"]);
  });

  it("Ctrl/Cmd+Z in a text field is left to the field; Ctrl/Cmd+S in a field saves", async () => {
    await mount();
    const input = document.createElement("input");
    document.body.append(input);
    expect(await press("z", input)).toBe(false);
    expect(await press("y", input, { ctrl: true })).toBe(false);
    for (const key of ["c", "v", "d"])
      expect(await press(key, input)).toBe(false);
    expect(calls).toEqual([]);
    expect(await press("s", input)).toBe(true);
    expect(calls).toEqual(["save"]);
  });

  it("no key without a modifier is handled on the document", async () => {
    await mount();
    for (const key of ["s", "z", "y", "c", "v", "d", "Delete", "Escape"])
      expect(await press(key, document.body, { meta: false })).toBe(false);
    expect(calls).toEqual([]);
  });

  it("nothing while playing", async () => {
    const hook = await mount(true);
    for (const key of ["s", "z", "c"]) expect(await press(key)).toBe(false);
    expect(calls).toEqual([]);
    await hook.rerender({ playing: false });
    await hook.flush();
    expect(await press("z")).toBe(true);
    expect(calls).toEqual(["undo"]);
  });

  it("event.key decides, not event.code (a German layout's Z)", async () => {
    await mount();
    // On a German keyboard Z sits where an English one has Y.
    expect(await press("z", document.body, { code: "KeyY" })).toBe(true);
    expect(await press("y", document.body, { ctrl: true, code: "KeyZ" })).toBe(
      true,
    );
    expect(calls).toEqual(["undo", "redo"]);
  });

  it("leaves a clipboard key its handler does not take to the page", async () => {
    calls.length = 0;
    view = await renderHook(
      () =>
        useStudioShortcuts(
          { ...handlers, paste: () => false },
          {
            playing: false,
          },
        ),
      {},
    );
    expect(await press("v")).toBe(false);
  });
});

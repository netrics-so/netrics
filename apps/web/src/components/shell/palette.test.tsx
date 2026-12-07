// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { layers } from "@netrics/ui/lib/layer-stack";

import { mountI18n } from "@/lib/i18n/test-render";

import {
  isPaletteShortcut,
  PaletteProvider,
  usePalette,
  type PaletteState,
} from "./palette";
import { SHORTCUT_MARKS } from "@/lib/shortcut-marks";

let palette: PaletteState;
function Probe() {
  palette = usePalette();
  return <input aria-label="Name" />;
}

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

async function mount() {
  ({ unmount } = await mountI18n(
    <PaletteProvider>
      <Probe />
    </PaletteProvider>,
  ));
}

async function press(target: EventTarget, init: KeyboardEventInit) {
  const event = new KeyboardEvent("keydown", {
    bubbles: true,
    cancelable: true,
    ...init,
  });
  await act(async () => target.dispatchEvent(event));
  return event;
}

describe("the palette shortcut", () => {
  it("is Cmd+K or Ctrl+K, without Shift or Alt", () => {
    const key = (init: KeyboardEventInit) =>
      isPaletteShortcut(new KeyboardEvent("keydown", init));
    expect(key({ key: "k", metaKey: true })).toBe(true);
    expect(key({ key: "K", ctrlKey: true })).toBe(true);
    expect(key({ key: "k" })).toBe(false);
    expect(key({ key: "k", metaKey: true, shiftKey: true })).toBe(false);
    expect(key({ key: "k", ctrlKey: true, altKey: true })).toBe(false);
  });

  it("on Apple systems is Cmd+K only: Ctrl+K deletes to the end of a line there", () => {
    const apple = (init: KeyboardEventInit) =>
      isPaletteShortcut(new KeyboardEvent("keydown", init), true);
    expect(apple({ key: "k", metaKey: true })).toBe(true);
    expect(apple({ key: "k", ctrlKey: true })).toBe(false);
    expect(apple({ key: "k", ctrlKey: true, metaKey: true })).toBe(false);
  });

  it("leaves Ctrl+K to a field on a Mac", async () => {
    const platform = vi.spyOn(navigator, "platform", "get");
    platform.mockReturnValue("MacIntel");
    try {
      await mount();
      const field = document.querySelector("input")!;
      const event = await press(field, { key: "k", ctrlKey: true });
      expect(palette.open).toBe(false);
      expect(event.defaultPrevented).toBe(false);
      await press(field, { key: "k", metaKey: true });
      expect(palette.open).toBe(true);
    } finally {
      platform.mockRestore();
    }
  });

  it("opens the palette from the page and takes the key", async () => {
    await mount();
    const event = await press(document.body, { key: "k", metaKey: true });
    expect(palette.open).toBe(true);
    expect(event.defaultPrevented).toBe(true);
  });

  it("opens in a field too", async () => {
    await mount();
    const field = document.querySelector("input")!;
    const event = await press(field, { key: "k", ctrlKey: true });
    expect(palette.open).toBe(true);
    expect(event.defaultPrevented).toBe(true);
  });

  it("opens above another layer, even one that keeps its keys", async () => {
    await mount();
    const id = layers.open();
    // A layer stops its keys from reaching the page (contain-events).
    const field = document.querySelector("input")!;
    const stop = (event: Event) => event.stopPropagation();
    field.addEventListener("keydown", stop);
    try {
      await press(field, { key: "k", metaKey: true });
      expect(palette.open).toBe(true);
    } finally {
      field.removeEventListener("keydown", stop);
      layers.close(id);
    }
  });

  it("closes when it is open, and takes the key", async () => {
    await mount();
    await press(document.body, { key: "k", metaKey: true });
    expect(palette.open).toBe(true);
    const event = await press(document.body, { key: "k", ctrlKey: true });
    expect(palette.open).toBe(false);
    expect(event.defaultPrevented).toBe(true);
  });

  it("ignores a held key", async () => {
    await mount();
    await press(document.body, { key: "k", metaKey: true, repeat: true });
    expect(palette.open).toBe(false);
    await press(document.body, { key: "k", metaKey: true });
    const held = await press(document.body, {
      key: "k",
      metaKey: true,
      repeat: true,
    });
    expect(palette.open).toBe(true);
    expect(held.defaultPrevented).toBe(true);
  });

  it("does nothing behind a native modal dialog", async () => {
    await mount();
    // jsdom never matches :modal; stand in the browser's answer.
    const query = document.querySelector.bind(document);
    vi.spyOn(document, "querySelector").mockImplementation((selector) =>
      selector === "dialog:modal" ? document.body : query(selector),
    );
    await press(document.body, { key: "k", metaKey: true });
    expect(palette.open).toBe(false);
  });

  it("marks the page while the key is heard, from the effect that listens", async () => {
    const marked = () =>
      document.documentElement.dataset[SHORTCUT_MARKS.palette] === "on";
    expect(marked()).toBe(false);
    await mount();
    expect(marked()).toBe(true);
    await unmount!();
    unmount = null;
    expect(marked()).toBe(false);
  });

  it("opens from usePalette and closes with setOpen", async () => {
    await mount();
    await act(async () => palette.openPalette());
    expect(palette.open).toBe(true);
    await act(async () => palette.setOpen(false));
    expect(palette.open).toBe(false);
  });
});

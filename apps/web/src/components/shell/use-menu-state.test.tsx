// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { layers } from "@netrics/ui/lib/layer-stack";

import { MENU_COOKIE, type MenuPreference } from "@/lib/preferences";
import { SHORTCUT_MARKS } from "@/lib/shortcut-marks";

import {
  isMenuShortcut,
  isTyping,
  useMenuShortcut,
  useMenuState,
} from "./use-menu-state";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let state: { minimized: boolean; toggle(): void };

function Probe({
  initial,
  forced,
}: {
  initial: MenuPreference;
  forced: boolean;
}) {
  state = useMenuState(initial, forced);
  useMenuShortcut(state.toggle, !forced);
  return <input aria-label="Name" />;
}

const cleanups: (() => Promise<void>)[] = [];

async function mount(initial: MenuPreference, forced = false) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(<Probe initial={initial} forced={forced} />),
  );
  const unmount = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  cleanups.push(unmount);
  return {
    container,
    rerender: (next: boolean) =>
      act(async () => root.render(<Probe initial={initial} forced={next} />)),
  };
}

function storedMenu(): string | undefined {
  return document.cookie
    .split("; ")
    .find((part) => part.startsWith(`${MENU_COOKIE}=`))
    ?.split("=")[1];
}

async function press(init: KeyboardEventInit, target: EventTarget = window) {
  const event = new KeyboardEvent("keydown", {
    bubbles: true,
    cancelable: true,
    ...init,
  });
  await act(async () => {
    target.dispatchEvent(event);
  });
  return event;
}

beforeEach(() => {
  document.cookie = `${MENU_COOKIE}=; Max-Age=0; Path=/`;
});

afterEach(async () => {
  for (const unmount of cleanups.splice(0)) await unmount();
});

describe("useMenuState", () => {
  it("starts from the stored state and stores each toggle", async () => {
    await mount("minimized");
    expect(state.minimized).toBe(true);
    await act(async () => state.toggle());
    expect(state.minimized).toBe(false);
    expect(storedMenu()).toBe("full");
    await act(async () => state.toggle());
    expect(state.minimized).toBe(true);
    expect(storedMenu()).toBe("minimized");
  });

  it("is minimized while forced, toggles nothing and stores nothing", async () => {
    const { rerender } = await mount("full", true);
    expect(state.minimized).toBe(true);
    await act(async () => state.toggle());
    expect(state.minimized).toBe(true);
    expect(storedMenu()).toBeUndefined();
    // Forced no longer (leaving the Studio): the user's own setting.
    await rerender(false);
    expect(state.minimized).toBe(false);
  });
});

describe("the Cmd/Ctrl+B shortcut", () => {
  it("toggles on Ctrl+B and on Cmd+B", async () => {
    await mount("full");
    const event = await press({ key: "b", ctrlKey: true });
    expect(event.defaultPrevented).toBe(true);
    expect(state.minimized).toBe(true);
    await press({ key: "B", metaKey: true });
    expect(state.minimized).toBe(false);
  });

  it("does nothing while typing in a field", async () => {
    const { container } = await mount("full");
    const input = container.querySelector("input")!;
    const event = await press({ key: "b", ctrlKey: true }, input);
    expect(event.defaultPrevented).toBe(false);
    expect(state.minimized).toBe(false);
  });

  it("does nothing while a layer is open", async () => {
    await mount("full");
    const id = layers.open();
    try {
      await press({ key: "b", ctrlKey: true });
      expect(state.minimized).toBe(false);
    } finally {
      layers.close(id);
    }
  });

  it("does nothing while a native modal dialog is open", async () => {
    // Old pages open <dialog>.showModal() (publish impact, dataset
    // settings), which is not in the layer stack. jsdom has no showModal
    // and never matches :modal, so the browser's answer to "dialog:modal"
    // is stood in for here; shell-navigation.spec.ts presses the key over
    // a real one.
    await mount("full");
    const dialog = document.createElement("dialog");
    const query = document.querySelector.bind(document);
    const spy = vi
      .spyOn(document, "querySelector")
      .mockImplementation((selector: string) =>
        selector === "dialog:modal" ? dialog : query(selector),
      );
    try {
      const event = await press({ key: "b", ctrlKey: true });
      expect(event.defaultPrevented).toBe(false);
      expect(state.minimized).toBe(false);
      expect(storedMenu()).toBeUndefined();
    } finally {
      spy.mockRestore();
    }
  });

  it("is off while the menu is forced", async () => {
    await mount("full", true);
    const event = await press({ key: "b", ctrlKey: true });
    expect(event.defaultPrevented).toBe(false);
  });

  it("marks the page while it listens, and not while forced or gone", async () => {
    const marked = () =>
      document.documentElement.dataset[SHORTCUT_MARKS.menu] === "on";
    const { rerender } = await mount("full");
    expect(marked()).toBe(true);
    await rerender(true);
    expect(marked()).toBe(false);
    await rerender(false);
    expect(marked()).toBe(true);
    await cleanups.pop()!();
    expect(marked()).toBe(false);
  });

  it("keeps the mark while another listener of the key is still there", async () => {
    const marked = () =>
      document.documentElement.dataset[SHORTCUT_MARKS.menu] === "on";
    await mount("full");
    await mount("full");
    expect(marked()).toBe(true);
    // The first listener goes: the second still hears the key.
    await cleanups.shift()!();
    expect(marked()).toBe(true);
    await cleanups.shift()!();
    expect(marked()).toBe(false);
  });

  it("ignores other keys and modifiers", () => {
    const key = (init: KeyboardEventInit) =>
      isMenuShortcut(new KeyboardEvent("keydown", init));
    expect(key({ key: "b" })).toBe(false);
    expect(key({ key: "b", ctrlKey: true, shiftKey: true })).toBe(false);
    expect(key({ key: "b", ctrlKey: true, altKey: true })).toBe(false);
    expect(key({ key: "k", ctrlKey: true })).toBe(false);
  });

  it("knows typing targets", () => {
    const editable = document.createElement("div");
    editable.contentEditable = "true";
    document.body.append(editable);
    // jsdom has no isContentEditable: the attribute stands in.
    Object.defineProperty(editable, "isContentEditable", { value: true });
    expect(isTyping(editable)).toBe(true);
    expect(isTyping(document.createElement("textarea"))).toBe(true);
    expect(isTyping(document.createElement("select"))).toBe(true);
    expect(isTyping(document.createElement("button"))).toBe(false);
    expect(isTyping(window)).toBe(false);
    editable.remove();
  });
});

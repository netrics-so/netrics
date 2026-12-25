import { describe, expect, it } from "vitest";

import {
  createLayerStack,
  isAnyLayerOpen,
  layers,
  type DismissDetails,
} from "./layer-stack";

/** What Base UI hands onOpenChange, reduced to what the stack reads. */
function details(reason: string, event: Event = new Event("keydown")) {
  const value: DismissDetails & { canceled: boolean } = {
    reason,
    event,
    canceled: false,
    cancel() {
      value.canceled = true;
    },
  };
  return value;
}

describe("the layer stack", () => {
  it("lets the only open layer be dismissed", () => {
    const stack = createLayerStack();
    const flyout = stack.open();
    const escape = details("escape-key");
    expect(stack.ignores(flyout, escape)).toBe(false);
    expect(escape.canceled).toBe(false);
  });

  it("keeps a layer under another one open on Escape, outside press and focus out", () => {
    const stack = createLayerStack();
    const flyout = stack.open();
    stack.open(); // a select, a menu or a modal on top
    for (const reason of ["escape-key", "outside-press", "focus-out"]) {
      const dismissal = details(reason);
      expect(stack.ignores(flyout, dismissal), reason).toBe(true);
      expect(dismissal.canceled, reason).toBe(true);
    }
  });

  it("closes the innermost only, whichever layer hears the key first", () => {
    const stack = createLayerStack();
    const flyout = stack.open();
    const select = stack.open();
    const key = new Event("keydown");
    // The select hears it first and closes; the flyout hears the same key
    // after the select has left the stack.
    expect(stack.ignores(select, details("escape-key", key))).toBe(false);
    stack.close(select);
    const late = details("escape-key", key);
    expect(stack.ignores(flyout, late)).toBe(true);
    expect(late.canceled).toBe(true);
    // The next Escape is a new key: now the flyout closes.
    expect(stack.ignores(flyout, details("escape-key"))).toBe(false);
  });

  it("closes the innermost only when the outer layer hears the key first", () => {
    const stack = createLayerStack();
    const flyout = stack.open();
    const menu = stack.open();
    const key = new Event("keydown");
    expect(stack.ignores(flyout, details("escape-key", key))).toBe(true);
    expect(stack.ignores(menu, details("escape-key", key))).toBe(false);
  });

  it("never stands in the way of an explicit close", () => {
    const stack = createLayerStack();
    const flyout = stack.open();
    stack.open();
    for (const reason of ["close-press", "item-press", "imperative-action"]) {
      const close = details(reason);
      expect(stack.ignores(flyout, close), reason).toBe(false);
      expect(close.canceled).toBe(false);
    }
  });

  it("makes the layer below the top one again when the top closes", () => {
    const stack = createLayerStack();
    const flyout = stack.open();
    const modal = stack.open();
    expect(stack.isTop(modal)).toBe(true);
    expect(stack.isTop(flyout)).toBe(false);
    stack.close(modal);
    expect(stack.isTop(flyout)).toBe(true);
    stack.close(flyout);
    expect(stack.size).toBe(0);
  });

  it("forgets a layer closed out of order", () => {
    const stack = createLayerStack();
    const a = stack.open();
    const b = stack.open();
    const c = stack.open();
    stack.close(b);
    expect(stack.isTop(c)).toBe(true);
    stack.close(c);
    expect(stack.isTop(a)).toBe(true);
  });

  it("ignores a dismissal without an event only when not on top", () => {
    const stack = createLayerStack();
    const a = stack.open();
    const bare: DismissDetails = { reason: "escape-key", cancel() {} };
    expect(stack.ignores(a, bare)).toBe(false);
    stack.open();
    expect(stack.ignores(a, bare)).toBe(true);
  });

  it("lets one pointer press dismiss one layer, across its pointer events", () => {
    const stack = createLayerStack();
    const flyout = stack.open();
    const select = stack.open();
    stack.startPress();
    // pointerdown outside: the select closes…
    const down = details("outside-press", new Event("pointerdown"));
    expect(stack.ignores(select, down)).toBe(false);
    stack.close(select);
    // …and the click of the same press must not close the flyout below.
    const click = details("outside-press", new Event("click"));
    expect(stack.ignores(flyout, click)).toBe(true);
    expect(click.canceled).toBe(true);
    // The next press is the flyout's.
    stack.startPress();
    expect(
      stack.ignores(flyout, details("outside-press", new Event("click"))),
    ).toBe(false);
  });
});

describe("isAnyLayerOpen", () => {
  it("is true while any layer of the page's stack is open", () => {
    expect(isAnyLayerOpen()).toBe(false);
    const first = layers.open();
    const second = layers.open();
    expect(isAnyLayerOpen()).toBe(true);
    layers.close(first);
    expect(isAnyLayerOpen()).toBe(true);
    layers.close(second);
    expect(isAnyLayerOpen()).toBe(false);
  });
});

import { describe, expect, it } from "vitest";

import { canvasKeyAction } from "../editor-canvas";
import { clipboardKey } from "../canvas-extras";

// The canvas's keys (web UI redesign, stage 5, Task 3): every key and
// modifier of today's tables, in the primary format and in a format
// arranged by hand.

const W = "widget-1";
const none = {
  shiftKey: false,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
};
const press = (key: string, modifiers: Partial<typeof none> = {}) => ({
  ...none,
  ...modifiers,
  key,
});

describe("canvasKeyAction", () => {
  const arrows = [
    ["ArrowLeft", -1, 0],
    ["ArrowRight", 1, 0],
    ["ArrowUp", 0, -1],
    ["ArrowDown", 0, 1],
  ] as const;

  for (const [key, dx, dy] of arrows) {
    it(`${key} nudges, Shift+${key} resizes`, () => {
      expect(canvasKeyAction(press(key), W)).toEqual({
        type: "nudgeWidget",
        widgetId: W,
        dx,
        dy,
      });
      expect(canvasKeyAction(press(key, { shiftKey: true }), W)).toEqual({
        type: "resizeWidgetBy",
        widgetId: W,
        dw: dx,
        dh: dy,
      });
      // In a format arranged by hand: in that format.
      expect(canvasKeyAction(press(key), W, "9x16")).toEqual({
        type: "nudgeWidget",
        widgetId: W,
        dx,
        dy,
        format: "9x16",
      });
      expect(
        canvasKeyAction(press(key, { shiftKey: true }), W, "9x16"),
      ).toEqual({
        type: "resizeWidgetBy",
        widgetId: W,
        dw: dx,
        dh: dy,
        format: "9x16",
      });
    });
  }

  for (const key of ["Delete", "Backspace"]) {
    it(`${key} deletes, or hides in a format arranged by hand`, () => {
      expect(canvasKeyAction(press(key), W)).toEqual({
        type: "deleteWidget",
        widgetId: W,
      });
      expect(canvasKeyAction(press(key, { shiftKey: true }), W)).toEqual({
        type: "deleteWidget",
        widgetId: W,
      });
      expect(canvasKeyAction(press(key), W, "4x3")).toEqual({
        type: "setWidgetHidden",
        widgetId: W,
        format: "4x3",
        hidden: true,
      });
    });
  }

  it("Escape goes back to the slide", () => {
    expect(canvasKeyAction(press("Escape"), W)).toEqual({
      type: "selectWidget",
      widgetId: null,
    });
    expect(canvasKeyAction(press("Escape"), W, "9x16")).toEqual({
      type: "selectWidget",
      widgetId: null,
    });
  });

  for (const modifier of ["altKey", "ctrlKey", "metaKey"] as const) {
    it(`leaves every key with ${modifier} to the editor and the rail`, () => {
      for (const key of [
        "ArrowLeft",
        "ArrowRight",
        "ArrowUp",
        "ArrowDown",
        "Delete",
        "Backspace",
        "Escape",
      ]) {
        expect(canvasKeyAction(press(key, { [modifier]: true }), W)).toBeNull();
        expect(
          canvasKeyAction(press(key, { [modifier]: true }), W, "9x16"),
        ).toBeNull();
      }
    });
  }

  it("leaves other keys to the page", () => {
    for (const key of ["Enter", " ", "Tab", "a", "Home", "PageDown"]) {
      expect(canvasKeyAction(press(key), W)).toBeNull();
      expect(canvasKeyAction(press(key, { shiftKey: true }), W)).toBeNull();
    }
  });
});

describe("clipboardKey", () => {
  const table = [
    ["c", "copy"],
    ["C", "copy"],
    ["v", "paste"],
    ["V", "paste"],
    ["d", "duplicate"],
    ["D", "duplicate"],
  ] as const;

  for (const [key, action] of table) {
    it(`Cmd or Ctrl+${key} is ${action}`, () => {
      expect(clipboardKey(press(key, { metaKey: true }))).toBe(action);
      expect(clipboardKey(press(key, { ctrlKey: true }))).toBe(action);
    });
  }

  it("needs Cmd or Ctrl, and no Alt or Shift", () => {
    for (const [key] of table) {
      expect(clipboardKey(press(key))).toBeNull();
      expect(clipboardKey(press(key, { metaKey: true, altKey: true }))).toBe(
        null,
      );
      expect(clipboardKey(press(key, { ctrlKey: true, shiftKey: true }))).toBe(
        null,
      );
    }
  });

  it("leaves other shortcuts to the page", () => {
    for (const key of ["s", "z", "x", "a", "Enter"]) {
      expect(clipboardKey(press(key, { metaKey: true }))).toBeNull();
    }
  });
});

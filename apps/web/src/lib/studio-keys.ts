import { type KeyboardEvent } from "react";
import { type ScreenFormat } from "@netrics/domain";
import { type StudioAction } from "@/lib/studio-document";

/**
 * What a key on a focused widget does: arrows move it by one cell,
 * Shift+arrows resize it, Delete or Backspace removes it (Undo brings it
 * back), Escape goes back to the slide. Keys with Ctrl, Cmd or Alt are left
 * to the editor (undo, save) and the slide rail. In a custom layout
 * (`format`, #284) the arrows act on that format and Delete hides the
 * widget there instead of deleting it everywhere.
 */
export function canvasKeyAction(
  event: Pick<
    KeyboardEvent,
    "key" | "shiftKey" | "altKey" | "ctrlKey" | "metaKey"
  >,
  widgetId: string,
  format?: ScreenFormat,
): StudioAction | null {
  if (event.altKey || event.ctrlKey || event.metaKey) {
    return null;
  }
  const arrows: Record<string, [number, number]> = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
  };
  const arrow = arrows[event.key];
  const inFormat = format ? { format } : {};
  if (arrow) {
    const [dx, dy] = arrow;
    return event.shiftKey
      ? { type: "resizeWidgetBy", widgetId, dw: dx, dh: dy, ...inFormat }
      : { type: "nudgeWidget", widgetId, dx, dy, ...inFormat };
  }
  if (event.key === "Delete" || event.key === "Backspace") {
    return format
      ? { type: "setWidgetHidden", widgetId, format, hidden: true }
      : { type: "deleteWidget", widgetId };
  }
  if (event.key === "Escape") {
    return { type: "selectWidget", widgetId: null };
  }
  return null;
}

/** What a Cmd/Ctrl shortcut does to widgets, or null for other keys. */
export function clipboardKey(
  event: Pick<
    KeyboardEvent,
    "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey"
  >,
): "copy" | "paste" | "duplicate" | null {
  if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) {
    return null;
  }
  switch (event.key.toLowerCase()) {
    case "c":
      return "copy";
    case "v":
      return "paste";
    case "d":
      return "duplicate";
    default:
      return null;
  }
}

/**
 * Whether a key goes to a text field or editable text, which keeps its
 * own keys (Escape, undo, copy): the Studio's shortcuts and the stage's
 * Escape leave those keys to it.
 */
export function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
  );
}

/** Input types that take no typing. */
const NOT_TYPED = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "hidden",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
]);

/**
 * Whether the focus is in a field that takes typing (anywhere on the page).
 * Unlike `isTyping` (where a key goes), a select, a checkbox or a button
 * input does not count: only typing holds review mode's switch, which
 * would take a phone's on-screen keyboard and the text with it.
 */
export function isTypingFocus(element: Element | null): boolean {
  if (!(element instanceof HTMLElement)) return false;
  if (element.isContentEditable) return true;
  if (element instanceof HTMLTextAreaElement) return true;
  return element instanceof HTMLInputElement && !NOT_TYPED.has(element.type);
}

"use client";

import { useEffect, useRef } from "react";

import { isAnyLayerOpen } from "@netrics/ui/lib/layer-stack";

import { clipboardKey } from "../stage/canvas-keys";

/**
 * What a shortcut runs. A clipboard handler returns false when it did not
 * take the key (nothing selected or copied, another format): the key is
 * then left to the page.
 */
export type StudioShortcutHandlers = {
  save(): void;
  undo(): void;
  redo(): void;
  copy(): boolean | void;
  paste(): boolean | void;
  duplicate(): boolean | void;
};

/** Whether the key goes to a text field (which keeps its own undo and copy). */
function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
  );
}

/**
 * The Studio's modifier shortcuts (spec "Consistency rules", #848), on one
 * document listener: Cmd/Ctrl+S saves, also from a text field; Cmd/Ctrl+Z
 * undoes, Shift+Cmd/Ctrl+Z and Cmd/Ctrl+Y redo, Cmd/Ctrl+C, V and D copy,
 * paste and duplicate the widget, none of them from a text field, and
 * copy not while page text is selected (the browser's copy). Nothing
 * while a layer is open (a question, a flyout, a menu: no key acts on
 * the draft behind it) or while Play runs. `event.key` decides, so a
 * German keyboard's Z is Z. Keys without a modifier are never handled
 * here: they belong to the element that has them (the canvas, a rail row).
 */
export function useStudioShortcuts(
  handlers: StudioShortcutHandlers,
  options: { playing: boolean },
): void {
  const latest = useRef({ handlers, playing: options.playing });
  useEffect(() => {
    latest.current = { handlers, playing: options.playing };
  });
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const { handlers: run, playing } = latest.current;
      if (event.defaultPrevented || playing || isAnyLayerOpen()) return;
      if (!(event.metaKey || event.ctrlKey)) return;
      const key = event.key.toLowerCase();
      if (key === "s") {
        event.preventDefault();
        run.save();
        return;
      }
      if (isTyping(event.target)) return;
      if (key === "z") {
        event.preventDefault();
        if (event.shiftKey) run.redo();
        else run.undo();
        return;
      }
      if (key === "y" && !event.shiftKey) {
        event.preventDefault();
        run.redo();
        return;
      }
      const action = clipboardKey(event);
      if (!action) return;
      if (action === "copy" && window.getSelection()?.toString()) return;
      if (run[action]() !== false) event.preventDefault();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);
}

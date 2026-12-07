"use client";

import { useCallback, useEffect, useState } from "react";

import { layers } from "@netrics/ui/lib/layer-stack";

import { menuCookie, type MenuPreference } from "@/lib/preferences";
import { SHORTCUT_MARKS } from "@/lib/shortcut-marks";

export { SHORTCUT_MARKS };

/**
 * The left menu's state (spec "Left menu"): full or minimized, remembered
 * per browser in MENU_COOKIE, which the server reads for the first paint
 * (no flash of the other state). `forced` (the Studio) keeps it minimized
 * without touching the stored choice: leaving the Studio shows the
 * user's own setting again, and toggling does nothing meanwhile.
 */
export function useMenuState(
  initial: MenuPreference,
  forced: boolean,
): { minimized: boolean; toggle(): void } {
  const [preference, setPreference] = useState<MenuPreference>(initial);
  const toggle = useCallback(() => {
    if (forced) return;
    const next = preference === "full" ? "minimized" : "full";
    document.cookie = menuCookie(next);
    setPreference(next);
  }, [forced, preference]);
  return { minimized: forced || preference === "minimized", toggle };
}

/** Whether a key press is typing: in a field or editable text. */
export function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target instanceof HTMLElement && target.isContentEditable) return true;
  return target.closest("input, textarea, select") !== null;
}

/**
 * Whether a native modal dialog is open (`<dialog>.showModal()`, used by
 * pages not rebuilt yet). It is outside the layer stack, and the page
 * behind it must not change while it is open.
 */
export function nativeModalOpen(): boolean {
  return document.querySelector("dialog:modal") !== null;
}

/** Cmd+B on a Mac, Ctrl+B elsewhere; either is taken on every system. */
export function isMenuShortcut(event: KeyboardEvent): boolean {
  return (
    (event.metaKey || event.ctrlKey) &&
    !event.altKey &&
    !event.shiftKey &&
    event.key.toLowerCase() === "b"
  );
}

/**
 * Cmd/Ctrl+B toggles the menu (spec "Left menu"), from anywhere on the
 * page but a field (it is bold in a rich text editor, and typing must
 * never move the layout) and never while a layer is open: a flyout, a
 * modal, a menu, the phone drawer or a native modal dialog keeps its own
 * keys (Review Focus 3).
 * Off while `enabled` is false (the Studio's forced menu), so the key
 * keeps whatever meaning the page gives it.
 */
export function useMenuShortcut(toggle: () => void, enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || !isMenuShortcut(event))
        return;
      if (isTyping(event.target) || layers.size > 0 || nativeModalOpen())
        return;
      event.preventDefault();
      toggle();
    }
    window.addEventListener("keydown", onKeyDown);
    const root = document.documentElement;
    root.dataset[SHORTCUT_MARKS.menu] = "on";
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      delete root.dataset[SHORTCUT_MARKS.menu];
    };
  }, [toggle, enabled]);
}

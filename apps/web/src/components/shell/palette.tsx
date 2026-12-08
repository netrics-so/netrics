"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";

import { SHORTCUT_MARKS } from "@/lib/shortcut-marks";

import { nativeModalOpen } from "./use-menu-state";
import { isApple } from "./use-shortcut-label";

/*
 * The command palette's open state (spec "Command palette"): the search
 * pill and Cmd/Ctrl+K open it; the palette itself is command-palette.tsx.
 */

export interface PaletteState {
  open: boolean;
  setOpen(open: boolean): void;
  /** Opens the palette (the search pill, the shortcut). */
  openPalette(): void;
  /**
   * The control that opens it (the search pill's magnifier), where the
   * focus goes when a notice it was on leaves.
   */
  opener: RefObject<HTMLButtonElement | null>;
}

const PaletteContext = createContext<PaletteState>({
  open: false,
  setOpen() {},
  openPalette() {},
  opener: { current: null },
});

export function usePalette(): PaletteState {
  return useContext(PaletteContext);
}

/**
 * Cmd+K on Apple systems, Ctrl+K (or Cmd/Win+K) elsewhere. On Apple
 * systems Ctrl+K is the text fields' "delete to the end of the line"
 * (Emacs keys), so it is left to them; the labels say ⌘K there
 * (use-shortcut-label.ts).
 */
export function isPaletteShortcut(
  event: KeyboardEvent,
  apple: boolean = isApple(),
): boolean {
  return (
    (apple
      ? event.metaKey && !event.ctrlKey
      : event.metaKey || event.ctrlKey) &&
    !event.altKey &&
    !event.shiftKey &&
    event.key.toLowerCase() === "k"
  );
}

/**
 * Holds the palette's state and listens for Cmd/Ctrl+K, which opens and
 * closes it from anywhere on the page, whatever the search pill shows (a
 * notification too): also in a field, and above an open flyout, modal,
 * menu or the phone drawer (Review Focus 3), where Escape then closes
 * the palette alone and the focus goes back where it was. The listener
 * is in the capture phase: layers keep their keys from the page
 * (contain-events) and would otherwise never let it hear the key. Not
 * behind a native modal dialog (`<dialog>.showModal()`), whose top layer
 * the palette cannot get above. The key is always taken when it acts, so
 * the browser's own Cmd/Ctrl+K (its search bar) does not jump in.
 */
export function PaletteProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const openPalette = useCallback(() => setOpen(true), []);
  const opener = useRef<HTMLButtonElement>(null);
  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  }, [open]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!isPaletteShortcut(event)) return;
      if (openRef.current) {
        event.preventDefault();
        if (!event.repeat) setOpen(false);
        return;
      }
      if (event.repeat || nativeModalOpen()) return;
      event.preventDefault();
      setOpen(true);
    }
    window.addEventListener("keydown", onKeyDown, true);
    // Marks the page while the key is heard (SHORTCUT_MARKS): the listener
    // comes after hydration, in this effect, and a key pressed before it
    // does nothing (e2e waits for the mark after loading a page).
    const root = document.documentElement;
    root.dataset[SHORTCUT_MARKS.palette] = "on";
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      delete root.dataset[SHORTCUT_MARKS.palette];
    };
  }, []);

  const value = useMemo(
    () => ({ open, setOpen, openPalette, opener }),
    [open, openPalette],
  );
  return (
    <PaletteContext.Provider value={value}>{children}</PaletteContext.Provider>
  );
}

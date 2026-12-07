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

import { Button } from "@netrics/ui/components/button";
import { Input } from "@netrics/ui/components/input";
import { Modal } from "@netrics/ui/components/modal";
import { layers } from "@netrics/ui/lib/layer-stack";

import { useT } from "@/lib/i18n/client";

import { isTyping, nativeModalOpen } from "./use-menu-state";

/*
 * The command palette's open state (spec "Command palette"): the search
 * pill and Cmd/Ctrl+K open it. Until the palette exists (plan Task 11)
 * PalettePlaceholder shows what is coming; Task 11 keeps PaletteProvider,
 * usePalette and the shortcut, and swaps the placeholder for the palette.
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

/** Cmd+K on a Mac, Ctrl+K elsewhere; either is taken on every system. */
export function isPaletteShortcut(event: KeyboardEvent): boolean {
  return (
    (event.metaKey || event.ctrlKey) &&
    !event.altKey &&
    !event.shiftKey &&
    event.key.toLowerCase() === "k"
  );
}

/**
 * Holds the palette's state and listens for Cmd/Ctrl+K: from anywhere on
 * the page, whatever the search pill shows (a notification too), but not
 * in a field (it is "insert link" in an editor), not while another layer
 * (flyout, modal, menu, drawer) or a native modal dialog is open; those
 * keep their keys, as with Cmd/Ctrl+B. While the palette is open the key
 * does nothing but is still taken, so the browser's own Cmd/Ctrl+K (its
 * search bar) does not jump in.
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
      if (event.defaultPrevented || !isPaletteShortcut(event)) return;
      if (openRef.current) {
        event.preventDefault();
        return;
      }
      if (event.repeat || isTyping(event.target)) return;
      if (layers.size > 0 || nativeModalOpen()) return;
      event.preventDefault();
      setOpen(true);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const value = useMemo(
    () => ({ open, setOpen, openPalette, opener }),
    [open, openPalette],
  );
  return (
    <PaletteContext.Provider value={value}>{children}</PaletteContext.Provider>
  );
}

/**
 * Stands in for the palette until Task 11: a modal with the search field
 * and a line saying it is coming. Escape, the backdrop and Close close it;
 * the focus goes back to where it was (the pill's magnifier, say).
 */
export function PalettePlaceholder() {
  const t = useT("shell.palette");
  const { open, setOpen } = usePalette();
  const input = useRef<HTMLInputElement>(null);
  return (
    <Modal
      open={open}
      onOpenChange={setOpen}
      title={t("title")}
      icon="search"
      initialFocus={input}
      footer={
        <Button variant="secondary" onClick={() => setOpen(false)}>
          {t("close")}
        </Button>
      }
    >
      <div data-testid="palette-placeholder" className="flex flex-col gap-3">
        <Input
          ref={input}
          type="search"
          aria-label={t("title")}
          placeholder={t("placeholder")}
          autoComplete="off"
        />
        <p className="m-0 text-ink-muted">{t("coming")}</p>
      </div>
    </Modal>
  );
}

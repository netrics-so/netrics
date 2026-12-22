"use client";

import { Dialog } from "@base-ui/react/dialog";
import { useRef, type ReactNode, type RefObject } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";
import { containEvents } from "#lib/contain-events";
import { useFinalFocus } from "#lib/final-focus";
import { useInertOutsideRef } from "#lib/inert-outside";
import { useLayer } from "#lib/layer-stack";

/*
 * A panel that slides in from the left edge over a dimmed page (Base UI
 * Dialog): the app's left menu on phones (spec "Responsive behaviour").
 * min(300 px, 85 % of the width), full height, on the app background.
 *
 * Like Modal and Flyout it has no trigger: the caller renders its own
 * button and passes open and onOpenChange, and returnFocusTo, the ref of
 * that button.
 *
 * Modal: focus moves in and is trapped, the page behind is inert and does
 * not scroll. Escape and a press on the backdrop close it, and so does
 * the caller when an entry is chosen. Focus returns to returnFocusTo
 * (Safari and Firefox on macOS do not focus a button on click, so the
 * element that had the focus is not enough), unless the app has put it
 * somewhere else by then. lib/layer-stack makes Escape close only the
 * topmost layer, and lib/contain-events keeps its keys from the page's
 * shortcuts.
 *
 * Motion: slides in with the slow duration and the standard easing, the
 * backdrop fades; nothing moves with reduced motion.
 */

export type DrawerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The accessible name of the panel. */
  label: string;
  /**
   * The button that opens it: where the focus goes back to on close.
   * Required: Safari and Firefox on macOS do not focus a button on click,
   * so without it the focus would be lost.
   */
  returnFocusTo: RefObject<HTMLElement | null>;
  children: ReactNode;
  className?: string;
} & NativeAttributes;

export function Drawer({
  open,
  onOpenChange,
  label,
  returnFocusTo,
  children,
  className,
  ...native
}: DrawerProps) {
  const ignores = useLayer(open);
  const popup = useRef<HTMLDivElement>(null);
  // Everything behind it is inert while it is open (#1399).
  const popupRef = useInertOutsideRef(open, popup);
  const finalFocus = useFinalFocus(popup, open, returnFocusTo);
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next, details) => {
        if (!next && ignores(details)) return;
        onOpenChange(next);
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop
          className={cn(
            "fixed inset-0 z-(--z-layer) bg-scrim",
            "transition-opacity duration-base ease-standard",
            "data-ending-style:opacity-0 data-starting-style:opacity-0",
          )}
        />
        <Dialog.Popup
          {...native}
          data-slot="drawer"
          ref={popupRef}
          // The panel takes the focus, not its first button. In WebKit the
          // close button took it and showed its tooltip, and that tooltip
          // used up the first Escape, so the drawer did not close.
          initialFocus={popup}
          aria-label={label}
          finalFocus={finalFocus}
          {...containEvents}
          className={cn(
            "fixed inset-y-0 left-0 z-(--z-layer) flex w-[min(300px,85vw)] flex-col overflow-hidden",
            "bg-background font-sans text-sm text-ink antialiased shadow-layer outline-none",
            "pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[env(safe-area-inset-left)]",
            "transition-[translate] duration-slow ease-standard",
            "data-ending-style:-translate-x-full data-starting-style:-translate-x-full",
            className,
          )}
        >
          {children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

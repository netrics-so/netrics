"use client";

import { Dialog } from "@base-ui/react/dialog";
import { useRef, type ReactElement, type ReactNode } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";
import { containEvents } from "#lib/contain-events";
import { finalFocus } from "#lib/final-focus";
import { useLayer } from "#lib/layer-stack";

/*
 * A panel that slides in from the left edge over a dimmed page (Base UI
 * Dialog): the app's left menu on phones (spec "Responsive behaviour").
 * min(300 px, 85 % of the width), full height, on the app background.
 *
 * Modal: focus moves in and is trapped, the page behind is inert and does
 * not scroll; Escape and a press on the backdrop close it, and so does
 * the caller when an entry is chosen. Focus returns to the trigger.
 * lib/layer-stack makes Escape close only the topmost layer, and
 * lib/contain-events keeps its keys from the page's shortcuts.
 *
 * Motion: slides in with the slow duration and the standard easing, the
 * backdrop fades; nothing moves with reduced motion.
 */

export type DrawerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The accessible name of the panel. */
  label: string;
  /** The button that opens it: one element that takes a ref and props. */
  trigger: ReactElement<Record<string, unknown>>;
  children: ReactNode;
  className?: string;
} & NativeAttributes;

export function Drawer({
  open,
  onOpenChange,
  label,
  trigger,
  children,
  className,
  ...native
}: DrawerProps) {
  const ignores = useLayer(open);
  const popup = useRef<HTMLDivElement>(null);
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next, details) => {
        if (!next && ignores(details)) return;
        onOpenChange(next);
      }}
    >
      <Dialog.Trigger render={trigger} />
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
          ref={popup}
          aria-label={label}
          finalFocus={finalFocus(popup)}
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

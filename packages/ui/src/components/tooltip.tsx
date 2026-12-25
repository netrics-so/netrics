"use client";

import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip";
import type { ReactElement, ReactNode } from "react";

import type { NativeAttributes } from "#lib/native";
import { usePortalContainer } from "#lib/portal-container";

/*
 * Registry item (shadcn base-nova "tooltip", Base UI), restyled: an ink
 * label above the trigger (or on the side asked for), as in the mockup,
 * without an arrow. Opens on hover after a short delay and at once on
 * keyboard focus; fades and moves out from the trigger with the motion
 * tokens.
 */

export type TooltipProps = {
  content: ReactNode;
  /** The trigger: one element that takes a ref and props, such as a button. */
  children: ReactElement<Record<string, unknown>>;
  /** Where it opens; above the trigger unless that has no room. */
  side?: "top" | "right" | "bottom" | "left";
  /**
   * Shows nothing while true, but keeps the trigger in the same element
   * tree, so toggling it never remounts the trigger (focus stays on it).
   */
  disabled?: boolean;
  /** Controlled: shown while true (hover and focus still ask through onOpenChange). */
  open?: boolean;
  /** `reason`: Base UI's, such as "trigger-hover" or "escape-key". */
  onOpenChange?: (open: boolean, reason: string) => void;
  /** Whether a press on the trigger closes it (default true). */
  closeOnClick?: boolean;
} & NativeAttributes;

/**
 * A short label for a control, shown on hover and on keyboard focus. Never
 * the only place of information: an icon-only control still needs its own
 * accessible name (IconButton passes its label to both).
 */
export function Tooltip({
  content,
  children,
  side = "top",
  disabled = false,
  open,
  onOpenChange,
  closeOnClick,
  ...native
}: TooltipProps) {
  // Drawn on the body, or where a PortalContainer says (a full-screen
  // layer's own subtree).
  const container = usePortalContainer();
  return (
    <TooltipPrimitive.Root
      disabled={disabled}
      open={open}
      onOpenChange={
        onOpenChange
          ? (next, details) => onOpenChange(next, details.reason)
          : undefined
      }
    >
      <TooltipPrimitive.Trigger
        delay={300}
        closeOnClick={closeOnClick}
        render={children}
      />
      <TooltipPrimitive.Portal container={container ?? undefined}>
        <TooltipPrimitive.Positioner
          side={side}
          sideOffset={8}
          className="z-(--z-layer)"
        >
          <TooltipPrimitive.Popup
            {...native}
            data-slot="tooltip-content"
            className="inline-flex max-w-xs origin-(--transform-origin) items-center gap-1.5 rounded-small bg-ink px-[9px] py-1.5 text-xs leading-4 font-medium text-on-ink transition-[opacity,translate] duration-fast ease-standard data-ending-style:opacity-0 data-instant:transition-none data-starting-style:opacity-0 data-[side=top]:data-starting-style:translate-y-1 data-[side=top]:data-ending-style:translate-y-1 data-[side=bottom]:data-starting-style:-translate-y-1 data-[side=bottom]:data-ending-style:-translate-y-1 data-[side=right]:data-starting-style:-translate-x-1 data-[side=right]:data-ending-style:-translate-x-1 data-[side=left]:data-starting-style:translate-x-1 data-[side=left]:data-ending-style:translate-x-1"
          >
            {content}
          </TooltipPrimitive.Popup>
        </TooltipPrimitive.Positioner>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}

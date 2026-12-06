"use client";

import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip";
import type { ReactElement, ReactNode } from "react";

/*
 * Registry item (shadcn base-nova "tooltip", Base UI), restyled: an ink
 * label above the trigger, as in the mockup, without an arrow. Opens on
 * hover after a short delay and at once on keyboard focus; fades and rises
 * with the motion tokens.
 */

export type TooltipProps = {
  content: ReactNode;
  /** The trigger: one element that takes a ref and props, such as a button. */
  children: ReactElement<Record<string, unknown>>;
};

/**
 * A short label for a control, shown on hover and on keyboard focus. Never
 * the only place of information: an icon-only control still needs its own
 * accessible name (IconButton passes its label to both).
 */
export function Tooltip({ content, children }: TooltipProps) {
  return (
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger delay={300} render={children} />
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Positioner side="top" sideOffset={8} className="z-50">
          <TooltipPrimitive.Popup
            data-slot="tooltip-content"
            className="inline-flex max-w-xs origin-(--transform-origin) items-center gap-1.5 rounded-small bg-ink px-[9px] py-1.5 text-xs leading-4 font-medium text-on-ink transition-[opacity,translate] duration-fast ease-standard data-ending-style:translate-y-1 data-ending-style:opacity-0 data-instant:transition-none data-starting-style:translate-y-1 data-starting-style:opacity-0"
          >
            {content}
          </TooltipPrimitive.Popup>
        </TooltipPrimitive.Positioner>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}

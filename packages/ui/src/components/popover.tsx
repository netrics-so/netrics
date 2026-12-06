"use client";

import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { useState, type ReactNode } from "react";

import { cn } from "#lib/cn";
import { useLayer } from "#lib/layer-stack";

/*
 * Registry item (shadcn base-nova "popover", Base UI Popover), restyled:
 * a floating card next to its trigger for a little content of its own (a
 * detail, a short form, the workspace switcher's list). Not modal: the
 * page stays usable; Escape, a press outside and the trigger close it, and
 * focus returns to the trigger. It flips and shifts to stay in the
 * viewport. Motion as the menu's: it pops from the trigger's side.
 */

export type PopoverProps = PopoverPrimitive.Root.Props;

export function Popover({ onOpenChange, ...props }: PopoverProps) {
  const [shown, setShown] = useState(props.defaultOpen ?? false);
  const ignores = useLayer(props.open ?? shown);
  return (
    <PopoverPrimitive.Root
      {...props}
      onOpenChange={(next, details) => {
        if (!next && ignores(details)) return;
        setShown(next);
        onOpenChange?.(next, details);
      }}
    />
  );
}

/** A <button> by default, or the element given as `render`. */
export function PopoverTrigger(props: PopoverPrimitive.Trigger.Props) {
  return <PopoverPrimitive.Trigger data-slot="popover-trigger" {...props} />;
}

export type PopoverContentProps = {
  children: ReactNode;
  side?: "top" | "bottom" | "left" | "right";
  align?: "start" | "center" | "end";
  /** Names the popup (it is a dialog) when its content has no heading. */
  "aria-label"?: string;
  className?: string;
};

export function PopoverContent({
  children,
  side = "bottom",
  align = "center",
  "aria-label": ariaLabel,
  className,
}: PopoverContentProps) {
  return (
    <PopoverPrimitive.Portal data-layer="popover">
      <PopoverPrimitive.Positioner
        side={side}
        align={align}
        sideOffset={8}
        collisionPadding={8}
        className="z-(--z-popup)"
      >
        <PopoverPrimitive.Popup
          data-slot="popover-content"
          aria-label={ariaLabel}
          className={cn(
            "flex w-[min(20rem,var(--available-width))] flex-col gap-3 rounded-card bg-surface p-4 font-sans text-sm text-ink antialiased shadow-menu outline-none",
            "origin-(--transform-origin) transition-[opacity,scale] duration-fast ease-standard",
            "data-starting-style:scale-[0.94] data-starting-style:opacity-0 data-ending-style:scale-[0.94] data-ending-style:opacity-0",
            className,
          )}
        >
          {children}
        </PopoverPrimitive.Popup>
      </PopoverPrimitive.Positioner>
    </PopoverPrimitive.Portal>
  );
}

"use client";

import { Radio as RadioPrimitive } from "@base-ui/react/radio";
import { RadioGroup as RadioGroupPrimitive } from "@base-ui/react/radio-group";
import { useId } from "react";

import { cn } from "#lib/cn";

/*
 * Hand-built on Base UI's RadioGroup (the registry has no segmented
 * control; its toggle-group is a set of toggle buttons, not one choice):
 * the mockup's .seg, a fill track with the chosen segment raised on the
 * surface. It is a radiogroup named by its visible label; Tab enters at
 * the chosen segment and the arrow keys move and choose (Base UI's roving
 * focus).
 *
 * Long labels (German, a phone): the track never grows past its
 * container; segments shrink and their text wraps onto a second line, all
 * segments the same height, so every label stays whole and readable (no
 * ellipsis, no sideways scrolling). Segments are 44 px tall with the track
 * on a phone (touch target), 40 px from the phone breakpoint up.
 */

export type SegmentedOption = { value: string; label: string };

export type SegmentedControlProps = {
  options: SegmentedOption[];
  value: string;
  onValueChange: (value: string) => void;
  /** The visible label above the control; it names the radiogroup. */
  label: string;
  disabled?: boolean;
  name?: string;
  className?: string;
};

export function SegmentedControl({
  options,
  value,
  onValueChange,
  label,
  disabled,
  name,
  className,
}: SegmentedControlProps) {
  const base = useId();
  const labelId = `${base}label`;
  return (
    <div
      data-slot="segmented-field"
      className={cn("flex min-w-0 flex-col items-start gap-1.5", className)}
    >
      <div
        id={labelId}
        className="text-[13px] leading-5 font-[560] break-words text-ink"
      >
        {label}
      </div>
      <RadioGroupPrimitive
        value={value}
        onValueChange={(next) => onValueChange(next as string)}
        disabled={disabled}
        name={name}
        aria-labelledby={labelId}
        data-slot="segmented-control"
        className="inline-flex max-w-full gap-0.5 rounded-control bg-fill p-[3px] data-disabled:opacity-45"
      >
        {options.map((option) => (
          <RadioPrimitive.Root
            key={option.value}
            value={option.value}
            data-slot="segment"
            className={cn(
              "flex min-h-[38px] min-w-0 cursor-pointer items-center justify-center rounded-small px-2.5 py-1 text-center text-sm leading-[18px] font-[540] wrap-anywhere hyphens-auto phone:px-3.5 text-ink-muted select-none phone:min-h-[34px]",
              "transition-[background-color,color,box-shadow] duration-fast ease-standard hover:text-ink",
              "data-checked:bg-surface data-checked:text-ink data-checked:shadow-sm",
              "data-disabled:cursor-not-allowed data-disabled:hover:text-ink-muted",
              "outline-none focus-visible:focus-ring-accent focus-visible:outline-offset-0",
            )}
          >
            {option.label}
          </RadioPrimitive.Root>
        ))}
      </RadioGroupPrimitive>
    </div>
  );
}

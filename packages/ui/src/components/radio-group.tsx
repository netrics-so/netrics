"use client";

import { Radio as RadioPrimitive } from "@base-ui/react/radio";
import { RadioGroup as RadioGroupPrimitive } from "@base-ui/react/radio-group";
import { useId } from "react";

import { cn } from "#lib/cn";

/*
 * Registry item (shadcn base-nova "radio-group", Base UI), folded into
 * one component and restyled: a visible group label (named group), then
 * one row per option, each a <label> at least 44 px tall so clicking the
 * text chooses it. The 20 px circle has an --ink-faint border (3:1) and
 * fills with the accent around an on-accent dot when chosen. Base UI
 * gives the radiogroup keyboard: Tab enters at the chosen option, the
 * arrow keys move and choose.
 */

export type RadioOption = {
  value: string;
  label: string;
  description?: string;
};

export type RadioGroupProps = {
  options: RadioOption[];
  value: string;
  onValueChange: (value: string) => void;
  /** The visible group label; it names the radiogroup. */
  label: string;
  disabled?: boolean;
  name?: string;
  className?: string;
};

export function RadioGroup({
  options,
  value,
  onValueChange,
  label,
  disabled,
  name,
  className,
}: RadioGroupProps) {
  const base = useId();
  const groupLabelId = `${base}group`;
  return (
    <div
      data-slot="radio-group-field"
      className={cn("flex min-w-0 flex-col gap-0.5", className)}
    >
      <div
        id={groupLabelId}
        className="text-[13px] leading-5 font-[560] break-words hyphens-auto text-ink"
      >
        {label}
      </div>
      <RadioGroupPrimitive
        value={value}
        onValueChange={(next) => onValueChange(next as string)}
        disabled={disabled}
        name={name}
        aria-labelledby={groupLabelId}
        data-slot="radio-group"
        className="flex flex-col"
      >
        {options.map((option, index) => {
          const labelId = `${base}${index}label`;
          const descriptionId = option.description
            ? `${base}${index}description`
            : undefined;
          return (
            <label
              key={option.value}
              className="flex min-h-11 min-w-0 cursor-pointer items-start gap-3 py-3 has-data-disabled:cursor-not-allowed has-data-disabled:opacity-45"
            >
              <RadioPrimitive.Root
                value={option.value}
                aria-labelledby={labelId}
                aria-describedby={descriptionId}
                data-slot="radio"
                className={cn(
                  "flex size-5 shrink-0 items-center justify-center rounded-full bg-surface shadow-[inset_0_0_0_1.5px_var(--ink-faint)]",
                  "transition-[background-color,box-shadow] duration-fast ease-standard",
                  "data-checked:bg-accent data-checked:shadow-none",
                  "outline-none focus-visible:focus-ring-accent",
                )}
              >
                <RadioPrimitive.Indicator className="size-2 rounded-full bg-on-accent" />
              </RadioPrimitive.Root>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span
                  id={labelId}
                  className="text-sm leading-5 break-words hyphens-auto text-ink"
                >
                  {option.label}
                </span>
                {option.description ? (
                  <span
                    id={descriptionId}
                    className="text-[13px] leading-[18px] break-words hyphens-auto text-ink-muted"
                  >
                    {option.description}
                  </span>
                ) : null}
              </span>
            </label>
          );
        })}
      </RadioGroupPrimitive>
    </div>
  );
}

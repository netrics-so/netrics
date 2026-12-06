"use client";

import { Switch as SwitchPrimitive } from "@base-ui/react/switch";
import { useId } from "react";

import { cn } from "#lib/cn";

/*
 * Registry item (shadcn base-nova "switch", Base UI), rebuilt as the
 * mockup's switch row: label and description on the left, the 40 × 24
 * switch on the right, on the app background. The row is a <label>, so a
 * click anywhere on it toggles, and it is at least 44 px tall (touch
 * target). The switch is named by the label text and described by the
 * description (aria-labelledby / aria-describedby, not only the enclosing
 * label, so every browser and reader gets both).
 *
 * Off: the track in --ink-faint (3:1 against the row) with a surface
 * thumb; on: the accent with an on-accent thumb. The thumb slides with
 * the motion tokens.
 */

export type SwitchProps = {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
  /** For form submission. */
  name?: string;
  id?: string;
  className?: string;
};

export function Switch({
  checked,
  onCheckedChange,
  label,
  description,
  disabled,
  name,
  id,
  className,
  ...rest
}: SwitchProps) {
  const base = useId();
  const labelId = `${base}label`;
  const descriptionId = description ? `${base}description` : undefined;
  return (
    <label
      data-slot="switch-field"
      className={cn(
        "flex min-h-11 min-w-0 cursor-pointer items-center gap-3.5 rounded-control bg-background px-3.5 py-3",
        "has-data-disabled:cursor-not-allowed has-data-disabled:opacity-45",
        className,
      )}
    >
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span
          id={labelId}
          className="text-sm leading-5 font-[560] break-words hyphens-auto text-ink"
        >
          {label}
        </span>
        {description ? (
          <span
            id={descriptionId}
            className="text-[13px] leading-[18px] break-words hyphens-auto text-ink-muted"
          >
            {description}
          </span>
        ) : null}
      </span>
      <SwitchPrimitive.Root
        {...rest}
        id={id}
        name={name}
        checked={checked}
        onCheckedChange={(next) => onCheckedChange(next)}
        disabled={disabled}
        aria-labelledby={labelId}
        aria-describedby={descriptionId}
        data-slot="switch"
        className={cn(
          "relative inline-flex h-6 w-10 shrink-0 items-center rounded-full bg-ink-faint p-[3px]",
          "transition-colors duration-fast ease-standard data-checked:bg-accent",
          "outline-none focus-visible:focus-ring-accent",
        )}
      >
        <SwitchPrimitive.Thumb
          data-slot="switch-thumb"
          className={cn(
            "block size-[18px] rounded-full bg-surface shadow-sm",
            "transition-[translate,background-color] duration-base ease-standard data-checked:translate-x-4 data-checked:bg-on-accent",
          )}
        />
      </SwitchPrimitive.Root>
    </label>
  );
}

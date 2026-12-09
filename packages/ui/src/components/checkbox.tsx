"use client";

import { Checkbox as CheckboxPrimitive } from "@base-ui/react/checkbox";
import { useId } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

import { Icon } from "./icon";
import type { CheckedProps } from "./switch";

/*
 * Registry item (shadcn base-nova "checkbox", Base UI), restyled: a 20 px
 * box with the small radius, its border in --ink-faint (3:1), filled with
 * the accent and an on-accent tick when checked. The row is a <label>
 * at least 44 px tall, so clicking the text toggles; the box is named by
 * the label and described by the optional description. Disabled fades
 * the row; read-only keeps it fully legible and its border at 3:1 (an
 * unticked box on a muted fill, a ticked one in the muted ink instead of
 * the accent), focusable but not changeable (aria-readonly).
 *
 * In a form, a hidden checkbox input named `name` submits "on" while
 * ticked and nothing while unticked (native checkbox behaviour).
 */

export type CheckboxProps = CheckedProps & {
  label: string;
  description?: string;
  disabled?: boolean;
  readOnly?: boolean;
  name?: string;
  id?: string;
  className?: string;
} & NativeAttributes;

export function Checkbox({
  checked,
  defaultChecked,
  onCheckedChange,
  label,
  description,
  disabled,
  readOnly,
  name,
  id,
  className,
  "aria-describedby": ownDescribedBy,
  ...rest
}: CheckboxProps) {
  const base = useId();
  const labelId = `${base}label`;
  const descriptionId = description ? `${base}description` : undefined;
  return (
    <label
      data-slot="checkbox-field"
      className={cn(
        "flex min-h-11 min-w-0 cursor-pointer items-start gap-3 py-3",
        "has-data-disabled:cursor-not-allowed has-data-disabled:opacity-45 has-data-readonly:cursor-default",
        className,
      )}
    >
      <CheckboxPrimitive.Root
        {...rest}
        id={id}
        name={name}
        checked={checked}
        defaultChecked={defaultChecked}
        onCheckedChange={(next) => onCheckedChange?.(next)}
        disabled={disabled}
        readOnly={readOnly}
        aria-labelledby={labelId}
        aria-describedby={
          [ownDescribedBy, descriptionId].filter(Boolean).join(" ") || undefined
        }
        data-slot="checkbox"
        className={cn(
          "flex size-5 shrink-0 items-center justify-center rounded-small bg-surface text-on-accent shadow-[inset_0_0_0_1.5px_var(--ink-faint)]",
          "transition-[background-color,box-shadow] duration-fast ease-standard",
          // Read-only: a muted fill, so it does not read as one to tick; the
          // border keeps --ink-faint (3:1 on the surfaces, tokens.test.ts).
          // Ticked, the muted ink instead of the accent.
          "data-readonly:not-data-checked:bg-fill",
          "data-checked:bg-accent data-checked:shadow-none",
          "data-readonly:data-checked:bg-ink-muted",
          "outline-none focus-visible:focus-ring",
        )}
      >
        <CheckboxPrimitive.Indicator className="flex">
          <Icon name="check" size={14} strokeWidth={2.5} />
        </CheckboxPrimitive.Indicator>
      </CheckboxPrimitive.Root>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span
          id={labelId}
          className="text-sm leading-5 break-words hyphens-auto text-ink"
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
    </label>
  );
}

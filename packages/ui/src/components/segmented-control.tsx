"use client";

import { Radio as RadioPrimitive } from "@base-ui/react/radio";
import { RadioGroup as RadioGroupPrimitive } from "@base-ui/react/radio-group";
import { useId } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

import { useFieldMessages } from "./field-message";

/*
 * Hand-built on Base UI's RadioGroup (the registry has no segmented
 * control; its toggle-group is a set of toggle buttons, not one choice):
 * the mockup's .seg, a fill track with the chosen segment raised on the
 * surface. It is a radiogroup named by its visible label; Tab enters at
 * the chosen segment and the arrow keys move and choose (Base UI's roving
 * focus).
 *
 * Width: the segments share the width equally (a grid of equal columns,
 * each as wide as the widest label needs), and the track never grows past
 * its container. When the labels do not fit, every segment narrows by the
 * same amount and its label is cut with an ellipsis on one line, never
 * broken inside a word, like Button; the full label stays in the DOM (the
 * radio's accessible name) and in the title. Each segment is a 44 px
 * touch target on a phone (the track around it 50 px); from the phone
 * breakpoint up a segment is 34 px and the track 40 px.
 *
 * Read-only: the choice stays fully legible on a quieter track with a
 * hairline (as a read-only Input), focusable, but cannot be changed.
 */

export type SegmentedOption = {
  value: string;
  label: string;
  disabled?: boolean;
};

type ValueProps =
  | {
      /** The chosen value (controlled). */
      value: string;
      onValueChange: (value: string) => void;
      defaultValue?: never;
    }
  | {
      /** The initially chosen value (uncontrolled, e.g. in a server form). */
      defaultValue?: string;
      value?: never;
      onValueChange?: (value: string) => void;
    };

export type SegmentedControlProps = ValueProps &
  NativeAttributes & {
    options: SegmentedOption[];
    /** The visible label above the control; it names the radiogroup. */
    label: string;
    /**
     * The label names the radiogroup but is not shown: for a toggle that
     * sits on one row with the title it switches (an editor's "Edit as"
     * beside its section title), where a label above would float.
     */
    labelHidden?: boolean;
    /** One line under the control saying what the choice is for. */
    description?: string;
    /** What is wrong; replaces the description while set. */
    error?: string;
    disabled?: boolean;
    readOnly?: boolean;
    /** For form submission (one hidden radio input per option). */
    name?: string;
    className?: string;
  };

export function SegmentedControl({
  options,
  value,
  defaultValue,
  onValueChange,
  label,
  labelHidden = false,
  description,
  error,
  disabled,
  readOnly,
  name,
  className,
  "aria-describedby": ownDescribedBy,
  ...native
}: SegmentedControlProps) {
  const base = useId();
  const labelId = `${base}label`;
  const { describedBy, invalid, messages } = useFieldMessages(
    { description, error },
    ownDescribedBy,
  );
  return (
    <div
      data-slot="segmented-field"
      className={cn("flex min-w-0 flex-col items-start gap-1.5", className)}
    >
      <div
        id={labelId}
        className={cn(
          "text-[13px] leading-5 font-[560] break-words hyphens-auto text-ink",
          disabled && "opacity-45",
          labelHidden && "sr-only",
        )}
      >
        {label}
      </div>
      <RadioGroupPrimitive
        {...native}
        value={value}
        defaultValue={defaultValue}
        onValueChange={(next) => onValueChange?.(next as string)}
        disabled={disabled}
        readOnly={readOnly}
        name={name}
        aria-labelledby={labelId}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        data-slot="segmented-control"
        className={cn(
          "inline-grid max-w-full auto-cols-[minmax(0,1fr)] grid-flow-col gap-0.5 rounded-control bg-fill p-[3px]",
          "data-disabled:opacity-45",
          "data-readonly:bg-subtle data-readonly:shadow-[inset_0_0_0_1px_var(--line)]",
          invalid && "shadow-[inset_0_0_0_1.5px_var(--bad)]",
        )}
      >
        {options.map((option) => (
          <RadioPrimitive.Root
            key={option.value}
            value={option.value}
            disabled={option.disabled}
            title={option.label}
            data-slot="segment"
            className={cn(
              // A finger's 44 px on phones (max-phone:min-h-11, as Actions and
              // the menu rows); 34 px from the phone breakpoint up.
              "flex min-h-[34px] min-w-0 cursor-pointer items-center justify-center rounded-small px-2.5 py-1 text-sm leading-[18px] font-[540] whitespace-nowrap text-ink-muted select-none max-phone:min-h-11 phone:px-3.5",
              "transition-[background-color,color,box-shadow] duration-fast ease-standard hover:text-ink",
              "data-checked:bg-surface data-checked:text-ink data-checked:shadow-raised",
              // A single disabled option fades itself; a disabled group fades as a whole.
              "data-disabled:cursor-not-allowed data-disabled:hover:text-ink-muted in-[[data-slot=segmented-control]:not([data-disabled])]:data-disabled:opacity-45",
              "data-readonly:cursor-default data-readonly:hover:text-ink-muted data-readonly:data-checked:hover:text-ink",
              "outline-none focus-visible:focus-ring focus-visible:outline-offset-0",
            )}
          >
            <span className="min-w-0 truncate">{option.label}</span>
          </RadioPrimitive.Root>
        ))}
      </RadioGroupPrimitive>
      {messages}
    </div>
  );
}
